//! 100% Free Neural Text-to-Speech (Microsoft Edge Neural TTS) + Windows SAPI5 fallback.
//! Mirrors farzaa/clicky's ElevenLabsTTSClient.swift with zero paid API keys:
//! - Curated 8 expressive presets closely matching HeyClicky's warm/energetic buddy tones
//! - Sentence-chunked streaming playback queue via rodio
//! - Instant barge-in cancellation
//! - In-memory TTL cache for instant repeat voice previews

use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::io::Cursor;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

fn sanitize_xml_text(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    for ch in text.chars() {
        let code = ch as u32;
        if matches!(code, 0x09 | 0x0A | 0x0D | 0x20..=0xD7FF | 0xE000..=0xFFFD | 0x10000..=0x10FFFF) {
            match ch {
                '&' => out.push_str("&amp;"),
                '<' => out.push_str("&lt;"),
                '>' => out.push_str("&gt;"),
                '"' => out.push_str("&quot;"),
                '\'' => out.push_str("&apos;"),
                _ => out.push(ch),
            }
        }
    }
    out
}

fn edge_timestamp() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    let days = (secs / 86_400) as i64;
    let sod = secs % 86_400;
    let (h, m, s) = (sod / 3600, (sod % 3600) / 60, sod % 60);
    // Howard Hinnant civil-from-days
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let mo = if mp < 10 { mp + 3 } else { mp - 9 };
    let yr = if mo <= 2 { y + 1 } else { y };
    let wday = ["Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"][(days.rem_euclid(7)) as usize];
    let mon = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][(mo - 1) as usize];
    format!("{wday}, {d:02} {mon} {yr:04} {h:02}:{m:02}:{s:02} GMT")
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoicePreset {
    pub id: String,
    pub name: String,
    pub tone: String,
    pub lang: String,
    pub sample: String,
}

pub fn curated_voices() -> Vec<VoicePreset> {
    vec![
        VoicePreset {
            id: "en-US-AvaMultilingualNeural".into(),
            name: "Ava".into(),
            tone: "Warm, natural & bright (default)".into(),
            lang: "en-US".into(),
            sample: "hey! i'm clicky, right here next to your cursor whenever you need a hand.".into(),
        },
        VoicePreset {
            id: "en-US-AndrewMultilingualNeural".into(),
            name: "Andrew".into(),
            tone: "Friendly, confident & relaxed".into(),
            lang: "en-US".into(),
            sample: "hold control and alt anytime and i'll walk you right through it.".into(),
        },
        VoicePreset {
            id: "en-US-EmmaMultilingualNeural".into(),
            name: "Emma".into(),
            tone: "Cheerful, clear & expressive".into(),
            lang: "en-US".into(),
            sample: "let's figure this out together — i can point right at the button for you.".into(),
        },
        VoicePreset {
            id: "en-US-BrianMultilingualNeural".into(),
            name: "Brian".into(),
            tone: "Calm, conversational & crisp".into(),
            lang: "en-US".into(),
            sample: "i see your screen clearly. want to start with the export panel?".into(),
        },
        VoicePreset {
            id: "en-US-AriaNeural".into(),
            name: "Aria".into(),
            tone: "Energetic & engaging teacher".into(),
            lang: "en-US".into(),
            sample: "nice! click that menu at the top and you'll be all set.".into(),
        },
        VoicePreset {
            id: "en-US-GuyNeural".into(),
            name: "Guy".into(),
            tone: "Steady, upbeat & grounded".into(),
            lang: "en-US".into(),
            sample: "ready whenever you are, just hold control alt and ask.".into(),
        },
        VoicePreset {
            id: "en-GB-SoniaNeural".into(),
            name: "Sonia".into(),
            tone: "Refined, friendly British".into(),
            lang: "en-GB".into(),
            sample: "right here beside your pointer — let's take a look together.".into(),
        },
        VoicePreset {
            id: "en-IN-NeerjaExpressiveNeural".into(),
            name: "Neerja".into(),
            tone: "Expressive Indian English".into(),
            lang: "en-IN".into(),
            sample: "hey there! i can explain anything on your screen in seconds.".into(),
        },
    ]
}

