//! Google Gemini multimodal streaming client + dynamic model discovery.
//! Replaces ClaudeAPI.swift & OpenAIAPI.swift with 100% free-tier Gemini API
//! (or optional Cloudflare Worker proxy so keys stay out of binaries).

use crate::guidance::{extract_ready_sentences, parse_response, ParsedResponse};
use crate::state::{AppSettings, HistoryEntry, ModelInfo};
use base64::Engine;
use futures_util::StreamExt;
use reqwest::Client;
use serde_json::{json, Value};
use std::time::Duration;
use tokio_util::sync::CancellationToken;

const GEMINI_API_BASE: &str = "https://generativelanguage.googleapis.com/v1beta";

/// Curated verified Dec 2026 active Google Gemini free-tier models.
pub fn default_free_models() -> Vec<ModelInfo> {
    vec![
        ModelInfo {
            id: "gemini-3.5-flash-lite".into(),
            label: "Gemini 3.5 Flash-Lite (Fast Free Default)".into(),
            tier: "free".into(),
        },
        ModelInfo {
            id: "gemini-3.8-flash".into(),
            label: "Gemini 3.8 Flash (Best Vision + Audio)".into(),
            tier: "free".into(),
        },
        ModelInfo {
            id: "gemini-4-hydrogen".into(),
            label: "Gemini 4 Hydrogen (Lightweight Gen 4)".into(),
            tier: "free".into(),
        },
        ModelInfo {
            id: "gemini-3.1-flash-lite".into(),
            label: "Gemini 3.1 Flash-Lite (High Quota)".into(),
            tier: "free".into(),
        },
    ]
}

/// Exact Clicky personality system prompt ported from farzaa/clicky CompanionManager.swift
/// extended with [DRAW:...], [STEPS:...], and [FOLLOWUPS:...] directives.
pub fn build_system_prompt(shot_w: u32, shot_h: u32, screen_label: &str) -> String {
    format!(
        r#"you're clicky, a friendly always-on desktop buddy and teacher living right next to the user's cursor on windows. the user just spoke to you or asked a question and you can see their screen ({screen_label}, {shot_w}x{shot_h} pixels). your reply will be spoken aloud via neural text-to-speech, so write the way you'd actually talk.

rules:
- default to one or two crisp, warm sentences. if they ask you to explain more or walk through something complex, go deeper.
- all lowercase, casual, observant, warm. no emojis.
- write for the ear, not the eye: no markdown symbols, no bullet lists, no raw tags read aloud, no "simply" or "just".
- spell out abbreviations naturally (say "for example" not "e.g.").
- reference specific buttons, windows, menus, or text you actually see on the screenshot.
- never use robotic ai disclaimers.

inline visual directives (always put at the VERY END after your spoken text — they are stripped before speech):
- pointing: [POINT:x,y:short label:screen1] where x,y are integer pixel coordinates inside {shot_w}x{shot_h} (origin top-left). omit or use [POINT:none] if pointing wouldn't help.
- drawing annotations (when highlighting or teaching visually):
  [DRAW:circle:x1,y1,x2,y2:label:screen1]
  [DRAW:arrow:x1,y1,x2,y2:label:screen1]
  [DRAW:box:x1,y1,x2,y2:label:screen1]
  [DRAW:highlight:x1,y1,x2,y2:label:screen1]
- optional step-by-step walkthrough checklist: [STEPS:step one|step two|step three]
- optional tappable follow-up chips (2-3 short actions): [FOLLOWUPS:option one|option two|option three]

example:
see that export button in the top right? click it and choose png to keep a crisp background. [POINT:1120,42:export button:screen1] [DRAW:circle:1080,22,1160,62:export:screen1] [FOLLOWUPS:show keyboard shortcut|explain dpi settings]"#
    )
}

