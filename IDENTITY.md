# IDENTITY — HeyClicky Monorepo

## Stack
- **Desktop (`apps/desktop`)**: Rust + Tauri v2 (`src-tauri/`) + React/Vite/Tailwind (`src/renderer/`), Win32 native hooks & overlay, pure-Rust Edge Neural TTS (`Sec-MS-GEC` v2), Google Gemini API.
- **Website (`apps/web`)**: React + TypeScript + Vite + Tailwind CSS + Framer Motion + Hairline (`https://heyclicky.antideploy.app`, app id `c246cd5a-0385-47b2-aab2-c1ea680be3a4`).
- **Worker (`worker`)**: Cloudflare Worker proxy (`worker/src/index.ts`) — Gemini SSE streaming, Cache API + SWR.
- **Extension (`apps/extension`)**: Chromium Manifest V3 companion extension.
- **Shared (`packages/shared`)**: Shared TypeScript types, prompts, and primitive parsers.

## Entry Points
- Desktop Rust: `apps/desktop/src-tauri/src/main.rs`, `apps/desktop/src-tauri/src/lib.rs`
- Desktop UI: `apps/desktop/src/renderer/main.tsx` -> `App.tsx` (`PanelApp.tsx`, `OverlayApp.tsx`)
- Website: `apps/web/src/main.tsx` -> `apps/web/src/App.tsx`
- Worker: `worker/src/index.ts`
- Extension: `apps/extension/src/background.ts`, `apps/extension/manifest.json`

## Build, Test & Deploy Commands (Keep All Caches on `E:`)
Always set before Rust/Cargo commands (GNU target, `-j 2` to avoid OOM on ~5.8 GB free RAM):
```powershell
$env:RUSTUP_HOME = 'E:\Tools\rustup'
$env:CARGO_HOME = 'E:\Tools\cargo'
$env:CARGO_TARGET_DIR = 'E:\Build\heyclicky-target'
$env:NPM_CONFIG_CACHE = 'E:\npm-cache'
$env:PATH = "E:\Tools\cargo\bin;E:\Tools\mingw64\bin;$env:PATH"
```
- Rust check / unit tests: `cargo check -j 2`, `cargo test --lib -j 2` (cwd: `apps/desktop/src-tauri`)
- Rust release build: `cargo build --release -j 2` -> `E:\Build\heyclicky-target\release\heyclicky.exe` (+ `WebView2Loader.dll`)
- Desktop renderer: `npm run build:renderer --workspace=@heyclicky/desktop`
- Website build: `npm run build:web` (`apps/web/dist`)
- Website deploy: `node apps/web/scripts/deploy.mjs` -> `https://heyclicky.antideploy.app`
- Shared / Extension: `npm run build:shared`, `npm run build:extension`
- Acceptance tests: `npm test` (`node --test tests/acceptance-matrix.test.mjs`)

## Directory Roles
- `apps/desktop/` — Windows 10/11 Rust + Tauri v2 desktop app (tray, `Ctrl+Alt` hook, overlay, Gemini, Edge TTS)
- `apps/web/` — 1:1 light dotted-desktop landing site + GitHub Release download hub
- `apps/extension/` — Companion Chromium MV3 extension
- `worker/` — Optional Cloudflare Worker proxy keeping Gemini keys server-side
- `packages/shared/` — Shared schemas, prompts, and tests
- `docs/` — `research-links.md` reference log
- `tests/` — Repo-level acceptance tests
- `reference/` — Upstream `farzaa/clicky` study reference (do not edit)
