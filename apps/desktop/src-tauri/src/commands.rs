//! Tauri IPC commands bridging React panel/overlay to the native Rust backend.

use crate::audio::MicRecorder;
use crate::gemini::{fetch_live_models, stream_turn, GeminiStreamRequest};
use crate::hotkey::{is_hook_running, set_preset};
use crate::overlay_win32::{open_microphone_settings, set_launch_on_startup, set_overlay_click_through};
use crate::screen::{
    capture_active_monitor, compute_virtual_bounds, enumerate_monitors, get_cursor_position,
    map_screenshot_to_overlay_coords, MonitorInfo,
};
use crate::state::{load_api_key, save_api_key, AppSettings, AppState, HistoryEntry, ModelInfo, PaginatedResult, VoiceState};
use crate::tts::{curated_voices, TtsPlayer, VoicePreset};
use serde::Serialize;
use std::sync::Arc;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tokio_util::sync::CancellationToken;

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StatusPayload {
    pub voice_state: VoiceState,
    pub hotkey_active: bool,
    pub has_api_key: bool,
    pub cursor_x: i32,
    pub cursor_y: i32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PointPayload {
    pub x: f64,
    pub y: f64,
    pub label: String,
    pub screen_index: usize,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DrawPayload {
    pub shape: String,
    pub x1: f64,
    pub y1: f64,
    pub x2: f64,
    pub y2: f64,
    pub label: String,
}

#[tauri::command]
pub fn get_settings(state: State<'_, Arc<AppState>>) -> AppSettings {
    state.settings.read().clone()
}

#[tauri::command]
pub fn update_settings(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    settings: AppSettings,
) -> Result<(), String> {
    set_preset(&settings.hotkey_preset);
    let _ = set_launch_on_startup(settings.launch_on_startup);
    state.save_settings(settings.clone())?;
    let _ = app.emit("settings-changed", settings);
    Ok(())
}

#[tauri::command]
pub fn save_gemini_key(state: State<'_, Arc<AppState>>, key: String) -> Result<(), String> {
    save_api_key(&key)?;
    // Invalidate cached models so next lookup reflects key permissions
    *state.models_cache.write() = None;
    Ok(())
}

#[tauri::command]
pub fn has_gemini_key() -> bool {
    !load_api_key().trim().is_empty()
}

#[tauri::command]
pub fn get_status(state: State<'_, Arc<AppState>>) -> StatusPayload {
    let (cx, cy) = get_cursor_position();
    StatusPayload {
        voice_state: *state.voice_state.read(),
        hotkey_active: is_hook_running(),
        has_api_key: !load_api_key().trim().is_empty(),
        cursor_x: cx,
        cursor_y: cy,
    }
}

#[tauri::command]
pub fn list_monitors() -> Vec<MonitorInfo> {
    enumerate_monitors()
}

#[tauri::command]
pub fn list_microphones() -> Vec<String> {
    MicRecorder::list_input_devices()
}

#[tauri::command]
pub fn list_voices(q: Option<String>, page: Option<usize>, limit: Option<usize>) -> PaginatedResult<VoicePreset> {
    let query = q.unwrap_or_default().trim().to_lowercase();
    let page = page.unwrap_or(1).max(1);
    let limit = limit.unwrap_or(8).clamp(1, 25);
    let all = curated_voices();
    let filtered: Vec<VoicePreset> = if query.is_empty() {
        all
    } else {
        all.into_iter()
            .filter(|v| {
                v.name.to_lowercase().contains(&query)
                    || v.tone.to_lowercase().contains(&query)
                    || v.lang.to_lowercase().contains(&query)
            })
            .collect()
    };
    let total = filtered.len();
    let start = (page - 1) * limit;
    let items: Vec<VoicePreset> = filtered.into_iter().skip(start).take(limit).collect();
    let next_cursor = if start + items.len() < total {
        Some(page + 1)
    } else {
        None
    };
    PaginatedResult {
        items,
        total,
        page,
        limit,
        next_cursor,
    }
}

#[tauri::command]
pub async fn list_models(
    state: State<'_, Arc<AppState>>,
    force_refresh: Option<bool>,
) -> Result<Vec<ModelInfo>, String> {
    if !force_refresh.unwrap_or(false) {
        if let Some(cached) = state.get_cached_models() {
            return Ok(cached);
        }
    }
    let settings = state.settings.read().clone();
    let key = load_api_key();
    let models = fetch_live_models(&settings, &key).await?;
    state.set_cached_models(models.clone(), Duration::from_secs(300));
    Ok(models)
}

#[tauri::command]
pub fn get_history(
    state: State<'_, Arc<AppState>>,
    cursor: Option<usize>,
    limit: Option<usize>,
) -> PaginatedResult<HistoryEntry> {
    state.get_history_page(cursor.unwrap_or(0), limit.unwrap_or(15))
}

#[tauri::command]
pub fn set_overlay_interactive(app: AppHandle, interactive: bool) {
    if let Some(win) = app.get_webview_window("overlay") {
        set_overlay_click_through(&win, !interactive);
    }
}

#[tauri::command]
pub fn hide_panel(app: AppHandle) {
    if let Some(win) = app.get_webview_window("panel") {
        let _ = win.hide();
    }
}

#[tauri::command]
pub fn open_mic_privacy_settings() -> Result<(), String> {
    open_microphone_settings()
}

#[tauri::command]
pub fn preview_voice(
    state: State<'_, Arc<AppState>>,
    tts: State<'_, Arc<TtsPlayer>>,
    voice_id: String,
    custom_text: Option<String>,
) -> Result<(), String> {
    tts.stop();
    let sample = custom_text.unwrap_or_else(|| {
        curated_voices()
            .into_iter()
            .find(|v| v.id == voice_id)
            .map(|v| v.sample)
            .unwrap_or_else(|| "hey! i'm clicky, nice to meet you.".into())
    });
    let cache_key = format!("{voice_id}:{sample}");
    let cached = state.get_cached_tts(&cache_key);
    let st_clone = state.inner().clone();
    tts.speak_with_cache(sample, voice_id, cached, move |bytes| {
        st_clone.set_cached_tts(cache_key, bytes, Duration::from_secs(1800));
    });
    Ok(())
}

#[tauri::command]
pub fn stop_speaking(tts: State<'_, Arc<TtsPlayer>>, state: State<'_, Arc<AppState>>) {
    tts.stop();
    if let Some(token) = state.active_cancel.write().take() {
        token.cancel();
    }
    *state.voice_state.write() = VoiceState::Idle;
}

#[tauri::command]
pub async fn ask_text(
    app: AppHandle,
    state: State<'_, Arc<AppState>>,
    tts: State<'_, Arc<TtsPlayer>>,
    prompt: String,
    include_screen: Option<bool>,
) -> Result<(), String> {
    let st = state.inner().clone();
    let t = tts.inner().clone();
    run_companion_turn(app, st, t, Some(prompt), None, include_screen.unwrap_or(true)).await
}

/// Trigger a real visual [POINT] + [DRAW] demo on the live overlay (used for verification & onboarding).
#[tauri::command]
pub fn trigger_demo_point_draw(
    app: AppHandle,
    x: f64,
    y: f64,
    label: String,
    shape: Option<String>,
) {
    let _ = app.emit(
        "overlay-point",
        PointPayload {
            x,
            y,
            label: label.clone(),
            screen_index: 0,
        },
    );
    let s = shape.unwrap_or_else(|| "circle".into());
    let _ = app.emit(
        "overlay-draw",
        DrawPayload {
            shape: s,
            x1: x - 48.0,
            y1: y - 48.0,
            x2: x + 48.0,
            y2: y + 48.0,
            label,
        },
    );
}

#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// Shared execution pipeline for both Ctrl+Alt voice turns and typed follow-up prompts.
pub async fn run_companion_turn(
    app: AppHandle,
    state: Arc<AppState>,
    tts: Arc<TtsPlayer>,
    user_text: Option<String>,
    wav_audio: Option<Vec<u8>>,
    include_screen: bool,
) -> Result<(), String> {
    // Cancel any previous turn (instant barge-in)
    tts.stop();
    if let Some(prev) = state.active_cancel.write().take() {
        prev.cancel();
    }
    let cancel = CancellationToken::new();
    *state.active_cancel.write() = Some(cancel.clone());

    *state.voice_state.write() = VoiceState::Processing;
    let _ = app.emit("voice-state", VoiceState::Processing);

    let capture = if include_screen {
        tokio::task::spawn_blocking(capture_active_monitor)
            .await
            .ok()
            .and_then(|r| r.ok())
    } else {
        None
    };

    let settings = state.settings.read().clone();
    let api_key = load_api_key();
    let history = state.history.read().clone();

    if let Some(ref t) = user_text {
        state.push_history("user", t);
    }

    let (shot_w, shot_h, screen_label, b64) = match capture.as_ref() {
        Some(c) => (c.shot_width, c.shot_height, c.monitor.label.clone(), Some(c.jpeg_base64.clone())),
        None => (1280, 720, "primary screen".to_string(), None),
    };

    let req = GeminiStreamRequest {
        user_text,
        wav_audio,
        jpeg_screenshot_base64: b64,
        shot_width: shot_w,
        shot_height: shot_h,
        screen_label,
        history,
    };

    let app_cap = app.clone();
    let voice_id = settings.voice_id.clone();
    let tts_ref = tts.clone();
    let first_sentence_spoken = Arc::new(std::sync::atomic::AtomicBool::new(false));
    let fs_flag = first_sentence_spoken.clone();
    let state_tts = state.clone();

    let result = stream_turn(
        &settings,
        &api_key,
        req,
        cancel.clone(),
        move |caption| {
            let _ = app_cap.emit("overlay-caption", caption);
        },
        move |sentence| {
            if !fs_flag.swap(true, std::sync::atomic::Ordering::SeqCst) {
                let s_text = sentence.to_string();
                let v = voice_id.clone();
                let cache_k = format!("{v}:{s_text}");
                let cached = state_tts.get_cached_tts(&cache_k);
                let st_inner = state_tts.clone();
                tts_ref.speak_with_cache(s_text, v, cached, move |bytes| {
                    st_inner.set_cached_tts(cache_k, bytes, Duration::from_secs(600));
                });
            }
        },
    )
    .await;

    match result {
        Ok(parsed) => {
            *state.voice_state.write() = VoiceState::Responding;
            let _ = app.emit("voice-state", VoiceState::Responding);
            let _ = app.emit("overlay-caption", &parsed.spoken_text);
            state.push_history("assistant", &parsed.spoken_text);

            let monitors = enumerate_monitors();
            let vb = compute_virtual_bounds(&monitors);

            if let Some(pt) = parsed.point {
                let idx = pt.screen_index.unwrap_or(0);
                if let Some(mon) = monitors.get(idx).or_else(|| monitors.first()) {
                    let (ox, oy) = map_screenshot_to_overlay_coords(pt.x, pt.y, shot_w, shot_h, mon, &vb);
                    let _ = app.emit(
                        "overlay-point",
                        PointPayload {
                            x: ox,
                            y: oy,
                            label: pt.label,
                            screen_index: mon.index,
                        },
                    );
                }
            }

            for d in parsed.draws {
                let idx = d.screen_index.unwrap_or(0);
                if let Some(mon) = monitors.get(idx).or_else(|| monitors.first()) {
                    let (x1, y1) = map_screenshot_to_overlay_coords(d.x1, d.y1, shot_w, shot_h, mon, &vb);
                    let (x2, y2) = map_screenshot_to_overlay_coords(d.x2, d.y2, shot_w, shot_h, mon, &vb);
                    let _ = app.emit(
                        "overlay-draw",
                        DrawPayload {
                            shape: d.shape,
                            x1,
                            y1,
                            x2,
                            y2,
                            label: d.label,
                        },
                    );
                }
            }

            if !parsed.steps.is_empty() {
                let _ = app.emit("overlay-steps", &parsed.steps);
            }
            if !parsed.followups.is_empty() {
                let _ = app.emit("overlay-followups", &parsed.followups);
            }

            // If answer was short and didn't emit a sentence during streaming, speak full reply now
            if !first_sentence_spoken.load(std::sync::atomic::Ordering::Relaxed)
                && !parsed.spoken_text.is_empty()
            {
                let v = settings.voice_id.clone();
                let s_text = parsed.spoken_text.clone();
                let cache_k = format!("{v}:{s_text}");
                let cached = state.get_cached_tts(&cache_k);
                let st_inner = state.clone();
                tts.speak_with_cache(s_text, v, cached, move |bytes| {
                    st_inner.set_cached_tts(cache_k, bytes, Duration::from_secs(600));
                });
            }

            // Wait until TTS finishes, then mark idle (frontend schedules 1s transient fade!)
            let tts_wait = tts.clone();
            let app_done = app.clone();
            let st_done = state.clone();
            tokio::spawn(async move {
                while tts_wait.is_playing() {
                    tokio::time::sleep(Duration::from_millis(120)).await;
                }
                *st_done.voice_state.write() = VoiceState::Idle;
                let _ = app_done.emit("voice-state", VoiceState::Idle);
            });

            Ok(())
        }
        Err(err) => {
            *state.voice_state.write() = VoiceState::Idle;
            let _ = app.emit("voice-state", VoiceState::Idle);
            if err != "cancelled" {
                let msg = if err == "missing_api_key" {
                    "paste your free google ai studio api key in the tray panel to wake me up."
                } else {
                    &err
                };
                let _ = app.emit("overlay-caption", msg);
            }
            Err(err)
        }
    }
}