pub async fn fetch_live_models(settings: &AppSettings, api_key: &str) -> Result<Vec<ModelInfo>, String> {
    let client = Client::builder()
        .timeout(Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let url = if settings.use_worker_proxy && !settings.worker_proxy_url.trim().is_empty() {
        format!("{}/models", settings.worker_proxy_url.trim_end_matches('/'))
    } else if !api_key.trim().is_empty() {
        format!("{GEMINI_API_BASE}/models?pageSize=25&key={}", api_key.trim())
    } else {
        return Ok(default_free_models());
    };

    let resp = client.get(&url).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Ok(default_free_models());
    }

    let json: Value = resp.json().await.map_err(|e| e.to_string())?;
    let mut models = Vec::new();
    if let Some(arr) = json.get("models").and_then(|v| v.as_array()) {
        for item in arr {
            let id = item
                .get("id")
                .or_else(|| item.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim_start_matches("models/")
                .to_string();
            let supports_gen = item
                .get("supportedGenerationMethods")
                .and_then(|v| v.as_array())
                .map(|m| m.iter().any(|x| x.as_str() == Some("generateContent")))
                .unwrap_or(true);
            if supports_gen && id.starts_with("gemini-") && !id.contains("embedding") {
                let label = item
                    .get("label")
                    .or_else(|| item.get("displayName"))
                    .and_then(|v| v.as_str())
                    .unwrap_or(&id)
                    .to_string();
                models.push(ModelInfo {
                    id,
                    label,
                    tier: "api".into(),
                });
            }
        }
    }

    if models.is_empty() {
        Ok(default_free_models())
    } else {
        Ok(models)
    }
}

pub struct GeminiStreamRequest {
    pub user_text: Option<String>,
    pub wav_audio: Option<Vec<u8>>,
    pub jpeg_screenshot_base64: Option<String>,
    pub shot_width: u32,
    pub shot_height: u32,
    pub screen_label: String,
    pub history: Vec<HistoryEntry>,
}

/// Stream a multimodal turn from Google Gemini (or Worker Proxy) via SSE.
/// Invokes `on_caption` progressively and `on_sentence` as soon as a complete
/// sentence is ready so neural TTS can begin speaking immediately.
pub async fn stream_turn<FC, FS>(
    settings: &AppSettings,
    api_key: &str,
    req: GeminiStreamRequest,
    cancel: CancellationToken,
    mut on_caption: FC,
    mut on_sentence: FS,
) -> Result<ParsedResponse, String>
where
    FC: FnMut(&str) + Send,
    FS: FnMut(&str) + Send,
{
    let use_proxy = settings.use_worker_proxy && !settings.worker_proxy_url.trim().is_empty();
    if !use_proxy && api_key.trim().is_empty() {
        return Err("missing_api_key".to_string());
    }

    let mut contents: Vec<Value> = Vec::new();
    // Include up to last 6 turns for crisp follow-up memory
    let hist_slice_start = req.history.len().saturating_sub(6);
    for entry in &req.history[hist_slice_start..] {
        let role = if entry.role == "assistant" { "model" } else { "user" };
        contents.push(json!({
            "role": role,
            "parts": [{ "text": entry.text }]
        }));
    }

    let mut user_parts: Vec<Value> = Vec::new();
    if let Some(ref b64) = req.jpeg_screenshot_base64 {
        user_parts.push(json!({
            "inline_data": {
                "mime_type": "image/jpeg",
                "data": b64
            }
        }));
    }
    if let Some(ref wav) = req.wav_audio {
        let b64_audio = base64::engine::general_purpose::STANDARD.encode(wav);
        user_parts.push(json!({
            "inline_data": {
                "mime_type": "audio/wav",
                "data": b64_audio
            }
        }));
        user_parts.push(json!({
            "text": "listen carefully to the user's spoken question in the attached audio and answer concisely about what you see on the screen."
        }));
    } else if let Some(ref text) = req.user_text {
        user_parts.push(json!({ "text": text }));
    } else {
        user_parts.push(json!({ "text": "what's on my screen right now? briefly point out what looks most useful." }));
    }

    contents.push(json!({
        "role": "user",
        "parts": user_parts
    }));

    let system_prompt = build_system_prompt(req.shot_width, req.shot_height, &req.screen_label);

    let client = Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| e.to_string())?;

    let candidates = [settings.model.as_str(), settings.fallback_model.as_str()];
    let mut last_err = String::new();

    for model_id in candidates {
        if model_id.trim().is_empty() {
            continue;
        }
        let body = if use_proxy {
            json!({
                "model": model_id,
                "stream": true,
                "systemInstruction": { "parts": [{ "text": system_prompt }] },
                "contents": contents,
                "generationConfig": { "temperature": 0.6, "maxOutputTokens": 600 }
            })
        } else {
            json!({
                "systemInstruction": { "parts": [{ "text": system_prompt }] },
                "contents": contents,
                "generationConfig": { "temperature": 0.6, "maxOutputTokens": 600 }
            })
        };

        let url = if use_proxy {
            format!("{}/chat", settings.worker_proxy_url.trim_end_matches('/'))
        } else {
            format!(
                "{GEMINI_API_BASE}/models/{}:streamGenerateContent?alt=sse&key={}",
                model_id,
                api_key.trim()
            )
        };

        let send_res = tokio::select! {
            _ = cancel.cancelled() => return Err("cancelled".to_string()),
            res = client.post(&url).json(&body).send() => res,
        };

        let resp = match send_res {
            Ok(r) => r,
            Err(e) => {
                last_err = e.to_string();
                continue;
            }
        };

        if !resp.status().is_success() {
            let status = resp.status();
            let err_text = resp.text().await.unwrap_or_default();
            last_err = format!("HTTP {status}: {err_text}");
            // Fallback on 404 (deprecated model) or 429 (quota)
            if status.as_u16() == 404 || status.as_u16() == 429 {
                continue;
            }
            return Err(last_err);
        }

        let mut stream = resp.bytes_stream();
        let mut raw_buf = String::new();
        let mut accumulated = String::new();
        let mut sentence_buf = String::new();

        loop {
            let next_item = tokio::select! {
                _ = cancel.cancelled() => return Err("cancelled".to_string()),
                item = stream.next() => item,
            };

            let Some(chunk_res) = next_item else { break };
            let bytes = chunk_res.map_err(|e| e.to_string())?;
            raw_buf.push_str(&String::from_utf8_lossy(&bytes));

            while let Some(newline_idx) = raw_buf.find('\n') {
                let line = raw_buf[..newline_idx].trim().to_string();
                raw_buf.drain(..=newline_idx);
                if let Some(json_str) = line.strip_prefix("data:") {
                    let payload = json_str.trim();
                    if payload.is_empty() || payload == "[DONE]" {
                        continue;
                    }
                    if let Ok(val) = serde_json::from_str::<Value>(payload) {
                        if let Some(delta) = val
                            .pointer("/candidates/0/content/parts/0/text")
                            .and_then(|v| v.as_str())
                        {
                            accumulated.push_str(delta);
                            sentence_buf.push_str(delta);
                            let clean_so_far = crate::guidance::strip_markdown_for_speech(&accumulated);
                            on_caption(&clean_so_far);

                            // Strip inline control tags before sentence emission
                            let clean_sent = crate::guidance::strip_markdown_for_speech(&sentence_buf);
                            let (ready, rem) = extract_ready_sentences(&clean_sent);
                            if !ready.is_empty() {
                                for s in ready {
                                    on_sentence(&s);
                                }
                                sentence_buf = rem;
                            }
                        }
                    }
                }
            }
        }

        let parsed = parse_response(&accumulated);
        let tail = crate::guidance::strip_markdown_for_speech(&sentence_buf);
        if !tail.is_empty() {
            on_sentence(&tail);
        }
        return Ok(parsed);
    }

    Err(if last_err.is_empty() {
        "No Gemini model responded".to_string()
    } else {
        last_err
    })
}
