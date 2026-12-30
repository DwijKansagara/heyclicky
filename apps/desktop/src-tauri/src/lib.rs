pub mod audio;
pub mod commands;
pub mod edge_drm;
pub mod gemini;
pub mod guidance;
pub mod hotkey;
pub mod overlay_win32;
pub mod screen;
pub mod state;
pub mod tts;

use crate::audio::MicRecorder;
use crate::commands::run_companion_turn;
use crate::hotkey::{start_global_hook, HotkeyEvent};
use crate::overlay_win32::{
    configure_overlay_window, configure_panel_window, enable_per_monitor_dpi_awareness,
};
use crate::screen::{compute_virtual_bounds, enumerate_monitors, get_cursor_position};
use crate::state::{AppState, VoiceState};
use crate::tts::TtsPlayer;
use std::sync::Arc;
use std::time::Duration;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

const PANEL_WIDTH: f64 = 344.0;
const PANEL_HEIGHT: f64 = 540.0;

fn position_panel_near_tray(panel: &tauri::WebviewWindow) {
    let monitors = enumerate_monitors();
    let (cx, cy) = get_cursor_position();
    let mon = monitors
        .iter()
        .find(|m| {
            cx >= m.origin_x
                && cx < m.origin_x + m.width_px as i32
                && cy >= m.origin_y
                && cy < m.origin_y + m.height_px as i32
        })
        .or_else(|| monitors.first());

    if let Some(m) = mon {
        let scale = m.dpi_scale.max(0.5);
        let right = (m.origin_x + m.width_px as i32) as f64 / scale;
        let bottom = (m.origin_y + m.height_px as i32) as f64 / scale;
        let x = (right - PANEL_WIDTH - 16.0).max(m.origin_x as f64 / scale + 12.0);
        let y = (bottom - PANEL_HEIGHT - 56.0).max(m.origin_y as f64 / scale + 12.0);
        let _ = panel.set_position(tauri::LogicalPosition::new(x, y));
    }
}

fn toggle_panel(app: &tauri::AppHandle) {
    if let Some(panel) = app.get_webview_window("panel") {
        let visible = panel.is_visible().unwrap_or(false);
        if visible {
            let _ = panel.hide();
        } else {
            position_panel_near_tray(&panel);
            let _ = panel.show();
            let _ = panel.set_focus();
        }
    }
}

