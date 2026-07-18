# ReelForge — Build Plan

> Web-first development strategy, migrating to Electron desktop app for production BYOC.
> Read this top-to-bottom. Each phase builds on the previous one.

---

## Current State

What is already working:

| Component | Status | Location |
|---|---|---|
| Next.js web app (dashboard + landing) | ✅ Built | `apps/web` |
| Video pipeline worker (BullMQ) | ✅ Built | `apps/worker` |
| TTS: Kokoro-82M (primary, local) | ✅ Built | `apps/kokoro-service` |
| TTS: edge-tts (fallback, online) | ✅ Built | `apps/tts-service` |
| TTS: Chatterbox (voice cloning) | ✅ Built | `apps/chatterbox-service` |
| Whisper caption service | ✅ Built | `apps/whisper-service` |
| FFmpeg video assembly — exact duration + transitions | ✅ Built | `apps/worker/src/lib/ffmpeg.ts` |
| Pexels B-roll fetcher | ✅ Built | `apps/worker/src/lib/pexels.ts` |
| YouTube upload — hardened metadata | ✅ Built | `apps/worker/src/lib/youtube.ts` |
| Supabase schema + migrations | ✅ Built | `supabase/migrations/` |
| Shared types + DB client | ✅ Built | `packages/shared`, `packages/db` |
| Auth pages (sign in / sign up) | ✅ Built | `apps/web/src/app/auth/` |
| Middleware route protection | ✅ Built | `apps/web/src/middleware.ts` |
| User settings (API keys, TTS voice, format) | ✅ Built | `apps/web/src/app/settings` |
| Onboarding wizard (5 steps) | ✅ Built | `apps/web/src/app/onboarding` |
| Roadmap calendar page | ✅ Built | `apps/web/src/app/roadmap` |
| Scripts browser (view/export/copy) | ✅ Built | `apps/web/src/app/scripts` |
| Publish page (manual YouTube re-publish) | ✅ Built | `apps/web/src/app/publish` |
| Analytics page (real Supabase counts) | ✅ Built | `apps/web/src/app/analytics` |
| Voice cloning UI + Chatterbox pipeline | ✅ Built | `apps/web/src/app/voice-clone` |
| Social media hub (YouTube wired; others "coming soon") | 🟡 Partial | `apps/web/src/app/social-media` |
| Electron app scaffold | ⬜ Stub only | `apps/desktop` |
| Stripe billing | ⬜ Not built | — |

---

## Architecture Overview (All Phases)

The core idea:

```
PHASE 1 & 2 — Web stack, everything local or cloud
─────────────────────────────────────────────────────────────────
Browser  ──►  Next.js (web)  ──►  Supabase (jobs DB)
                                       │
                                  BullMQ / Redis
                                       │
                                    Worker ──► Ollama / TTS / FFmpeg / Pexels


PHASE 3 — Web is marketing only, Electron is the product
─────────────────────────────────────────────────────────────────
Browser  ──►  reelforge.io (landing + sign-up only)
                     │
                 Supabase  ◄─────────────────────────────────┐
                     │                                        │
           Supabase Realtime                          Electron App (user's laptop)
                     │                                  ├─ Worker
                     └──────► job inserted ──────────►  ├─ Ollama + Gemma
                                                         ├─ TTS service
                                                         ├─ Whisper service
                                                         └─ FFmpeg
                                                              │
                                                    Uploads finished video
                                                    to Supabase Storage / R2
```

The migration is clean because:
- Worker code (`apps/worker`) moves wholesale into Electron — no rewrite
- Only the **job bus** changes: Redis/BullMQ → Supabase Realtime
- Web dashboard optionally stays (accessible from browser for Starter tier)
- Electron embeds the same dashboard in a WebView for BYOC users

---

## Phase 1 — Web Testing & Pipeline Validation

**Goal:** Prove the full pipeline works end-to-end. Every stage from topic → published video.
**Who uses this:** You (internally), early testers with full local stack running.
**Timeline estimate:** 1–2 weeks.

### 1.1 Auth Pages — ✅ mostly done

