//! Parses and strips inline AI directives from HeyClicky responses:
//!   [POINT:x,y:label] or [POINT:x,y:label:screenN] or [POINT:none]
//!   [DRAW:circle|arrow|box|highlight:x1,y1,x2,y2:label] (optional :screenN)
//!   [STEPS:step 1|step 2|...]
//!   [FOLLOWUPS:opt 1|opt 2|opt 3]

use regex::Regex;
use serde::{Deserialize, Serialize};
use std::sync::LazyLock;

static RE_POINT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"\[POINT:(?:none|(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?::([^\]:]+?))?(?::screen(\d+))?)\]",
    )
    .expect("valid RE_POINT regex")
});

static RE_DRAW: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"\[DRAW:(circle|arrow|box|highlight):(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?::([^\]:]*?))?(?::screen(\d+))?\]",
    )
    .expect("valid RE_DRAW regex")
});

static RE_STEPS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[STEPS:([^\]]+)\]").expect("valid RE_STEPS regex"));

static RE_FOLLOWUPS: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[FOLLOWUPS:([^\]]+)\]").expect("valid RE_FOLLOWUPS regex"));

static RE_STRIP_ALL: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\[(?:POINT|DRAW|STEPS|FOLLOWUPS):[^\]]*\]").expect("valid RE_STRIP_ALL regex")
});

