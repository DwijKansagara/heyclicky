# HeyClicky for Windows (v1.2.0)

**100% Free, Open-Source Windows 10/11 Desktop AI Buddy — Native Rust + Tauri v2 + Google Gemini + Free Edge Neural TTS**

**Made by Dwij Kansagara** · MIT Licensed (inspired by [`farzaa/clicky`](https://github.com/farzaa/clicky) and [heyclicky.com](https://www.heyclicky.com/))

- **Live Website:** [https://heyclicky.antideploy.app](https://heyclicky.antideploy.app)
- **Windows Installer & Portable ZIP:** [Latest GitHub Release (`v1.2.0`)](https://github.com/DwijKansagara/heyclicky/releases/tag/v1.2.0)
- **Research & Source Log:** [`docs/research-links.md`](./docs/research-links.md)

---

## 2-Step Quick Start

1. Get a **free Google Gemini API key** at [aistudio.google.com/apikey](https://aistudio.google.com/apikey) (no credit card needed).
2. Download & launch **`HeyClicky-Setup-x64.exe`** (or extract `HeyClicky-Windows-Portable.zip`), open the tray panel, paste your key under **Gemini**, and **hold `Ctrl + Alt`** to talk to Clicky anywhere on Windows.

*(Optional)* Deploy `worker/src/index.ts` to Cloudflare Workers (`wrangler secret put GEMINI_API_KEY`) and enable **Use Cloudflare Worker Proxy** in the tray panel so API keys never sit on client machines.

---

## What's Inside

| Path | Stack | Purpose |
|------|-------|---------|
| `apps/desktop/src-tauri` | Rust + Tauri v2 + Win32 `windows` | Native tray app, `WH_KEYBOARD_LL` `Ctrl+Alt` hook, DPI-aware multi-monitor capture (`WDA_EXCLUDEFROMCAPTURE`), Gemini SSE streaming, free Edge Neural TTS (`msedge-tts` + `rodio` + SAPI5 fallback), Windows Credential Manager storage |
| `apps/desktop/src/renderer` | React 19 + TS + Tailwind + Framer Motion | Dark rounded tray popover + transparent click-through overlay (blue cursor buddy, cubic bezier pointing, animated SVG drawings, waveform, follow-up chips, transient mode) |
| `worker/` | Cloudflare Workers (TS) | Gemini SSE proxy with Cloudflare Cache API (`stale-while-revalidate`), pagination, CORS, `.dev.vars.example` |
| `apps/web/` | React 19 + Vite + Tailwind + Hairline | Light `#F5F5F5` dotted desktop website with real HeyClicky YouTube demos, WebP lazy posters, debounced search, pagination, interactive Clicky playground |
| `apps/extension/` | Chromium Manifest V3 | Companion browser extension |
| `packages/shared/` | TypeScript | Shared schemas & helpers |

## Active Google Gemini Free-Tier Models (Verified Dec 2026)

- **Default:** `gemini-3.5-flash-lite` (fast free-tier multimodal vision & audio)
- **Fallback:** `gemini-3.8-flash`
- **Additional:** `gemini-4-hydrogen`, `gemini-3.1-flash-lite` + live `GET /v1beta/models` discovery directly inside Settings

## Build From Source

```powershell
# Desktop UI + Rust Tauri v2
npm run build:renderer --workspace=@heyclicky/desktop
cargo test --manifest-path apps/desktop/src-tauri/Cargo.toml

# Website
npm run build --workspace=@heyclicky/web
```

## License

MIT License — Copyright © Farza Majeed (`farzaa/clicky`) & Dwij Kansagara (Windows port). See [`LICENSE`](./LICENSE).