- [x] Sign-up page (`/auth/signup`) — email + password via Supabase Auth
- [x] Sign-in page (`/auth/signin`) — email + password
- [ ] Google OAuth button — not confirmed wired (only YouTube's own OAuth, `/api/auth/youtube`, is connected — that's for publishing, not app sign-in)
- [x] Middleware to protect `/dashboard`, `/roadmap`, `/settings`, `/scripts`, `/analytics`, `/voice-clone`, `/videos`, `/publish`, `/social-media`, `/onboarding` — `apps/web/src/middleware.ts` (the last two were missing from the protected list until this session; fixed)
- [x] Sign-out button in sidebar — `apps/web/src/components/dashboard/Sidebar.tsx`

### 1.2 User Settings Page — API Keys — ✅ done, with one known dead field

- [x] Settings page (`/settings`) — Pexels key, ElevenLabs key (field exists; **ElevenLabs itself is not actually wired into the TTS stage** — Kokoro/edge-tts/Chatterbox are the only real providers), TTS voice dropdown (Kokoro voice ids, not the old edge-tts-style ids), default video format radio (shorts/youtube/both)
- [x] Stored in `user_settings` (one row per user), RLS owner-only
- [x] Worker reads Pexels key from `user_settings` (`apps/worker/src/lib/pexels.ts`)
- **Known gap**: `user_settings.video_format` is saved but **never read by the worker** — every job renders + attempts to upload both `shorts.mp4` and `youtube.mp4` regardless of this setting. Not yet wired up.

### 1.3 Onboarding Wizard (5 Steps) — ✅ done

- [x] Step 1 — Channel name + niche (topic)
- [x] Step 2 — Target audience + tone (casual / educational / motivational / professional)
- [x] Step 3 — Posting schedule (daily / 3x week / weekly)
- [x] Step 4 — Connect YouTube (OAuth — button to `/api/auth/youtube`)
- [x] Step 5 — Pexels API key + confirm setup

Saved to `profiles` + `user_settings`. On completion, fires `/api/roadmap` (fire-and-forget) → redirects to dashboard.

### 1.4 Roadmap Calendar Page

