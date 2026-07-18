# ReelForge — BYOC AI Content Studio Architecture

## Vision
ReelForge is a local-first AI media operating system for fully automated short-form content creation.
Generates YouTube Shorts, Instagram Reels, and TikToks using a hybrid architecture:

- Local compute for all heavy AI + rendering workloads
- Cloud control plane for auth, job metadata, analytics, and sync
- BullMQ agentic pipeline for autonomous content planning and publishing

---

# Build Status

| Component            | Status     | Notes                                      |
|----------------------|------------|--------------------------------------------|
| Next.js web app      | ✅ Built   | Port 3033, dashboard + landing page + auth + settings + onboarding + roadmap + scripts + publish + analytics + voice-clone |
| BullMQ worker        | ✅ Built   | 8-stage pipeline, daily cron, exact-duration + transitions |
| Kokoro TTS           | ✅ Built   | Primary local TTS, port 8003, 4 voices     |
| edge-tts             | ✅ Built   | Fallback only (online), port 8000          |
| Chatterbox TTS       | ✅ Built   | Voice cloning, port 8002, falls back to Kokoro on failure |
| Whisper service      | ✅ Built   | base model, port 8001                      |
| Supabase DB          | ✅ Built   | 12 migrations applied                      |
| YouTube upload       | ✅ Built   | googleapis v3, auto token refresh, hardened metadata (`containsSyntheticMedia`, category inference, language tags) |
| Pexels B-roll        | ✅ Built   | per-scene clip download + trim             |
| Exact-duration control | ✅ Built | 15s/30s/60s/10m/custom, `ffprobe`-verified, long-form (>180s) written act-by-act |
| Transitions           | ✅ Built  | cut/crossfade/slide via `xfade`            |
| Styled captions       | ✅ Built  | Per-format sizing/position, 3 selectable presets |
| Background music      | ✅ Built  | Optional per-job toggle, mood-matched, narration-dominant mix |
| Electron desktop     | 🔲 Planned | Phase 3                                    |
| Thumbnail generation | 🔲 Planned | —                                          |
| TikTok/Reels upload  | 🔲 Planned | Social Media page has YouTube wired only   |

---

# Core Architectural Principles

## BYOC (Bring Your Own Compute)
All expensive AI inference and FFmpeg rendering happens on the user's machine.

### Local Workloads (running)
- Gemma4:e2b via Ollama — script generation
- Kokoro-82M — primary voice synthesis (edge-tts is online fallback only)
- Chatterbox — voice cloning (falls back to Kokoro on failure)
- openai-whisper — transcription + SRT captions
- FFmpeg — video assembly, subtitle burning, exact-duration enforcement, transitions
- Pexels API — B-roll retrieval

### Cloud Workloads
- Authentication (Supabase Auth)
- Job metadata + status (Supabase Postgres)
- Subscription management (planned)
- Analytics aggregation (planned)

---

# System Architecture (current)

```text
                ┌──────────────────────────┐
                │   Next.js Web App :3033  │
                │   Dashboard + Landing    │
                └────────────┬─────────────┘
                             │ POST /api/jobs/create
                             │
          ┌──────────────────┴──────────────────┐
          │                                     │
┌─────────▼─────────┐               ┌──────────▼──────────┐
│   BullMQ Worker   │               │   Supabase Cloud    │
│   (Node/tsx)      │◄──────────────│  Auth + Postgres    │
│   video-pipeline  │               │  Realtime           │
└─────────┬─────────┘               └─────────────────────┘
          │
          │ spawns
          ▼
┌──────────────────────────────────────────────────────────┐
│              8-Stage Pipeline (7 statuses)                │
├──────────────────────────────────────────────────────────┤
│ scripting → tts → fetching_broll → fetching_music →     │
│ captions → assembling → uploading → completed             │
│           (persist-then-publish share "uploading")        │
└──────────────────────────────────────────────────────────┘
          │
          ▼
┌──────────────────────────────────────────────────────────┐
│               Local Services                             │
├──────────────────────────────────────────────────────────┤
│ Ollama:11434 │ Kokoro:8003 │ edge-tts:8000 │ Chatterbox:8002 │
│ Whisper:8001 │ FFmpeg                                       │
└──────────────────────────────────────────────────────────┘
```

---

# Monorepo Structure (actual)

```text
OneMil/
├── apps/
│   ├── web/                  # Next.js 15 dashboard (port 3033)
│   ├── worker/               # BullMQ pipeline worker (tsx)
│   ├── kokoro-service/       # FastAPI Kokoro-82M — primary TTS (port 8003, py3.12 venv)
│   ├── tts-service/          # FastAPI edge-tts — fallback TTS (port 8000)
│   ├── chatterbox-service/   # FastAPI voice cloning (port 8002)
│   └── whisper-service/      # FastAPI openai-whisper (port 8001)
│
├── packages/
│   ├── db/                   # Supabase client + migrations
│   └── shared/               # Zod schemas, TypeScript types
│
├── supabase/
│   └── migrations/           # 12 SQL migrations (applied)
│
└── scripts/
    └── start-dev.ps1         # Starts all 7 services
```

---

# Pipeline Stages (worker/src/index.ts)

## Stage 1 — scripting
`generateScript()` — Gemma4:e2b via Ollama generates structured JSON:
hook, narration, scenes[]{query, duration, text}, cta, seo_title, seo_description, seo_tags. Takes `ctx.durationSeconds` (resolved from `duration_seconds ?? duration_minutes*60`) to size word count/scene count via a seconds-bucketed `getDurationSpec()`.