pub struct TtsPlayer {
    is_playing: Arc<AtomicBool>,
    generation: Arc<AtomicU64>,
    current_sink: Arc<Mutex<Option<Arc<rodio::Sink>>>>,
    #[cfg(target_os = "windows")]
    sapi_child: Arc<Mutex<Option<std::process::Child>>>,
}

impl TtsPlayer {
    pub fn new() -> Self {
        Self {
            is_playing: Arc::new(AtomicBool::new(false)),
            generation: Arc::new(AtomicU64::new(0)),
            current_sink: Arc::new(Mutex::new(None)),
            #[cfg(target_os = "windows")]
            sapi_child: Arc::new(Mutex::new(None)),
        }
    }

    pub fn is_playing(&self) -> bool {
        self.is_playing.load(Ordering::Relaxed)
    }

    pub fn stop(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        if let Some(sink) = self.current_sink.lock().take() {
            sink.stop();
        }
        #[cfg(target_os = "windows")]
        if let Some(mut child) = self.sapi_child.lock().take() {
            let _ = child.kill();
        }
        self.is_playing.store(false, Ordering::SeqCst);
    }

    /// Synthesize MP3 audio bytes directly via Microsoft Edge Read Aloud WebSocket
    /// using Windows Schannel (`native-tls`) and pure-Rust `Sec-MS-GEC` v2 DRM token.
    pub fn synthesize_edge_mp3(text: &str, voice_id: &str) -> Result<Vec<u8>, String> {
        Self::synthesize_edge_mp3_cancellable(text, voice_id, None)
    }

