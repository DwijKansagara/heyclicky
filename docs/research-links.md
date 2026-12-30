# Research Links & Implementation Takeaways

Reviewed on 2026-12-31 before rebuilding **HeyClicky for Windows** (`DwijKansagara/heyclicky`).

## [A] Architecture Diagrams, DeepWiki & Original Repo
- **GitDiagram (`https://gitdiagram.com/farzaa/clicky`)**: Confirmed 5 subsystems: Entry & Shortcuts, Dictation, Companion Response, Presentation, and Support (Cloudflare Worker proxy).
- **DeepWiki (`https://deepwiki.com/farzaa/clicky`)**: Indexed commit `a80fa807`. Documented `CompanionManager` central state machine, `OverlayWindow` transparent non-activating panel, `BuddyTranscriptionProvider` pluggable STT, and Cloudflare Worker secret isolation.
- **Official Repo (`https://github.com/farzaa/clicky`)** & **`AGENTS.md`**: Cloned locally in `reference/clicky-upstream`. Key rules: keep API keys out of binaries via Cloudflare Worker, listen-only global shortcut monitor for bare modifier combo (`ctrl+option` / `Ctrl+Alt`), transient cursor mode fading 1s after completion, and `[POINT:x,y:label:screenN]` tag protocol.

## [B] Exact `farzaa/clicky` Source Modules Reviewed (Local Clone)
1. `leanring_buddyApp.swift` (89 lines) — Menu bar / tray-only app entry point; starts `CompanionManager` and opens control popover when onboarding/permissions are needed; optional launch-on-startup item.
2. `MenuBarPanelManager.swift` (243 lines) — Tray status icon + borderless non-activating `KeyablePanel` (can accept text focus without activating the app); auto-dismisses on outside click or `Esc`.
3. `GlobalPushToTalkShortcutMonitor.swift` (132 lines) — Listen-only low-level keyboard hook detecting modifier-only press/release transitions without swallowing normal system shortcuts; never restarts while active.
4. `CompanionManager.swift` (1026 lines) — Central state machine (`idle`, `listening`, `processing`, `responding`), barge-in cancellation on hotkey re-press, transient cursor fade scheduling (waits for TTS + pointing completion, then 1s delay), warm lowercase Clicky system prompt, and `[POINT:...]` parsing.
5. `BuddyDictationManager.swift` (866 lines) — Push-to-talk audio session lifecycle, RMS amplitude reporting for live waveform, keyterms, and fallback finalize timer.
6. `BuddyTranscriptionProvider.swift` (100 lines) — Pluggable STT interface with ordered fallback strategy.
7. `AppleSpeechTranscriptionProvider.swift` (147 lines) — On-device local fallback STT (mirrored on Windows via Gemini native multimodal audio input + Windows SAPI / Speech Recognition fallback).
8. `CompanionScreenCaptureUtility.swift` (132 lines) — Multi-monitor capture excluding own overlay windows, sorting cursor screen first ("primary focus"), resizing to ~1280px longest edge JPEG (0.8 quality), labeling actual pixel dimensions for coordinate accuracy.
9. `ClaudeAPI.swift` (291 lines) — SSE streaming vision client with TLS warmup HEAD request and MIME magic-byte detection (replaced by Google Gemini API `streamGenerateContent?alt=sse`).
10. `OpenAIAPI.swift` (142 lines) — Secondary vision provider (replaced by Google Gemini Flash-Lite fallback model).
11. `ElevenLabsTTSClient.swift` (81 lines) — Single active audio player with instant `stopPlayback()` for barge-in and `isPlaying` flag for transient hide scheduling (replaced by free Microsoft Edge Neural TTS + Windows SAPI5 offline fallback).
12. `ElementLocationDetector.swift` (335 lines) — Aspect-ratio-matched coordinate scaling and clamping back to display-local coords before mapping onto multi-monitor virtual desktop.
13. `CompanionPanelView.swift` (761 lines) — Dark, minimal, rounded Loom-style control popover (320px wide) with status dot, hotkey instruction, model selector, permissions status, and quit control.
14. `CompanionResponseOverlay.swift` (217 lines) — Non-activating, click-through streaming caption card near cursor with edge-flip clamping.
15. `OverlayWindow.swift` (881 lines) — Full-screen transparent, topmost, non-activating, click-through overlay hosting the vibrant blue triangle cursor buddy (`-35°` default angle), spring physics (`response: 0.2, dampingFraction: 0.6`), cubic bezier flight arc with ~1.3x mid-flight scale pulse, waveform (listening), spinner (processing), and pop-in pointer bubble.
16. `WindowPositionManager.swift` (262 lines) — Multi-monitor screen detection and permission settings launcher.
17. `ClickyAnalytics.swift` (121 lines) — Optional telemetry hook (intentionally zero third-party telemetry in this local-first open-source Windows port).
18. `worker/src/index.ts` (141 lines) — Cloudflare Worker proxy keeping API keys out of client binaries (rebuilt for Google Gemini API SSE streaming + CORS + validation).

