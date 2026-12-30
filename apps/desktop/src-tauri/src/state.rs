//! Central application state, settings persistence, paginated history,
//! and Windows Credential Manager secret storage (zero plaintext keys on disk).

use parking_lot::RwLock;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::PathBuf;
use std::time::{Duration, Instant};

const CRED_TARGET_GEMINI: &str = "HeyClicky.GeminiApiKey";

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum VoiceState {
    Idle,
    Listening,
    Processing,
    Responding,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    pub show_clicky: bool,            // false = Transient Cursor Mode
    pub hotkey_mode: String,          // "hold" | "toggle"
    pub hotkey_preset: String,        // "ctrl+alt" | "ctrl+shift" | "alt+space"
    pub model: String,                // verified active Gemini model ID
    pub fallback_model: String,       // high-quota Flash-Lite fallback
    pub worker_proxy_url: String,     // optional Cloudflare Worker proxy URL
    pub use_worker_proxy: bool,
    pub voice_id: String,             // Microsoft Edge Neural TTS preset ID
    pub speech_rate: String,          // "+0%", "+10%", "-10%", etc.
    pub mic_device: String,           // "" = system default
    pub launch_on_startup: bool,
    pub cursor_skin: String,          // "triangle" | "classic" | "happy" | "skeptic" | "shrug"
    pub cursor_color: String,         // hex e.g. "#0F7FFF"
    pub captions_enabled: bool,
    pub stt_provider: String,         // "gemini" | "windows"
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            show_clicky: true,
            hotkey_mode: "hold".to_string(),
            hotkey_preset: "ctrl+alt".to_string(),
            model: "gemini-3.5-flash-lite".to_string(),
            fallback_model: "gemini-3.8-flash".to_string(),
            worker_proxy_url: String::new(),
            use_worker_proxy: false,
            voice_id: "en-US-AvaMultilingualNeural".to_string(),
            speech_rate: "+5%".to_string(),
            mic_device: String::new(),
            launch_on_startup: false,
            cursor_skin: "triangle".to_string(),
            cursor_color: "#0F7FFF".to_string(),
            captions_enabled: true,
            stt_provider: "gemini".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryEntry {
    pub id: String,
    pub role: String, // "user" | "assistant"
    pub text: String,
    pub timestamp_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaginatedResult<T> {
    pub items: Vec<T>,
    pub total: usize,
    pub page: usize,
    pub limit: usize,
    pub next_cursor: Option<usize>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelInfo {
    pub id: String,
    pub label: String,
    pub tier: String,
}

pub struct CachedEntry<T> {
    pub value: T,
    pub expires_at: Instant,
}

pub struct AppState {
    pub settings: RwLock<AppSettings>,
    pub voice_state: RwLock<VoiceState>,
    pub history: RwLock<Vec<HistoryEntry>>,
    pub models_cache: RwLock<Option<CachedEntry<Vec<ModelInfo>>>>,
    pub tts_cache: RwLock<HashMap<String, CachedEntry<Vec<u8>>>>,
    pub config_path: PathBuf,
    pub active_cancel: RwLock<Option<tokio_util::sync::CancellationToken>>,
    pub hotkey_active: RwLock<bool>,
}

impl AppState {
    pub fn new() -> Self {
        let config_dir = dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("HeyClicky");
        let _ = std::fs::create_dir_all(&config_dir);
        let config_path = config_dir.join("settings.json");

        let settings = std::fs::read_to_string(&config_path)
            .ok()
            .and_then(|s| serde_json::from_str::<AppSettings>(&s).ok())
            .unwrap_or_default();

        Self {
            settings: RwLock::new(settings),
            voice_state: RwLock::new(VoiceState::Idle),
            history: RwLock::new(Vec::new()),
            models_cache: RwLock::new(None),
            tts_cache: RwLock::new(HashMap::new()),
            config_path,
            active_cancel: RwLock::new(None),
            hotkey_active: RwLock::new(false),
        }
    }

    pub fn save_settings(&self, updated: AppSettings) -> Result<(), String> {
        let json = serde_json::to_string_pretty(&updated).map_err(|e| e.to_string())?;
        std::fs::write(&self.config_path, json).map_err(|e| e.to_string())?;
        *self.settings.write() = updated;
        Ok(())
    }

    pub fn push_history(&self, role: &str, text: &str) {
        let mut hist = self.history.write();
        hist.push(HistoryEntry {
            id: uuid::Uuid::new_v4().to_string(),
            role: role.to_string(),
            text: text.to_string(),
            timestamp_ms: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis() as u64)
                .unwrap_or(0),
        });
        // Keep last 200 turns in memory to prevent unbounded growth
        if hist.len() > 200 {
            let overflow = hist.len() - 200;
            hist.drain(0..overflow);
        }
    }

    pub fn get_history_page(&self, cursor: usize, limit: usize) -> PaginatedResult<HistoryEntry> {
        let limit = limit.clamp(1, 50);
        let hist = self.history.read();
        let total = hist.len();
        let rev: Vec<HistoryEntry> = hist.iter().rev().skip(cursor).take(limit).cloned().collect();
        let next_cursor = if cursor + rev.len() < total {
            Some(cursor + rev.len())
        } else {
            None
        };
        PaginatedResult {
            items: rev,
            total,
            page: (cursor / limit) + 1,
            limit,
            next_cursor,
        }
    }

    pub fn get_cached_models(&self) -> Option<Vec<ModelInfo>> {
        let guard = self.models_cache.read();
        guard
            .as_ref()
            .filter(|c| c.expires_at > Instant::now())
            .map(|c| c.value.clone())
    }

    pub fn set_cached_models(&self, models: Vec<ModelInfo>, ttl: Duration) {
        *self.models_cache.write() = Some(CachedEntry {
            value: models,
            expires_at: Instant::now() + ttl,
        });
    }

    pub fn get_cached_tts(&self, key: &str) -> Option<Vec<u8>> {
        let guard = self.tts_cache.read();
        guard
            .get(key)
            .filter(|c| c.expires_at > Instant::now())
            .map(|c| c.value.clone())
    }

    pub fn set_cached_tts(&self, key: String, bytes: Vec<u8>, ttl: Duration) {
        let mut guard = self.tts_cache.write();
        if guard.len() > 40 {
            guard.retain(|_, v| v.expires_at > Instant::now());
        }
        guard.insert(
            key,
            CachedEntry {
                value: bytes,
                expires_at: Instant::now() + ttl,
            },
        );
    }
}

/// Store Gemini API key encrypted in Windows Credential Manager (never plaintext disk).
#[cfg(target_os = "windows")]
pub fn save_api_key(key: &str) -> Result<(), String> {
    use windows::core::PCWSTR;
    use windows::Win32::Foundation::FILETIME;
    use windows::Win32::Security::Credentials::{
        CredDeleteW, CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
    };

    let target: Vec<u16> = CRED_TARGET_GEMINI.encode_utf16().chain(Some(0)).collect();
    if key.trim().is_empty() {
        unsafe {
            let _ = CredDeleteW(PCWSTR(target.as_ptr()), CRED_TYPE_GENERIC, None);
        }
        return Ok(());
    }

    let secret_bytes = key.trim().as_bytes();
    let mut blob = secret_bytes.to_vec();
    let cred = CREDENTIALW {
        Type: CRED_TYPE_GENERIC,
        TargetName: windows::core::PWSTR(target.as_ptr() as *mut u16),
        CredentialBlobSize: blob.len() as u32,
        CredentialBlob: blob.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        LastWritten: FILETIME::default(),
        ..Default::default()
    };

    unsafe {
        CredWriteW(&cred, 0).map_err(|e| format!("Windows Credential Manager write failed: {e}"))?;
    }
    Ok(())
}

#[cfg(target_os = "windows")]
pub fn load_api_key() -> String {
    use windows::core::PCWSTR;
    use windows::Win32::Security::Credentials::{
        CredFree, CredReadW, CREDENTIALW, CRED_TYPE_GENERIC,
    };

    let target: Vec<u16> = CRED_TARGET_GEMINI.encode_utf16().chain(Some(0)).collect();
    let mut pcred: *mut CREDENTIALW = std::ptr::null_mut();
    let ok = unsafe { CredReadW(PCWSTR(target.as_ptr()), CRED_TYPE_GENERIC, None, &mut pcred) };
    if ok.is_err() || pcred.is_null() {
        return String::new();
    }

    let key = unsafe {
        let cred = &*pcred;
        let slice = std::slice::from_raw_parts(
            cred.CredentialBlob,
            cred.CredentialBlobSize as usize,
        );
        String::from_utf8_lossy(slice).to_string()
    };
    unsafe { CredFree(pcred as *const _) };
    key
}

#[cfg(not(target_os = "windows"))]
pub fn save_api_key(_key: &str) -> Result<(), String> {
    Ok(())
}

#[cfg(not(target_os = "windows"))]
pub fn load_api_key() -> String {
    String::new()
}