static RE_WHITESPACE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\s{2,}").expect("valid RE_WHITESPACE regex"));

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PointDirective {
    pub x: f64,
    pub y: f64,
    pub label: String,
    pub screen_index: Option<usize>, // 0-based index internally (screen1 -> 0)
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DrawDirective {
    pub shape: String, // circle | arrow | box | highlight
    pub x1: f64,
    pub y1: f64,
    pub x2: f64,
    pub y2: f64,
    pub label: String,
    pub screen_index: Option<usize>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ParsedResponse {
    pub spoken_text: String,
    pub point: Option<PointDirective>,
    pub draws: Vec<DrawDirective>,
    pub steps: Vec<String>,
    pub followups: Vec<String>,
}

pub fn parse_response(raw: &str) -> ParsedResponse {
    let mut point: Option<PointDirective> = None;
    for cap in RE_POINT.captures_iter(raw) {
        if let (Some(xm), Some(ym)) = (cap.get(1), cap.get(2)) {
            let x = xm.as_str().parse::<f64>().unwrap_or(0.0);
            let y = ym.as_str().parse::<f64>().unwrap_or(0.0);
            let label = cap
                .get(3)
                .map(|m| m.as_str().trim().to_string())
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "here".to_string());
            let screen_index = cap
                .get(4)
                .and_then(|m| m.as_str().parse::<usize>().ok())
                .map(|n| n.saturating_sub(1));
            point = Some(PointDirective {
                x,
                y,
                label,
                screen_index,
            });
        }
    }

    let mut draws = Vec::new();
    for cap in RE_DRAW.captures_iter(raw) {
        let shape = cap[1].to_string();
        let x1 = cap[2].parse::<f64>().unwrap_or(0.0);
        let y1 = cap[3].parse::<f64>().unwrap_or(0.0);
        let x2 = cap[4].parse::<f64>().unwrap_or(0.0);
        let y2 = cap[5].parse::<f64>().unwrap_or(0.0);
        let label = cap
            .get(6)
            .map(|m| m.as_str().trim().to_string())
            .unwrap_or_default();
        let screen_index = cap
            .get(7)
            .and_then(|m| m.as_str().parse::<usize>().ok())
            .map(|n| n.saturating_sub(1));
        draws.push(DrawDirective {
            shape,
            x1,
            y1,
            x2,
            y2,
            label,
            screen_index,
        });
    }

    let mut steps = Vec::new();
    for cap in RE_STEPS.captures_iter(raw) {
        for part in cap[1].split('|') {
            let trimmed = part.trim();
            if !trimmed.is_empty() {
                steps.push(trimmed.to_string());
            }
        }
    }

    let mut followups = Vec::new();
    for cap in RE_FOLLOWUPS.captures_iter(raw) {
        for part in cap[1].split('|') {
            let trimmed = part.trim();
            if !trimmed.is_empty() && followups.len() < 4 {
                followups.push(trimmed.to_string());
            }
        }
    }

    let stripped = RE_STRIP_ALL.replace_all(raw, " ");
    let spoken_text = strip_markdown_for_speech(&stripped);

    ParsedResponse {
        spoken_text,
        point,
        draws,
        steps,
        followups,
    }
}

/// Strip raw markdown symbols, extra whitespace, and unclosed trailing directive tags
/// so TTS never reads control brackets or asterisks aloud.
pub fn strip_markdown_for_speech(text: &str) -> String {
    let mut s = RE_STRIP_ALL.replace_all(text, " ").to_string();
    // Hide partial streaming tag at the end while tokens arrive
    if let Some(idx) = s.rfind('[') {
        let tail = &s[idx..];
        if !tail.contains(']')
            && (tail.starts_with("[P")
                || tail.starts_with("[D")
                || tail.starts_with("[S")
                || tail.starts_with("[F"))
        {
            s.truncate(idx);
        }
    }
    let cleaned = s.replace(['*', '`', '#'], "");
    RE_WHITESPACE.replace_all(cleaned.trim(), " ").to_string()
}

/// Split streaming text into complete spoken sentences for low-latency chunked TTS.
pub fn extract_ready_sentences(buffer: &str) -> (Vec<String>, String) {
    let mut ready = Vec::new();
    let mut start = 0;
    let bytes = buffer.as_bytes();
    for (i, ch) in buffer.char_indices() {
        let is_term = matches!(ch, '.' | '!' | '?');
        if is_term {
            let next_i = i + ch.len_utf8();
            let followed_by_space = next_i < bytes.len() && bytes[next_i].is_ascii_whitespace();
            if followed_by_space && next_i - start >= 18 {
                let slice = buffer[start..next_i].trim();
                if !slice.is_empty() {
                    ready.push(slice.to_string());
                }
                start = next_i;
            }
        }
    }
    (ready, buffer[start..].trim_start().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_point_with_screen_and_strips_tags() {
        let raw = "click the save icon up top. [POINT:1120,48:save button:screen2]";
        let parsed = parse_response(raw);
        assert_eq!(parsed.spoken_text, "click the save icon up top.");
        let pt = parsed.point.expect("expected point");
        assert_eq!(pt.x, 1120.0);
        assert_eq!(pt.y, 48.0);
        assert_eq!(pt.label, "save button");
        assert_eq!(pt.screen_index, Some(1));
    }

    #[test]
    fn parses_point_none_gracefully() {
        let raw = "html is the skeleton of the web. [POINT:none]";
        let parsed = parse_response(raw);
        assert!(parsed.point.is_none());
        assert_eq!(parsed.spoken_text, "html is the skeleton of the web.");
    }

    #[test]
    fn parses_draw_steps_and_followups() {
        let raw = "here is the export menu. [DRAW:circle:120,80,160,120:export:screen1] [DRAW:arrow:300,200,150,100:look here] [STEPS:open file|pick export|save png] [FOLLOWUPS:explain shortcuts|show dark mode|try another]";
        let parsed = parse_response(raw);
        assert_eq!(parsed.spoken_text, "here is the export menu.");
        assert_eq!(parsed.draws.len(), 2);
        assert_eq!(parsed.draws[0].shape, "circle");
        assert_eq!(parsed.draws[0].screen_index, Some(0));
        assert_eq!(parsed.draws[1].shape, "arrow");
        assert_eq!(parsed.draws[1].screen_index, None);
        assert_eq!(parsed.steps, vec!["open file", "pick export", "save png"]);
        assert_eq!(
            parsed.followups,
            vec!["explain shortcuts", "show dark mode", "try another"]
        );
    }

    #[test]
    fn hides_partial_streaming_tag() {
        let partial = "click right over here [POINT:420,1";
        assert_eq!(strip_markdown_for_speech(partial), "click right over here");
    }
}