## [C] Official HeyClicky Product, Changelog, Trust & Current Live Site
- **`https://www.heyclicky.com/`**: Light `#F5F5F5` dotted desktop canvas, draggable OS `.mov` windows, winking keyboard-shortcut logo, kaomoji (`^ ω ^`, `{ ^-^ }`, `(¬_¬)`, `¯\_(ツ)_/¯`), sticky note with Farza's verbatim quote ("we all have access to the same ai models... | farza, founder"), authentic community reactions (e.g., Greg Brockman `@gdb`, Josh Pigford `@Shpigford`), iPod Touch easter egg.
- **`https://www.heyclicky.com/changelog`**: v1.1.7 (Nov 21, 2026) highlights — scroll-anchored drawings, proactive morning suggestions with yellow-pad hover plans, next-step pills after answers, cursor staying above own windows, sharp morphing, multi-monitor island following cursor, transient cursor mode, 117 dictation languages, 18 UI languages.
- **`https://www.heyclicky.com/trust`**: Clear privacy guarantees — screen only captured on hotkey, screenshots never persisted to disk, no background tracking, explicit data deletion.
- **`https://heyclicky.antideploy.app`** (audit findings): Existing site has strong light `#F5F5F5` dotted aesthetic + Aqua Glass CTA + Hairline keyboard, BUT contains: (1) placeholder YouTube IDs in `DesktopHero.tsx` (Rickroll/Despacito/Gangnam Style), (2) non-verbatim Farza founder note, (3) UTF-8 mojibake (`Â·`, `â€¢`, `â–¶||`) in `Footer.tsx`, `FeedbackWall.tsx`, `ChangelogSection.tsx`, `Navbar.tsx`, (4) pricing cards referencing `$20/mo`/`$100/mo` rather than pure 100% Free & Open Source showcase, (5) fake placeholder feedback names instead of official HeyClicky community posts, and (6) downloads pointing to bloated 107MB Electron v1.1.7 `.exe`.

## [D] YouTube Demos & Founder Context (Verified via oEmbed)
- `ZX9A31WoBEs` — *Clicky - Open Source AI Teacher That Lives Next to Your Cursor* (`TechWealth Hub`)
- `X6XrWjWZeJ4` — *This AI Makes You a Pro at Any App in Minutes* (`SCALER`)
- `Z98ZuXR7kDM` — *How to start over after shutting down a $100M Company | Farza Majeed* (`Omar Waseem`)
- Official HeyClicky demo IDs verified live via oEmbed: `ER8TCqFjaYI` (`hi im clicky`), `nT16HPxYX-s` (`we built an ai that draws on your screen.`), `YlW_-hdw7hs` (`introducing real-time graphics.`), `xOkfw1_ePhg` (`we shipped something new.`), `bLnkvjw7j84` (`introducing spatial context.`), `km54y7Xd_7g` (`introducing screen-aware dictation.`), `qlFgqOVcfdg` (`introducing agent buddies`), `xd6zqghDDb0` (`heyclicky is now on windows`), `GRuNsFM_CBU` (`our new logo is a keyboard shortcut.`), `46t-mCH-AQw` (`the world's cutest ai interface`), `M7EZoppNP8Q` (`This AI Tool Draws on Your Screen to Teach You Anything`).
- **YC Library (`https://www.ycombinator.com/library/fY-this-is-how-you-should-actually-make-launch-videos`)**: Show the real product working immediately in short tight demos rather than abstract promises — applied directly to the interactive playground & `.mov` windows on the website.

## [E] Windows Native / Rust + Tauri v2 Reference Repos
- **`unn-Known1/clickyX`** (`docs/PROJECT_SPEC.md`, `ai/guidance.rs`, `audio/tts.rs`, `Cargo.toml`): Rust + Tauri v2 architecture, `xcap` multi-monitor screen capture, `cpal`+`hound` mic capture, regex guidance tag parser (`[POINT]`, `[RECT]`, `[SCRIBBLE]`, `[HIGHLIGHT]`, `[SHAPE]`), keyring secret storage, display hotplug watcher.
- **`ayzekhdawy/thukiwin`** (`README.md`, `src-tauri/Cargo.toml`, `lib.rs`): Proven Tauri v2 + `windows = "0.61"` Win32 `WH_KEYBOARD_LL` global hook + non-activating always-on-top overlay + `ms-settings:privacy-*` URI launcher + `tokio-tungstenite` for streaming Edge Neural TTS.
- **`ymorningstar/rody-companion`**: Repository structure verified (`app/src-tauri/src/platform.rs`, `supervisor.rs`, `OverlayView.tsx`; `main` branch paths returned 404 on raw fetch, tree confirmed Tauri v2 transparent click-through overlay + Edge TTS pattern).

## [F] Google Gemini Free-Tier API & Docs (Verified Dec 2026)
- `gemini-2.5-flash` / `gemini-2.5-pro` are deprecated/legacy-routed in late 2026.
- Active Google AI Studio free-tier models verified from live search & docs:
  - **`gemini-3.5-flash-lite`** — High-quota, ultra-low-latency multimodal Flash-Lite model (verified free-tier, routes legacy `gemini-2.5-flash`).
  - **`gemini-3.8-flash`** — Mainstream fast multimodal vision/audio model (free-tier access available).
  - **`gemini-4-hydrogen`** — Lightweight Gemini 4 generation model (free-tier entry point).
  - Live model catalog discovery: Our desktop app also supports fetching `GET /v1beta/models?key=...` dynamically to validate and list active models straight from Google's API so no model string can ever go stale.
- **TTS Strategy**: Microsoft Edge Neural TTS (`msedge-tts` WebSocket protocol, 100% free, zero API key, 6–8 curated warm/energetic presets) with sentence-chunked streaming playback queue + Windows SAPI5 offline fallback + optional Gemini TTS support if the user chooses a Gemini API key with audio access.