    fn synthesize_edge_mp3_cancellable(
        text: &str,
        voice_id: &str,
        cancel: Option<(&AtomicU64, u64)>,
    ) -> Result<Vec<u8>, String> {
        use crate::edge_drm::{
            generate_muid, generate_sec_ms_gec_v2, CHROMIUM_MAJOR_VERSION, SEC_MS_GEC_VERSION,
            TRUSTED_CLIENT_TOKEN,
        };
        use tungstenite::client::IntoClientRequest;
        use tungstenite::{connect, Message};

        let conn_id = uuid::Uuid::new_v4().simple().to_string().to_uppercase();
        let gec = generate_sec_ms_gec_v2();
        let url = format!(
            "wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken={TRUSTED_CLIENT_TOKEN}&Sec-MS-GEC={gec}&Sec-MS-GEC-Version={SEC_MS_GEC_VERSION}&ConnectionId={conn_id}"
        );

        let mut req = url
            .into_client_request()
            .map_err(|e| format!("Edge TTS request error: {e}"))?;
        let headers = req.headers_mut();
        headers.insert(
            "Origin",
            "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold"
                .parse()
                .unwrap(),
        );
        headers.insert("Pragma", "no-cache".parse().unwrap());
        headers.insert("Cache-Control", "no-cache".parse().unwrap());
        headers.insert(
            "User-Agent",
            format!("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/{CHROMIUM_MAJOR_VERSION}.0.0.0 Safari/537.36 Edg/{CHROMIUM_MAJOR_VERSION}.0.0.0")
                .parse()
                .unwrap(),
        );
        headers.insert(
            "Cookie",
            format!("muid={};", generate_muid()).parse().unwrap(),
        );

        let (mut socket, _) =
            connect(req).map_err(|e| format!("Edge TTS WebSocket connect failed: {e}"))?;
        if let tungstenite::stream::MaybeTlsStream::NativeTls(tls) = socket.get_mut() {
            let tcp = tls.get_ref();
            let _ = tcp.set_read_timeout(Some(Duration::from_secs(12)));
            let _ = tcp.set_write_timeout(Some(Duration::from_secs(10)));
        }

        let ts = edge_timestamp();
        let cfg_msg = format!(
            "X-Timestamp:{ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{{\"context\":{{\"synthesis\":{{\"audio\":{{\"metadataoptions\":{{\"sentenceBoundaryEnabled\":\"false\",\"wordBoundaryEnabled\":\"false\"}},\"outputFormat\":\"audio-24khz-48kbitrate-mono-mp3\"}}}}}}}}"
        );
        socket
            .send(Message::Text(cfg_msg.into()))
            .map_err(|e| format!("Edge TTS config send failed: {e}"))?;

        let esc_text = sanitize_xml_text(text);
        let lang = voice_id
            .split('-')
            .take(2)
            .collect::<Vec<_>>()
            .join("-");
        let req_id = uuid::Uuid::new_v4().simple().to_string();
        let ssml = format!(
            "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='{lang}'><voice name='{voice_id}'><prosody pitch='+0Hz' rate='+5%' volume='+0%'>{esc_text}</prosody></voice></speak>"
        );
        let ssml_msg = format!(
            "X-RequestId:{req_id}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:{ts}\r\nPath:ssml\r\n\r\n{ssml}"
        );
        socket
            .send(Message::Text(ssml_msg.into()))
            .map_err(|e| format!("Edge TTS SSML send failed: {e}"))?;

        let mut mp3_bytes = Vec::new();
        loop {
            if let Some((gen_atom, expected)) = cancel {
                if gen_atom.load(Ordering::Relaxed) != expected {
                    let _ = socket.close(None);
                    return Err("Edge TTS cancelled".into());
                }
            }
            match socket.read() {
                Ok(Message::Binary(bin)) => {
                    if bin.len() >= 2 {
                        let header_len = u16::from_be_bytes([bin[0], bin[1]]) as usize;
                        if bin.len() > 2 + header_len {
                            let header = String::from_utf8_lossy(&bin[2..2 + header_len]);
                            if header.contains("Path:audio") {
                                mp3_bytes.extend_from_slice(&bin[2 + header_len..]);
                            }
                        }
                    }
                }
                Ok(Message::Text(txt)) => {
                    if txt.contains("Path:turn.end") {
                        break;
                    }
                }
                Ok(Message::Close(_)) => break,
                Ok(_) => {}
                Err(e) => {
                    if mp3_bytes.is_empty() {
                        return Err(format!("Edge TTS read error: {e}"));
                    }
                    break;
                }
            }
        }

        let _ = socket.close(None);
        if mp3_bytes.is_empty() {
            return Err("Edge TTS returned empty audio".into());
        }
        Ok(mp3_bytes)
    }

    /// Play MP3 audio bytes asynchronously via rodio; respects generation cancellation.
    pub fn play_mp3_bytes_blocking(&self, mp3_bytes: Vec<u8>, gen: u64) -> Result<(), String> {
        let (_stream, handle) =
            rodio::OutputStream::try_default().map_err(|e| format!("Audio output error: {e}"))?;
        let sink = Arc::new(
            rodio::Sink::try_new(&handle).map_err(|e| format!("Audio sink error: {e}"))?,
        );
        let decoder = rodio::Decoder::new(Cursor::new(mp3_bytes))
            .map_err(|e| format!("Audio decode error: {e}"))?;

        if self.generation.load(Ordering::Relaxed) != gen {
            return Ok(());
        }
        sink.append(decoder);
        self.is_playing.store(true, Ordering::SeqCst);
        {
            *self.current_sink.lock() = Some(sink.clone());
        }

        loop {
            if self.generation.load(Ordering::Relaxed) != gen {
                sink.stop();
                break;
            }
            if sink.empty() {
                break;
            }
            std::thread::sleep(Duration::from_millis(40));
        }

        if self.generation.load(Ordering::Relaxed) == gen {
            let _ = self.current_sink.lock().take();
            self.is_playing.store(false, Ordering::SeqCst);
        }
        Ok(())
    }

