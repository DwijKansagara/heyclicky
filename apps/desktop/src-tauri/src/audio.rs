//! Live microphone capture using `cpal` + WAV encoding via `hound`.
//! Streams real-time RMS audio amplitude to Clicky's pulsing waveform animation.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use hound::{SampleFormat, WavSpec, WavWriter};
use parking_lot::Mutex;
use std::io::Cursor;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;

pub struct MicRecorder {
    recording: Arc<AtomicBool>,
    samples: Arc<Mutex<Vec<i16>>>,
    sample_rate: Arc<Mutex<u32>>,
    stop_tx: Mutex<Option<std::sync::mpsc::Sender<()>>>,
}

impl MicRecorder {
    pub fn new() -> Self {
        Self {
            recording: Arc::new(AtomicBool::new(false)),
            samples: Arc::new(Mutex::new(Vec::new())),
            sample_rate: Arc::new(Mutex::new(16_000)),
            stop_tx: Mutex::new(None),
        }
    }

    pub fn list_input_devices() -> Vec<String> {
        let host = cpal::default_host();
        let Ok(devices) = host.input_devices() else {
            return vec!["System Default Microphone".into()];
        };
        let mut names: Vec<String> = devices
            .filter_map(|d| d.name().ok())
            .collect();
        if names.is_empty() {
            names.push("System Default Microphone".into());
        }
        names
    }

    pub fn start<F>(&self, preferred_device: &str, on_level: F) -> Result<(), String>
    where
        F: Fn(f32) + Send + Sync + 'static,
    {
        if self.recording.swap(true, Ordering::SeqCst) {
            return Ok(());
        }
        self.samples.lock().clear();

        let samples_ref = self.samples.clone();
        let sr_ref = self.sample_rate.clone();
        let rec_flag = self.recording.clone();
        let preferred = preferred_device.to_string();
        let (tx, rx) = std::sync::mpsc::channel::<()>();
        *self.stop_tx.lock() = Some(tx);

        std::thread::Builder::new()
            .name("heyclicky-mic".into())
            .spawn(move || {
                let host = cpal::default_host();
                let device = if !preferred.is_empty() {
                    host.input_devices()
                        .ok()
                        .and_then(|mut ds| ds.find(|d| d.name().ok().as_deref() == Some(&preferred)))
                        .or_else(|| host.default_input_device())
                } else {
                    host.default_input_device()
                };

                let Some(device) = device else {
                    rec_flag.store(false, Ordering::SeqCst);
                    return;
                };

                let Ok(supported) = device.default_input_config() else {
                    rec_flag.store(false, Ordering::SeqCst);
                    return;
                };
                let channels = supported.channels() as usize;
                let sr = supported.sample_rate().0;
                *sr_ref.lock() = sr;
                let config: cpal::StreamConfig = supported.into();

                let callback_level = Arc::new(on_level);
                let cb_samples = samples_ref.clone();
                let cb_lvl = callback_level.clone();

                let stream = match device.build_input_stream(
                    &config,
                    move |data: &[f32], _| {
                        let mut mono_buf = cb_samples.lock();
                        let mut sum_sq = 0.0f32;
                        let mut count = 0usize;
                        for frame in data.chunks(channels.max(1)) {
                            let s = frame[0].clamp(-1.0, 1.0);
                            sum_sq += s * s;
                            count += 1;
                            mono_buf.push((s * i16::MAX as f32) as i16);
                        }
                        if count > 0 {
                            let rms = (sum_sq / count as f32).sqrt();
                            let level = (rms * 5.0).clamp(0.0, 1.0);
                            cb_lvl(level);
                        }
                    },
                    |_err| {},
                    None,
                ) {
                    Ok(s) => s,
                    Err(_) => {
                        rec_flag.store(false, Ordering::SeqCst);
                        return;
                    }
                };

                let _ = stream.play();
                // Keep stream alive until stop signal
                let _ = rx.recv();
                drop(stream);
                rec_flag.store(false, Ordering::SeqCst);
            })
            .map_err(|e| e.to_string())?;

        Ok(())
    }

    pub fn stop_and_encode_wav(&self) -> Option<Vec<u8>> {
        if let Some(tx) = self.stop_tx.lock().take() {
            let _ = tx.send(());
        }
        self.recording.store(false, Ordering::SeqCst);
        std::thread::sleep(std::time::Duration::from_millis(60));

        let samples = self.samples.lock().clone();
        if samples.len() < 1600 {
            return None; // Too short / silence
        }
        let sample_rate = *self.sample_rate.lock();

        let mut wav_bytes = Vec::new();
        let spec = WavSpec {
            channels: 1,
            sample_rate,
            bits_per_sample: 16,
            sample_format: SampleFormat::Int,
        };
        {
            let mut cursor = Cursor::new(&mut wav_bytes);
            let mut writer = WavWriter::new(&mut cursor, spec).ok()?;
            for s in samples {
                let _ = writer.write_sample(s);
            }
            let _ = writer.finalize();
        }
        Some(wav_bytes)
    }

    pub fn cancel(&self) {
        if let Some(tx) = self.stop_tx.lock().take() {
            let _ = tx.send(());
        }
        self.recording.store(false, Ordering::SeqCst);
        self.samples.lock().clear();
    }
}