fn resize_overlay_to_virtual_desktop(overlay: &tauri::WebviewWindow) {
    let monitors = enumerate_monitors();
    let vb = compute_virtual_bounds(&monitors);
    let primary_scale = monitors
        .iter()
        .find(|m| m.is_primary)
        .map(|m| m.dpi_scale)
        .unwrap_or(1.0)
        .max(0.5);
    let _ = overlay.set_position(tauri::LogicalPosition::new(
        vb.min_x as f64 / primary_scale,
        vb.min_y as f64 / primary_scale,
    ));
    let _ = overlay.set_size(tauri::LogicalSize::new(
        vb.width as f64 / primary_scale,
        vb.height as f64 / primary_scale,
    ));
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    enable_per_monitor_dpi_awareness();

    let state = Arc::new(AppState::new());
    let tts = Arc::new(TtsPlayer::new());
    let mic = Arc::new(MicRecorder::new());

    let state_setup = state.clone();
    let tts_setup = tts.clone();
    let mic_setup = mic.clone();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            toggle_panel(app);
        }))
        .plugin(tauri_plugin_shell::init())
        .manage(state)
        .manage(tts)
        .manage(mic)
        .invoke_handler(tauri::generate_handler![
            commands::get_settings,
            commands::update_settings,
            commands::save_gemini_key,
            commands::has_gemini_key,
            commands::get_status,
            commands::list_monitors,
            commands::list_microphones,
            commands::list_voices,
            commands::list_models,
            commands::get_history,
            commands::set_overlay_interactive,
            commands::hide_panel,
            commands::open_mic_privacy_settings,
            commands::preview_voice,
            commands::stop_speaking,
            commands::ask_text,
            commands::trigger_demo_point_draw,
            commands::quit_app,
        ])
        .setup(move |app| {
            let handle = app.handle().clone();

            // 1. Full virtual-desktop transparent click-through overlay
            let monitors = enumerate_monitors();
            let vb = compute_virtual_bounds(&monitors);
            let p_scale = monitors
                .iter()
                .find(|m| m.is_primary)
                .map(|m| m.dpi_scale)
                .unwrap_or(1.0)
                .max(0.5);

            let overlay = WebviewWindowBuilder::new(
                app,
                "overlay",
                WebviewUrl::App("index.html#overlay".into()),
            )
            .title("HeyClicky Overlay")
            .transparent(true)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .shadow(false)
            .position(vb.min_x as f64 / p_scale, vb.min_y as f64 / p_scale)
            .inner_size(vb.width as f64 / p_scale, vb.height as f64 / p_scale)
            .focused(false)
            .build()?;

            configure_overlay_window(&overlay);

            // 2. Borderless, non-activating tray popover control panel
            let panel = WebviewWindowBuilder::new(
                app,
                "panel",
                WebviewUrl::App("index.html#panel".into()),
            )
            .title("HeyClicky")
            .transparent(true)
            .decorations(false)
            .always_on_top(true)
            .skip_taskbar(true)
            .resizable(false)
            .shadow(false)
            .inner_size(PANEL_WIDTH, PANEL_HEIGHT)
            .visible(false)
            .build()?;

            configure_panel_window(&panel);
            position_panel_near_tray(&panel);

            // Auto-hide popover when focus is lost (outside click)
            let panel_blur = panel.clone();
            panel.on_window_event(move |ev| {
                if let tauri::WindowEvent::Focused(false) = ev {
                    let _ = panel_blur.hide();
                }
            });

            // 3. System Tray icon + menu (no taskbar clutter, zero console window)
            let toggle_item = MenuItem::with_id(app, "toggle", "Open HeyClicky Panel", true, None::<&str>)?;
            let demo_item = MenuItem::with_id(app, "demo", "Test Point & Draw", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "Quit HeyClicky", true, None::<&str>)?;
            let tray_menu = Menu::with_items(app, &[&toggle_item, &demo_item, &quit_item])?;

            let mut tray_builder = TrayIconBuilder::new()
                .menu(&tray_menu)
                .tooltip("HeyClicky — Hold Ctrl+Alt to talk")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "toggle" => toggle_panel(app),
                    "demo" => {
                        let _ = app.emit(
                            "overlay-point",
                            commands::PointPayload {
                                x: 520.0,
                                y: 300.0,
                                label: "right here!".into(),
                                screen_index: 0,
                            },
                        );
                        let _ = app.emit(
                            "overlay-draw",
                            commands::DrawPayload {
                                shape: "circle".into(),
                                x1: 465.0,
                                y1: 245.0,
                                x2: 575.0,
                                y2: 355.0,
                                label: "demo target".into(),
                            },
                        );
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        toggle_panel(tray.app_handle());
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }
            let _tray = tray_builder.build(app)?;

            // 4. Global Win32 WH_KEYBOARD_LL push-to-talk hook (Ctrl+Alt)
            let preset = state_setup.settings.read().hotkey_preset.clone();
            let (hk_tx, mut hk_rx) = tokio::sync::mpsc::unbounded_channel::<HotkeyEvent>();
            start_global_hook(preset, hk_tx);

            let app_hk = handle.clone();
            let st_hk = state_setup.clone();
            let tts_hk = tts_setup.clone();
            let mic_hk = mic_setup.clone();
            tauri::async_runtime::spawn(async move {
                let mut toggle_active = false;
                while let Some(ev) = hk_rx.recv().await {
                    match ev {
                        HotkeyEvent::HookReady(ok) => {
                            *st_hk.hotkey_active.write() = ok;
                            let _ = app_hk.emit("hotkey-status", ok);
                        }
                        HotkeyEvent::EscapePressed => {
                            tts_hk.stop();
                            mic_hk.cancel();
                            if let Some(tok) = st_hk.active_cancel.write().take() {
                                tok.cancel();
                            }
                            toggle_active = false;
                            *st_hk.voice_state.write() = VoiceState::Idle;
                            let _ = app_hk.emit("voice-state", VoiceState::Idle);
                            let _ = app_hk.emit("overlay-clear", ());
                            if let Some(p) = app_hk.get_webview_window("panel") {
                                let _ = p.hide();
                            }
                        }
                        HotkeyEvent::Pressed => {
                            let mode = st_hk.settings.read().hotkey_mode.clone();
                            if mode == "toggle" && toggle_active {
                                toggle_active = false;
                                if let Some(wav) = mic_hk.stop_and_encode_wav() {
                                    let _ = run_companion_turn(
                                        app_hk.clone(),
                                        st_hk.clone(),
                                        tts_hk.clone(),
                                        None,
                                        Some(wav),
                                        true,
                                    )
                                    .await;
                                } else {
                                    *st_hk.voice_state.write() = VoiceState::Idle;
                                    let _ = app_hk.emit("voice-state", VoiceState::Idle);
                                }
                                continue;
                            }

                            // Barge-in: interrupt any active speech/turn immediately
                            tts_hk.stop();
                            if let Some(tok) = st_hk.active_cancel.write().take() {
                                tok.cancel();
                            }
                            toggle_active = true;
                            *st_hk.voice_state.write() = VoiceState::Listening;
                            let _ = app_hk.emit("voice-state", VoiceState::Listening);
                            let _ = app_hk.emit("hotkey-event", "down");
                            let _ = app_hk.emit("overlay-clear", ());

                            let mic_pref = st_hk.settings.read().mic_device.clone();
                            let app_lvl = app_hk.clone();
                            let _ = mic_hk.start(&mic_pref, move |level| {
                                let _ = app_lvl.emit("audio-level", level);
                            });
                        }
                        HotkeyEvent::Released => {
                            let mode = st_hk.settings.read().hotkey_mode.clone();
                            let _ = app_hk.emit("hotkey-event", "up");
                            if mode == "toggle" {
                                continue;
                            }
                            toggle_active = false;
                            let wav = mic_hk.stop_and_encode_wav();
                            if wav.is_some() {
                                let a = app_hk.clone();
                                let s = st_hk.clone();
                                let t = tts_hk.clone();
                                tokio::spawn(async move {
                                    let _ = run_companion_turn(a, s, t, None, wav, true).await;
                                });
                            } else {
                                *st_hk.voice_state.write() = VoiceState::Idle;
                                let _ = app_hk.emit("voice-state", VoiceState::Idle);
                            }
                        }
                    }
                }
            });

            // 5. High-frequency cursor tracker (~60Hz) + display hotplug watcher (2s)
            let app_cur = handle.clone();
            std::thread::Builder::new()
                .name("heyclicky-cursor-track".into())
                .spawn(move || {
                    let mut last_pos = (-99999, -99999);
                    let mut last_vb = vb;
                    let mut tick: u32 = 0;
                    loop {
                        let (cx, cy) = get_cursor_position();
                        if (cx, cy) != last_pos {
                            last_pos = (cx, cy);
                            let _ = app_cur.emit("cursor-move", serde_json::json!({
                                "x": (cx - last_vb.min_x) as f64 / p_scale,
                                "y": (cy - last_vb.min_y) as f64 / p_scale
                            }));
                        }
                        tick = tick.wrapping_add(1);
                        if tick % 120 == 0 {
                            let cur_monitors = enumerate_monitors();
                            let cur_vb = compute_virtual_bounds(&cur_monitors);
                            if cur_vb.width != last_vb.width
                                || cur_vb.height != last_vb.height
                                || cur_vb.min_x != last_vb.min_x
                                || cur_vb.min_y != last_vb.min_y
                            {
                                last_vb = cur_vb;
                                if let Some(ov) = app_cur.get_webview_window("overlay") {
                                    resize_overlay_to_virtual_desktop(&ov);
                                }
                                let _ = app_cur.emit("display-config-changed", &cur_monitors);
                            }
                        }
                        std::thread::sleep(Duration::from_millis(16));
                    }
                })
                .ok();

            // Show control panel automatically on first run when no API key is saved
            if crate::state::load_api_key().trim().is_empty() {
                let p_launch = panel.clone();
                tauri::async_runtime::spawn(async move {
                    tokio::time::sleep(Duration::from_millis(500)).await;
                    let _ = p_launch.show();
                });
            }

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running HeyClicky");
}
