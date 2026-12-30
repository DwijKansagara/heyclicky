# CONTEXT — Task-to-File Routing Table

| Task / Area | Exact Files to Read | Rules / Constraints |
| :--- | :--- | :--- |
| **Tray, Window Lifecycle & App Entry** | `apps/desktop/src-tauri/src/main.rs`, `lib.rs`, `state.rs`, `commands.rs` | Single-instance tray app; zero console window; API key stored via Windows Credential Manager (`CredWriteW`/`CredReadW`). |
| **Global `Ctrl+Alt` Hook** | `apps/desktop/src-tauri/src/hotkey.rs` | Native Win32 `WH_KEYBOARD_LL`; detects L/R Ctrl+Alt press/release; never swallow `Ctrl+Alt+Del`; `Esc` cancels. |
| **Screen Capture & Multi-Monitor DPI** | `apps/desktop/src-tauri/src/screen.rs` | DPI V2, `EnumDisplayMonitors`, `BitBlt`, JPEG 1280px q80, negative-origin & scale-factor coordinate mapping + unit tests. |
| **Gemini Client & Directives** | `apps/desktop/src-tauri/src/gemini.rs`, `guidance.rs` | Verified Dec 2026 default `gemini-3.5-flash-lite` (fallback `gemini-3.8-flash`); SSE streaming; `[POINT]`, `[DRAW]`, `[STEPS]`, `[FOLLOWUPS]`. |
| **Mic Capture & Edge Neural TTS** | `apps/desktop/src-tauri/src/audio.rs`, `edge_drm.rs`, `tts.rs` | `cpal`+`hound`; pure-Rust `Sec-MS-GEC` v2 + `tungstenite` (`native-tls`, NO `rustls`/`aws-lc-sys`) + `rodio` + SAPI5 fallback. |
| **Win32 Overlay & Click-Through** | `apps/desktop/src-tauri/src/overlay_win32.rs` | `WS_EX_LAYERED \| WS_EX_TRANSPARENT \| WS_EX_TOPMOST \| WS_EX_NOACTIVATE \| WS_EX_TOOLWINDOW`, `WDA_EXCLUDEFROMCAPTURE`. |
| **Desktop Renderer UI** | `apps/desktop/src/renderer/main.tsx`, `App.tsx`, `PanelApp.tsx`, `OverlayApp.tsx`, `index.css` | Dark Loom-style popover + blue cursor (`rotate-[-35deg]`), bezier arc flight, SVG draw, captions, transient 1s fade. |
| **Cloudflare Worker Proxy** | `worker/src/index.ts`, `worker/wrangler.toml`, `worker/.dev.vars.example` | `/health`, `/models`, `/voices` (Cache API + SWR), `/chat` SSE, `/tts`. Never commit `.dev.vars`. |
| **Website (`heyclicky.antideploy.app`)** | `apps/web/src/App.tsx`, `apps/web/src/lib/cache.ts`, `apps/web/src/components/*.tsx`, `apps/web/public/_headers` | Light `#F5F5F5` dotted canvas, lowercase `Inter` 500, Aqua Glass CTA, verbatim Farza note, real YouTube IDs, `v1.2.0` release links. |
| **Deploy & GitHub Release** | `apps/web/scripts/deploy.mjs`, `.github/workflows/release-windows.yml` | Existing repo `DwijKansagara/heyclicky` + existing AntiDeploy app only. Attach `HeyClicky-Setup-x64.exe` & `HeyClicky-Windows-Portable.zip`. |
| **Browser Extension** | `apps/extension/manifest.json`, `apps/extension/src/*.ts` | Companion MV3 extension. |
| **Shared & Tests** | `packages/shared/src/*.ts`, `tests/acceptance-matrix.test.mjs` | Verify `tsc --noEmit` & unit tests before release. |
