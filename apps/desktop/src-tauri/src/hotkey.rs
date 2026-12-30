//! Bulletproof Win32 low-level global keyboard hook (`WH_KEYBOARD_LL`).
//! Mirrors farzaa/clicky's GlobalPushToTalkShortcutMonitor.swift:
//! - Detects bare modifier combo (Left/Right Ctrl + Left/Right Alt) cleanly on press AND release
//! - Also supports Escape cancel and configurable presets (`ctrl+alt`, `ctrl+shift`, `alt+space`)
//! - Listen-only: NEVER swallows Ctrl+Alt+Del or other OS shortcuts
//! - Never gets stuck: cross-checks live hardware state via GetAsyncKeyState

use parking_lot::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::OnceLock;
use tokio::sync::mpsc::UnboundedSender;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum HotkeyEvent {
    Pressed,
    Released,
    EscapePressed,
    HookReady(bool),
}

static EVENT_TX: OnceLock<UnboundedSender<HotkeyEvent>> = OnceLock::new();
static ACTIVE_PRESET: OnceLock<Mutex<String>> = OnceLock::new();
static WAS_PRESSED: AtomicBool = AtomicBool::new(false);
static HOOK_RUNNING: AtomicBool = AtomicBool::new(false);

pub fn set_preset(preset: &str) {
    if let Some(lock) = ACTIVE_PRESET.get() {
        *lock.lock() = preset.to_lowercase();
    }
}

pub fn is_hook_running() -> bool {
    HOOK_RUNNING.load(Ordering::Relaxed)
}

#[cfg(target_os = "windows")]
pub fn start_global_hook(preset: String, tx: UnboundedSender<HotkeyEvent>) {
    let _ = EVENT_TX.set(tx.clone());
    let _ = ACTIVE_PRESET.set(Mutex::new(preset.to_lowercase()));

    if HOOK_RUNNING.swap(true, Ordering::SeqCst) {
        return;
    }

    let spawned = std::thread::Builder::new()
        .name("heyclicky-kb-hook".into())
        .spawn({
            let tx_hook = tx.clone();
            move || unsafe {
                use windows::Win32::System::LibraryLoader::GetModuleHandleW;
                use windows::Win32::UI::WindowsAndMessaging::{
                    DispatchMessageW, GetMessageW, SetWindowsHookExW, TranslateMessage,
                    UnhookWindowsHookEx, MSG, WH_KEYBOARD_LL,
                };

                let hmod = GetModuleHandleW(None).ok();
                let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(hook_proc), hmod.map(Into::into), 0);
                match hook {
                    Ok(h) => {
                        let _ = tx_hook.send(HotkeyEvent::HookReady(true));
                        let mut msg = MSG::default();
                        while GetMessageW(&mut msg, None, 0, 0).0 > 0 {
                            let _ = TranslateMessage(&msg);
                            DispatchMessageW(&msg);
                        }
                        let _ = UnhookWindowsHookEx(h);
                        HOOK_RUNNING.store(false, Ordering::SeqCst);
                        WAS_PRESSED.store(false, Ordering::SeqCst);
                    }
                    Err(_) => {
                        HOOK_RUNNING.store(false, Ordering::SeqCst);
                        let _ = tx_hook.send(HotkeyEvent::HookReady(false));
                    }
                }
            }
        });
    if spawned.is_err() {
        HOOK_RUNNING.store(false, Ordering::SeqCst);
        let _ = tx.send(HotkeyEvent::HookReady(false));
    }
}