`/roadmap` has its own duration picker (minutes-based, separate flow from the dashboard's seconds-based one — see 1.5) and posts to `/api/roadmap/generate`. Grid/status-badge/modal details not re-verified this pass — check directly before assuming feature-complete.

### 1.5 Pipeline End-to-End Test — ✅ verified this session, two real bugs found and fixed

- [x] Stage 1 (Script): Ollama returns valid JSON matching `ScriptOutputSchema`
- [x] Stage 2 (TTS): `narration.mp3` produced (Kokoro primary; Chatterbox for voice clones, falls back to Kokoro on any failure; edge-tts as final fallback)
- [x] Stage 3 (B-roll): N clips downloaded, each matches scene duration
- [x] Stage 4 (Captions): SRT file produced with valid timestamps
- [x] Stage 5 (Assemble): `shorts.mp4` (1080×1920) and `youtube.mp4` (1920×1080) produced — **now with exact-duration enforcement + transitions**, see "Exact Duration & Transitions" below
- [x] Stage 6 (Upload): YouTube URL returned OR graceful failure logged (verified: "no YouTube account connected" skips cleanly without failing the job)
- [x] Dashboard pipeline steps advance in real-time as each stage completes (2s polling via `/api/jobs/[id]`)

**Real bugs found + fixed while validating this end-to-end** (see git history for exact commits):
- The worker's BullMQ job handler never read `duration_minutes`/`duration_seconds` into `PipelineContext` — every real job silently generated as a 1-minute script regardless of what the UI showed. Fixed.
- `/api/jobs/create` was enqueuing to BullMQ *and* the worker's Supabase Realtime listener was also enqueuing the same row — every video ran the entire pipeline twice. Fixed (insert-only now; Realtime is the sole dispatch path).
- The real pipeline never wrote `script_json` to `video_jobs` (only the standalone `test-pipeline.ts` CLI did) — silently broke the Scripts page and Publish page's SEO metadata. Fixed.
- Chatterbox service crashed on Windows (`~/.cache/huggingface` can't be created) and separately called `ChatterboxTTS.generate(..., exps=0.5)` — a kwarg that doesn't exist on the installed library (real param is `exaggeration`). Both fixed; TTS stage also hardened so any future Chatterbox failure falls back to Kokoro instead of failing the whole job.

### 1.6 Dashboard Improvements

- [ ] Show topic name in job status panel — currently shows only `Job {id.slice(0,8)}…`, not the topic
- [x] Error message display when job fails — red error box shows the underlying failure reason (was previously just axios's generic "status code 500"; now enriched with stage name + response detail)
- [ ] Retry button on failed jobs — not present (only a "Generate another video" reset)
- [ ] Activity feed links to YouTube URL when published — not re-verified this pass
- [ ] Stats cards wired to real Supabase counts — still placeholder `—` for Generated/Published/Est. Views; only "Queue" reflects live state

### 1.7 Exact Duration & Transitions (new — added this session)

- [x] Duration selector: 15s / 30s / 60s / custom (5–180s), replacing the old minutes-only picker on the dashboard's ad-hoc generator (`/roadmap`'s separate long-form picker is untouched)
- [x] `video_jobs.duration_seconds` (nullable — NULL falls back to `duration_minutes*60`), `transition_type`, `transition_duration_ms` columns
- [x] `computeClipTrims()` (`apps/worker/src/lib/ffmpeg.ts`) — proportionally trims/pads B-roll so concatenation lands exactly on the target duration, accounting for transition overlap
- [x] `finalPass` hard-caps output with `-t <target>` + `apad=whole_dur=<target>` (replacing `-shortest`, which only ever trimmed, never guaranteed a floor)
- [x] Transitions: cut (default, unchanged fast concat-demuxer path) / crossfade / slide via `xfade` filter_complex (`buildXfadeFilterGraph()`), duration configurable, 300ms default
- [x] YouTube metadata hardened: `containsSyntheticMedia`, `embeddable`, `publicStatsViewable`, `license`, `defaultLanguage`/`defaultAudioLanguage`, topic-based `categoryId` inference
- [x] Tests: 54 vitest unit tests (schema/duration-spec/trim-math/xfade-graph) + 2 real-ffmpeg integration tests (`pnpm test:integration`) asserting actual output duration via `ffprobe`
- [x] Verified end-to-end twice against live local services: 30s crossfade and 15s slide, both through the real UI-equivalent API → Realtime → BullMQ → worker path, `ffprobe`-confirmed exact duration match

---

## Phase 2 — Web Production

**Goal:** Ship a publicly accessible web product. Starter tier users use cloud AI. BYOC users run the local stack and access it via the same web UI.
**Who uses this:** Real paying customers on Starter tier. Early BYOC users running local stack manually.
**Timeline estimate:** 3–4 weeks after Phase 1.

### 2.1 Subscription Tiers (Stripe)

Three tiers matching the PRD:

| Tier | Monthly | What's included |
|---|---|---|
| Starter | $0–$9 | Cloud AI, 1 channel, 5 videos/month |
| Pro | $29 | BYOC, 5 channels, unlimited videos |
| BYOC Studio | $79 | BYOC, unlimited channels, agency features |

- [ ] Stripe Checkout integration (`stripe` npm package in web app)
- [ ] Webhook handler (`/api/stripe/webhook`) to update `profiles.plan` in Supabase
- [ ] Feature gates: check `profiles.plan` before allowing job creation
- [ ] Pricing page CTA buttons wired to Stripe Checkout URLs
- [ ] Billing portal link in Settings page

### 2.2 Cloud AI for Starter Tier

Starter users don't have Ollama. Provide cloud AI fallback.

- [ ] Add `OPENAI_API_KEY` or `GOOGLE_AI_API_KEY` to worker env
- [ ] In `apps/worker/src/jobs/script.ts`: check `profiles.plan === 'starter'` → use cloud API instead of `ollama`
- [ ] Rate-limit Starter tier to 5 jobs/month (check count in `video_jobs` table)
- [ ] TTS fallback for Starter: use ElevenLabs cloud or edge-tts cloud endpoint

### 2.3 Cloud Job Queue (Upstash Redis)

For Phase 2, the web app is deployed on Vercel but users' workers run locally. The job queue needs to be internet-accessible.

Option: Use **Upstash Redis** (serverless Redis, free tier available):

- [ ] Create Upstash Redis instance
- [ ] Update `REDIS_URL` in both web and worker `.env` to point to Upstash
- [ ] Worker can run on user's machine and connect to cloud Redis — no port exposure needed
- [ ] Web API enqueues to cloud Redis, local worker picks up jobs

```
Web (Vercel) ──enqueue──► Upstash Redis (cloud) ◄──poll── Worker (user's laptop)
                                │
                         Supabase (job status updates)
```

This bridges the gap between cloud web app and local worker without the Electron migration. BYOC users run `pnpm start` in `apps/worker` and that's it.

### 2.4 Analytics Page (`/analytics`)

- [ ] Videos generated (total + this week)
- [ ] Published videos with view counts (pulled from `published_videos` table)
- [ ] Top performing hooks (by view count)
- [ ] Channel performance breakdown (if multi-channel)
- [ ] Simple charts using `recharts` or CSS bar charts

### 2.5 Scripts Management Page (`/scripts`)

- [ ] Table of all generated scripts with topic, date, status
- [ ] Click to expand full script (hook, narration, scenes, CTA)
- [ ] Edit script before generating video (update `script_json` in Supabase)
- [ ] "Generate Video from Script" button

### 2.6 Multi-Channel Support

- [ ] Channels table in Supabase (`channels`: id, user_id, name, youtube_channel_id, niche, tone)
- [ ] Channel switcher in dashboard sidebar
- [ ] Each roadmap and job scoped to a channel
- [ ] Pro tier: up to 5 channels; BYOC Studio: unlimited

### 2.7 "Connect Your Desktop" Detection

Add a banner in the web dashboard that guides BYOC users to start their local worker.

The worker exposes a health endpoint at `localhost:7749`:

```ts
// apps/worker/src/index.ts — add health server
import http from 'http'
http.createServer((_, res) => {
  res.writeHead(200)
  res.end(JSON.stringify({ status: 'ok', version: '1.0.0' }))
}).listen(7749)
```

In the dashboard, detect if the worker is running:

```ts
// apps/web/src/app/dashboard/page.tsx
const [workerConnected, setWorkerConnected] = useState(false)
useEffect(() => {
  fetch('http://localhost:7749/health')
    .then(r => r.ok && setWorkerConnected(true))
    .catch(() => setWorkerConnected(false))
}, [])
```

Show a banner if `workerConnected === false` and user is on Pro/BYOC tier:

```
┌──────────────────────────────────────────────────────────────────┐
│  Local worker not detected. Start it to enable video generation. │
│  Run:  cd apps/worker && pnpm start       [Dismiss]              │
└──────────────────────────────────────────────────────────────────┘
```

In Phase 3 this banner changes to "Download ReelForge Desktop".

---

## Phase 3 — Electron Migration

**Goal:** Package the full local stack into a downloadable desktop app. Web becomes marketing/landing only. BYOC users interact with the product entirely through the Electron app.
**Who uses this:** All Pro and BYOC Studio users.
**Timeline estimate:** 4–6 weeks after Phase 2 is stable.

### 3.1 What Moves Into Electron

```
apps/desktop/
  src/
    main/
      main.ts          ← Electron main process
      ipc.ts           ← IPC handlers (renderer ↔ main)
      services.ts      ← Starts/stops worker, TTS, Whisper
      ollama.ts        ← Ollama install + model management
      tray.ts          ← System tray icon + menu
      updater.ts       ← electron-updater auto-update
    renderer/
      index.html       ← Loads the web dashboard via WebView
                         (points to reelforge.io OR embedded Next.js build)
```

**Services bundled in Electron** (exact same code, just spawned by Electron):
- `apps/worker` — spawned as child process
- `apps/tts-service` — spawned as Python child process
- `apps/whisper-service` — spawned as Python child process
- `ffmpeg` — bundled binary or detected at PATH
- `redis-server` — bundled binary (Windows: `redis-server.exe`, Mac: Homebrew)

### 3.2 Job Bus Migration: BullMQ → Supabase Realtime

This is the **only significant code change** in the migration. Everything else is packaging.

**Current (BullMQ):**
```ts
// Web API enqueues to Redis
await videoQueue.add('generate-video', jobData)

// Worker polls Redis
const worker = new Worker('video-pipeline', handler, { connection: redis })
```

**After migration (Supabase Realtime):**
```ts
// Web API — no change needed (already inserts to Supabase video_jobs)
// The INSERT itself is the signal

// Electron worker — subscribe to new jobs
supabase
  .channel('pending-jobs')
  .on('postgres_changes', {
    event: 'INSERT',
    schema: 'public',
    table: 'video_jobs',
    filter: `user_id=eq.${userId}`,
  }, async (payload) => {
    await processJob(payload.new)
  })
  .subscribe()
```

Redis is still used **inside** the Electron app as a local task queue (BullMQ for concurrency control and retries). But it is no longer the communication bridge between web and worker — Supabase handles that.

```
Before:  Web ──Redis/BullMQ──► Worker  (Redis must be accessible from web)
After:   Web ──Supabase──────► Electron (Supabase is cloud, accessible anywhere)
                                    │
                               Local Redis (internal to Electron only)
                               BullMQ (concurrency, retries, within Electron)
```

### 3.3 Ollama Auto-Installer

On first launch, the Electron app installs Ollama and pulls the Gemma model.

```ts
// apps/desktop/src/main/ollama.ts
import { exec } from 'child_process'
import fetch from 'node-fetch'

export async function ensureOllama() {
  const running = await fetch('http://localhost:11434').then(() => true).catch(() => false)
  if (running) return

  // Install Ollama
  if (process.platform === 'win32') {
    // Download and run OllamaSetup.exe silently
    await downloadAndRun('https://ollama.com/download/OllamaSetup.exe', '/S')
  } else if (process.platform === 'darwin') {
    exec('brew install ollama')
  }

  // Pull Gemma model (show progress in Electron window)
  await exec('ollama pull gemma2:2b')
}
```

Show a first-run setup screen in the Electron app:
```
┌─────────────────────────────────────────┐
│  Setting up ReelForge Desktop           │
│                                         │
│  ✓  Connecting to your account          │
│  ▶  Installing Ollama...       [====  ] │
│  ○  Downloading Gemma 2B model          │
│  ○  Starting services                   │
│                                         │
│  This only happens once (~2GB download) │
└─────────────────────────────────────────┘
```

### 3.4 System Tray App

```ts
// apps/desktop/src/main/tray.ts
const tray = new Tray('icon.png')
tray.setContextMenu(Menu.buildFromTemplate([
  { label: 'Open Dashboard', click: () => mainWindow.show() },
  { label: 'Worker: Running ●', enabled: false },
  { type: 'separator' },
  { label: 'Pause Generation', click: pauseWorker },
  { label: 'Quit', click: () => app.quit() },
]))
```

### 3.5 Auth in Electron

OAuth in Electron requires a custom URL scheme (can't redirect to `localhost`).

```ts
// Register custom protocol: reelforge://auth/callback
app.setAsDefaultProtocolClient('reelforge')

// In main process — handle OAuth callback
app.on('open-url', (event, url) => {
  const tokens = parseTokensFromUrl(url)
  mainWindow.webContents.send('auth-tokens', tokens)
})
```

User opens browser for auth, gets redirected to `reelforge://auth/callback?token=...`, Electron catches it, stores tokens in `electron-store`.

### 3.6 Web App After Migration

Once Electron is shipped, strip the dashboard out of the web app. The web becomes:

```
reelforge.io/           ← Landing page (marketing, keep as-is)
reelforge.io/pricing    ← Pricing page (keep as-is)
reelforge.io/download   ← Download page (Windows / Mac / Linux buttons)
reelforge.io/auth/*     ← Auth pages (still needed — Electron opens these in browser)
reelforge.io/changelog  ← What's new
```

Remove from web (routes that move to Electron):
- `/dashboard` → embedded in Electron WebView
- `/roadmap` → embedded in Electron WebView
- `/settings` → embedded in Electron WebView
- `/analytics` → embedded in Electron WebView

Or alternatively — keep the web dashboard for Starter tier users who don't download the app, and just add the Electron detection banner. This is simpler and keeps one codebase.

### 3.7 Build & Distribution

```json
// apps/desktop/package.json
{
  "scripts": {
    "build:win":   "electron-builder --win",
    "build:mac":   "electron-builder --mac",
    "build:linux": "electron-builder --linux"
  }
}
```

```yaml
# electron-builder.yml
appId: io.reelforge.desktop
productName: ReelForge
directories:
  output: dist
files:
  - src/**/*
  - node_modules/**/*
extraResources:
  - from: ../../apps/worker/
    to: worker
  - from: ../../apps/tts-service/
    to: tts-service
  - from: ../../apps/whisper-service/
    to: whisper-service
win:
  target: nsis
  icon: assets/icon.ico
mac:
  target: dmg
  icon: assets/icon.icns
linux:
  target: AppImage
```

Auto-update via GitHub Releases:
```ts
import { autoUpdater } from 'electron-updater'
autoUpdater.checkForUpdatesAndNotify()
```

---

## Migration Checklist (Phase 2 → Phase 3)

Tasks in order when starting the Electron migration:

- [ ] Set up `apps/desktop/src/main/main.ts` — Electron entry point
- [ ] Add `apps/desktop/src/main/services.ts` — spawn worker + Python services as child processes
- [ ] Add `apps/desktop/src/main/ollama.ts` — install + health check Ollama
- [ ] Add Supabase Realtime job listener in worker (`apps/worker/src/realtime.ts`)
- [ ] Add `apps/desktop/src/main/tray.ts` — system tray
- [ ] Add `apps/desktop/src/main/updater.ts` — auto-update
- [ ] Configure `electron-builder.yml` to bundle worker + services
- [ ] Add custom URL scheme for OAuth (`reelforge://`)
- [ ] Test full pipeline through Electron: job created on web → Electron picks up → video produced
- [ ] Build installers for Windows + Mac
- [ ] Update web landing page — add Download button
- [ ] Update web dashboard — replace "worker not detected" banner with "Download Desktop" CTA
- [ ] Deploy web to Vercel (landing + auth only OR keep dashboard for Starter tier)

---

## User API Keys — Full Flow

This applies across all phases. Users enter keys once in the web dashboard, they are used in the pipeline automatically.

```
User enters Pexels key in /settings
  └─► stored in Supabase user_settings.pexels_key (encrypted at rest)

Worker starts a job
  ├─ reads user_settings.pexels_key from Supabase
  └─ passes to fetchBroll(id, queries, dir, apiKey)

Electron app (Phase 3)
  ├─ same flow — worker reads from Supabase
  └─ optionally caches key in electron-store for offline resilience
```

Keys managed this way:

| Key | Required for | Tier |
|---|---|---|
| Pexels API key | B-roll fetching | Pro + BYOC (Starter uses our quota) |
| ElevenLabs API key | Premium TTS | Optional (all tiers) |
| YouTube OAuth | Auto-publishing | Optional (all tiers) |
| Ollama | Script generation | Pro + BYOC (Starter uses cloud AI) |

---

## Summary: What Changes Per Phase

| | Phase 1 | Phase 2 | Phase 3 |
|---|---|---|---|
| **Web app** | Full dashboard + landing | Full dashboard + landing | Landing + auth only (or keep for Starter) |
| **Dashboard access** | Web browser (local) | Web browser (cloud) | Electron WebView (BYOC) + Web (Starter) |
| **Job queue** | Redis local | Upstash Redis (cloud) | Supabase Realtime |
| **Worker location** | User's machine (manual) | User's machine (manual, connects to Upstash) | Electron app (auto-started) |
| **Ollama** | Manual install | Manual install | Auto-installed by Electron |
| **TTS / Whisper** | Manual Python services | Manual Python services | Bundled in Electron |
| **Auth** | Supabase (no UI yet) | Supabase (email + Google OAuth) | Supabase via Electron browser window |
| **Billing** | None | Stripe | Stripe (same) |
| **User keys** | ENV file (manual) | Settings page → Supabase | Settings page → Supabase (same) |
| **Target users** | Internal testing | Early adopters (both tiers) | Everyone — Starter web, BYOC Electron |