## Stage 2 — tts
Chatterbox (voice clone, if one exists for `ctx.language` and the service is healthy) → falls back to Kokoro (primary, port 8003) on any failure → falls back to edge-tts (port 8000, online) on any Kokoro failure. Saves `narration.mp3`.

## Stage 3 — fetching_broll
`fetchBroll()` — searches Pexels Videos API per scene query (with fallback-query cascade), downloads one MP4 clip per scene, deduped across scenes.

## Stage 4 — fetching_music (optional)
`selectMusicTrack()` — only runs when `musicEnabled` is set on the job. Picks the dominant mood across `scenes[].visual.mood` (majority vote, falls back to `calm`), then randomly picks a track from that mood's folder in the local pack (`apps/worker/assets/music/<mood>/`), falling back to a `general/` folder if empty. Never fails the job — skips music entirely if no track is found.

## Stage 5 — captions
`generateCaptions()` — POSTs audio to Whisper service (port 8001), returns SRT string.

## Stage 6 — assembling
`assembleVideo()` — FFmpeg pipeline:
1. `computeClipTrims()` probes real clip durations via `ffprobe` (with retry on transient spawn failures) and computes a per-clip trim plan (proportional to scene-duration hints, padding the last clip via `tpad` if B-roll runs short) so the final output lands exactly on `targetDurationSeconds`.
2. Each clip trimmed/scaled to 1080x1920 (Shorts) + 1920x1080 (YouTube), forced 30fps.
3. Clips concatenated: `cut` (default) uses the fast concat-demuxer stream-copy path unchanged; `crossfade`/`slide` use an `xfade` filter_complex chain instead (`buildXfadeFilterGraph()`).
4. SRT→ASS conversion runs once per output format, each with its own `PlayResX`/`PlayResY` and resolution-relative `Style:` line so captions are correctly small/bottom-anchored regardless of orientation, using one of three style presets (Clean White / Bold Yellow / Bold Box).
5. Final pass: merge narration (+ optional background music, mixed via `amix` at a fixed low volume so narration stays dominant) + burn ASS subtitles + hard-cap duration with `-t <target>` + `apad=whole_dur=<target>` (replacing the old `-shortest`, which never guaranteed a floor).

## Stage 7 — uploading (persist, then publish)
Two stage objects share this one status: `PersistenceStage` copies the assembled videos from the job's scratch temp dir to permanent local storage (`VIDEO_OUTPUT_DIR`, served at `/api/videos/<jobId>/<file>`) before the temp dir gets cleaned up, then `UploadStage`'s `uploadToYouTube()` runs — googleapis v3 `videos.insert` (single-shot, not resumable), Shorts get `#Shorts` suffix. Metadata hardened: `containsSyntheticMedia`, `embeddable`, `publicStatsViewable`, `license`, `defaultLanguage`/`defaultAudioLanguage`, topic-inferred `categoryId`. Gracefully skips (doesn't fail the job) when no YouTube account is connected.

## completed (terminal status)
Set once the whole 8-stage pipeline finishes without error. `video_jobs` ends with `shorts_url` + `youtube_url` populated, and a row inserted into `published_videos`.

---

# Data Flow

```text
User Topic + Duration (15s/30s/60s/10m/custom) + Transition + Caption Style + Music toggle (via dashboard or API)
   ↓
POST /api/jobs/create → video_jobs insert (Realtime is the sole BullMQ dispatch path — no double-enqueue)
   ↓
Gemma4:e2b → Script JSON (hook, scenes, narration, SEO), sized to duration
   (>180s scripts are generated act-by-act, not in one call)
   ↓
Chatterbox (clone) → Kokoro (primary) → edge-tts (fallback) → narration.mp3
   ↓
Pexels API → per-scene MP4 clips
   ↓
[optional] local mood-tagged pack → background music track
   ↓
Whisper → captions.srt → per-format captions.ass (resolution-relative sizing, 3 style presets)
   ↓
FFmpeg (exact-duration + transitions + narration/music mix) → shorts_{id}.mp4 (1080x1920) + youtube_{id}.mp4 (1920x1080)
   ↓
YouTube API → shorts URL + youtube URL (or graceful skip)
   ↓
Supabase → job status = completed
```

---

# Tech Stack (actual)

## Frontend
- Next.js 15, React 18, TypeScript
- Tailwind CSS
- Supabase JS client

## Worker
- Node.js + tsx (TypeScript runner)
- BullMQ + ioredis (queue: `video-pipeline`)
- axios (service calls)
- vitest (unit + real-ffmpeg integration tests)

## AI / Media
- Gemma4:e2b via Ollama (script gen)
- Kokoro-82M (primary TTS), edge-tts (fallback TTS), Chatterbox (voice cloning)
- openai-whisper base (captions)
- FFmpeg 8.x (assembly, exact-duration enforcement, xfade transitions)
- Pexels Videos API (B-roll)

## Infrastructure
- Supabase (auth + postgres)
- Redis via Scoop v8.6.3 (localhost:6379)
- googleapis v3 (YouTube upload)

---

# Future Roadmap

- Electron desktop runtime (Phase 3)
- AI thumbnail generation
- TikTok + Instagram Reels publishing (Social Media page has YouTube wired; others are UI stubs)
- `user_settings.video_format` (shorts/youtube/both) is saved but not yet read by the worker — every job renders + attempts both regardless
- Multi-language dubbing
- Trend scraping agents
- Auto A/B testing
- Team collaboration