#[cfg(target_os = "windows")]
unsafe extern "system" fn hook_proc(
    n_code: i32,
    w_param: windows::Win32::Foundation::WPARAM,
    l_param: windows::Win32::Foundation::LPARAM,
) -> windows::Win32::Foundation::LRESULT {
    use windows::Win32::UI::Input::KeyboardAndMouse::{
        GetAsyncKeyState, VK_DELETE, VK_ESCAPE, VK_SPACE,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        CallNextHookEx, KBDLLHOOKSTRUCT, WM_KEYDOWN, WM_KEYUP, WM_SYSKEYDOWN, WM_SYSKEYUP,
    };

    if n_code >= 0 {
        let kb = &*(l_param.0 as *const KBDLLHOOKSTRUCT);
        let msg = w_param.0 as u32;
        let is_down = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
        let is_up = msg == WM_KEYUP || msg == WM_SYSKEYUP;
        let vk = kb.vkCode as u16;

        // Never interfere with Ctrl+Alt+Del (secure attention sequence)
        if vk == VK_DELETE.0 {
            return CallNextHookEx(None, n_code, w_param, l_param);
        }

        // Escape cancels / interrupts immediately and clears stuck modifier state
        if vk == VK_ESCAPE.0 && is_down {
            WAS_PRESSED.store(false, Ordering::SeqCst);
            if let Some(tx) = EVENT_TX.get() {
                let _ = tx.send(HotkeyEvent::EscapePressed);
            }
            return CallNextHookEx(None, n_code, w_param, l_param);
        }

        // Ignore synthetic Left Ctrl emitted by Windows AltGr (Right Alt) keyboards
        if vk == 0xA2 && kb.scanCode == 0x21D {
            return CallNextHookEx(None, n_code, w_param, l_param);
        }

        let is_down_vk = |code: i32| (GetAsyncKeyState(code) as u16 & 0x8000) != 0;
        let lctrl = if vk == 0xA2 { is_down } else { is_down_vk(0xA2) };
        let rctrl = if vk == 0xA3 { is_down } else { is_down_vk(0xA3) };
        let lalt = if vk == 0xA4 { is_down } else { is_down_vk(0xA4) };
        let ralt = if vk == 0xA5 { is_down } else { is_down_vk(0xA5) };
        let lshift = if vk == 0xA0 { is_down } else { is_down_vk(0xA0) };
        let rshift = if vk == 0xA1 { is_down } else { is_down_vk(0xA1) };
        let space = if vk == VK_SPACE.0 { is_down } else { is_down_vk(VK_SPACE.0 as i32) };

        let preset = ACTIVE_PRESET
            .get()
            .map(|m| m.lock().clone())
            .unwrap_or_else(|| "ctrl+alt".to_string());

        let is_ctrl_vk = matches!(vk, 0x11 | 0xA2 | 0xA3);
        let is_alt_vk = matches!(vk, 0x12 | 0xA4 | 0xA5);
        let is_shift_vk = matches!(vk, 0x10 | 0xA0 | 0xA1);
        let is_space_vk = vk == VK_SPACE.0;

        let ctrl = lctrl || rctrl || (vk == 0x11 && is_down);
        let alt = lalt || ralt || (vk == 0x12 && is_down);
        let shift = lshift || rshift || (vk == 0x10 && is_down);

        let combo_down = match preset.as_str() {
            "ctrl+shift" => ctrl && shift,
            "alt+space" => alt && space,
            _ => ctrl && alt, // default "ctrl+alt"
        };

        let was = WAS_PRESSED.load(Ordering::SeqCst);
        if combo_down && !was {
            WAS_PRESSED.store(true, Ordering::SeqCst);
            if let Some(tx) = EVENT_TX.get() {
                let _ = tx.send(HotkeyEvent::Pressed);
            }
        } else if (!combo_down || (is_up && (is_ctrl_vk || is_alt_vk || is_shift_vk || is_space_vk)))
            && was
            && !combo_down
        {
            WAS_PRESSED.store(false, Ordering::SeqCst);
            if let Some(tx) = EVENT_TX.get() {
                let _ = tx.send(HotkeyEvent::Released);
            }
        }
    }

    CallNextHookEx(None, n_code, w_param, l_param)
}

#[cfg(not(target_os = "windows"))]
pub fn start_global_hook(_preset: String, _tx: UnboundedSender<HotkeyEvent>) {}