    /// Offline fallback using native Windows SAPI5 via env var (zero quote injection, cancellable).
    #[cfg(target_os = "windows")]
    pub fn speak_sapi_fallback(&self, text: &str, gen: u64) -> Result<(), String> {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        if self.generation.load(Ordering::Relaxed) != gen {
            return Ok(());
        }
        let ps = "Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Speak($env:CLICKY_TTS_TEXT)";
        let child = std::process::Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", ps])
            .env("CLICKY_TTS_TEXT", text)
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .map_err(|e| e.to_string())?;
        *self.sapi_child.lock() = Some(child);
        loop {
            if self.generation.load(Ordering::Relaxed) != gen {
                if let Some(mut c) = self.sapi_child.lock().take() {
                    let _ = c.kill();
                }
                return Ok(());
            }
            let done = match self.sapi_child.lock().as_mut() {
                Some(c) => c.try_wait().map_err(|e| e.to_string())?.is_some(),
                None => true,
            };
            if done {
                break;
            }
            std::thread::sleep(Duration::from_millis(40));
        }
        if self.generation.load(Ordering::Relaxed) == gen {
            let _ = self.sapi_child.lock().take();
        }
        Ok(())
    }

    #[cfg(not(target_os = "windows"))]
    pub fn speak_sapi_fallback(&self, _text: &str, _gen: u64) -> Result<(), String> {
        Ok(())
    }

    /// Synthesize and speak a phrase (with optional cached MP3 bytes) cleanly on a background thread.
    pub fn speak_with_cache<F>(
        self: &Arc<Self>,
        text: String,
        voice_id: String,
        cached_mp3: Option<Vec<u8>>,
        on_cached: F,
    ) where
        F: FnOnce(Vec<u8>) + Send + 'static,
    {
        let gen = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        if let Some(sink) = self.current_sink.lock().take() {
            sink.stop();
        }
        #[cfg(target_os = "windows")]
        if let Some(mut child) = self.sapi_child.lock().take() {
            let _ = child.kill();
        }

        let player = self.clone();
        std::thread::Builder::new()
            .name("heyclicky-tts".into())
            .spawn(move || {
                let bytes_res = match cached_mp3 {
                    Some(b) => Ok(b),
                    None => match Self::synthesize_edge_mp3_cancellable(
                        &text,
                        &voice_id,
                        Some((&player.generation, gen)),
                    ) {
                        Ok(b) => {
                            on_cached(b.clone());
                            Ok(b)
                        }
                        Err(e) => Err(e),
                    },
                };

                if player.generation.load(Ordering::Relaxed) != gen {
                    return;
                }

                match bytes_res {
                    Ok(bytes) => {
                        if let Err(err) = player.play_mp3_bytes_blocking(bytes, gen) {
                            eprintln!("[TTS] Playback error: {err}");
                        }
                    }
                    Err(err) => {
                        eprintln!("[TTS] Edge TTS unavailable ({err}), using Windows SAPI5 fallback");
                        if player.generation.load(Ordering::Relaxed) == gen {
                            player.is_playing.store(true, Ordering::SeqCst);
                            let _ = player.speak_sapi_fallback(&text, gen);
                            if player.generation.load(Ordering::Relaxed) == gen {
                                player.is_playing.store(false, Ordering::SeqCst);
                            }
                        }
                    }
                }
            })
            .ok();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore]
    fn live_edge_tts_smoke() {
        let bytes = TtsPlayer::synthesize_edge_mp3(
            "hi i am clicky",
            "en-US-AvaMultilingualNeural",
        )
        .expect("Edge TTS live synthesis failed");
        println!("EDGE_TTS_OK bytes={}", bytes.len());
        assert!(bytes.len() > 2000, "MP3 too small: {}", bytes.len());
    }
}
