# ReelForge — Product Roadmap

## Current State (May 2026)
- Local AI stack running in Docker: Redis, edge-tts, Whisper, BullMQ worker
- Web app (Next.js) running locally on port 3033
- 7-stage pipeline: script → TTS → B-roll → captions → FFmpeg → local storage → YouTube
- Supabase for auth + job metadata
- Jobs dispatched via Supabase Realtime — no direct Redis connection from web side

---

## Phase 1 — Ship Web App (Now → 2–4 weeks)

**Goal:** Users sign up on the web, run Docker locally, generate videos the same day.

### Infrastructure
- [x] Docker Compose stack (Redis, TTS, Whisper, Worker)
- [x] Supabase Realtime job dispatch (web inserts row → worker picks up via Realtime)
- [x] Worker startup drain (catches jobs queued while worker was offline)
- [ ] Fix Whisper Docker build (ENV PIP_NO_BUILD_ISOLATION=1 — retry build)
- [ ] Deploy web app to Vercel

### Vercel Deployment
- [ ] Set all env vars in Vercel dashboard (Supabase URL, anon key, service role key, YouTube OAuth)
- [ ] Update Google OAuth redirect URIs to production domain in Google Cloud Console
- [ ] Update YouTube OAuth redirect URI from localhost to production domain
- [ ] Smoke-test end-to-end: sign up → run Docker locally → generate video

### Onboarding
- [ ] Add `/setup` page (shown after first login): Docker download link, Ollama install steps, live health-check of local services
- [ ] Update README with one-command quick-start

---

## Phase 2 — Web Feature Completeness (4–8 weeks)

**Goal:** Everything a creator needs is in the web UI. No manual steps after initial setup.

### Video Pipeline
- [ ] Thumbnail generation (local diffusion model or template-based)
- [ ] Kokoro TTS as a second voice option (no Microsoft dependency)
- [ ] Improved caption styles (font, position, highlight colour)
- [ ] Per-scene duration control from the roadmap item

### Publishing
- [ ] Publish history page with thumbnail preview and stats
- [ ] Manual "Publish to YouTube" button on completed videos (already wired in worker, needs UI)
- [ ] Auto-publish scheduler UI (configure time of day, which roadmap, how many per day)

### Analytics
- [ ] View count sync from YouTube API
- [ ] Simple performance dashboard (views/day, top videos)

### Voice Cloning
- [ ] Voice sample upload UI in settings
- [ ] Per-language clone selection (e.g. English clone vs Spanish clone)
- [ ] Chatterbox health indicator in dashboard so user knows if it's running

---

## Phase 3 — Electron Desktop App (8–16 weeks)

**Goal:** One download, one double-click. No Docker, no terminal, no env files for the user.

### Architecture
- Electron shell wraps the Next.js web UI in a native window
- Electron main process manages all sidecar services:
  - Spawns Ollama (or checks if it's running on host)
  - Spawns Python services (TTS, Whisper, Chatterbox) as child processes via PyInstaller bundles
  - Spawns Redis (embedded or Docker-managed)
- IPC bridge: renderer ↔ main process for service health status
- System tray icon: start/stop services, show current job status

### Packaging
- Python services compiled to standalone binaries with PyInstaller (no Python install needed)
- FFmpeg bundled as a static binary
- Electron-builder produces:
  - Windows: `.exe` NSIS installer
  - macOS: `.dmg`
  - Linux: `.AppImage` (optional)
- Auto-updater via `electron-updater` + GitHub Releases

### Features unique to desktop
- GPU detection: auto-switch Whisper to CUDA/Metal if available
- Local video library browser with playback
- Drag-and-drop voice sample directly onto the app
- Offline-first: full pipeline works without internet (Supabase sync is optional/background)
- Native notifications when a video finishes generating

---

## Phase 4 — Growth (16+ weeks)

- **Team workspaces**: multiple users share a roadmap, assign videos
- **Custom fine-tuning**: fine-tune script generation on user's past top-performing scripts
- **Mobile companion**: iOS/Android app to approve videos before auto-publish, view stats
- **API**: webhook + REST API so power users can trigger generation from Zapier / n8n
- **Marketplace**: share roadmap templates with the community
