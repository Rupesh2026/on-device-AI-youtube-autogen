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
| Next.js web app      | ✅ Built   | Port 3033, dashboard + landing page        |
| BullMQ worker        | ✅ Built   | 7-stage pipeline, daily cron               |
| TTS service          | ✅ Built   | edge-tts, port 8000                        |
| Whisper service      | ✅ Built   | base model, port 8001                      |
| Supabase DB          | ✅ Built   | 4 migrations applied                       |
| YouTube upload       | ✅ Built   | googleapis v3, auto token refresh          |
| Pexels B-roll        | ✅ Built   | per-scene clip download + trim             |
| Electron desktop     | 🔲 Planned | Phase 3                                    |
| Thumbnail generation | 🔲 Planned | —                                          |
| Kokoro/Chatterbox    | 🔲 Planned | Replacing edge-tts eventually              |
| TikTok/Reels upload  | 🔲 Planned | —                                          |

---

# Core Architectural Principles

## BYOC (Bring Your Own Compute)
All expensive AI inference and FFmpeg rendering happens on the user's machine.

### Local Workloads (running)
- Gemma4:e2b via Ollama — script generation
- edge-tts — voice synthesis
- openai-whisper — transcription + SRT captions
- FFmpeg — video assembly, subtitle burning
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
│                  7-Stage Pipeline                        │
├──────────────────────────────────────────────────────────┤
│ scripting → tts → fetching_broll → captions →           │
│ assembling → uploading → completed                      │
└──────────────────────────────────────────────────────────┘
          │
          ▼
┌──────────────────────────────────────────────────────────┐
│               Local Services                             │
├──────────────────────────────────────────────────────────┤
│ Ollama:11434  │ TTS:8000  │ Whisper:8001  │ FFmpeg       │
└──────────────────────────────────────────────────────────┘
```

---

# Monorepo Structure (actual)

```text
OneMil/
├── apps/
│   ├── web/                  # Next.js 15 dashboard (port 3033)
│   ├── worker/               # BullMQ pipeline worker (tsx)
│   ├── tts-service/          # FastAPI edge-tts (port 8000)
│   └── whisper-service/      # FastAPI openai-whisper (port 8001)
│
├── packages/
│   ├── db/                   # Supabase client + migrations
│   └── shared/               # Zod schemas, TypeScript types
│
├── supabase/
│   └── migrations/           # 4 SQL migrations (applied)
│
└── scripts/
    └── start-dev.ps1         # Starts all 5 services
```

---

# Pipeline Stages (worker/src/index.ts)

## Stage 1 — scripting
`generateScript()` — Gemma4:e2b via Ollama generates structured JSON:
hook, narration, scenes[]{query, duration, text}, cta, seo_title, seo_description, seo_tags

## Stage 2 — tts
POSTs narration to edge-tts service (port 8000), saves `narration.mp3`

## Stage 3 — fetching_broll
`fetchBroll()` — searches Pexels Videos API per scene query, downloads one MP4 clip per scene

## Stage 4 — captions
`generateCaptions()` — POSTs audio to Whisper service (port 8001), returns SRT string

## Stage 5 — assembling
`assembleVideo()` — FFmpeg pipeline:
1. Each clip trimmed to scene duration, scaled to 1080x1920 (Shorts) + 1920x1080 (YouTube), forced 30fps
2. Clips concatenated per format
3. SRT→ASS conversion with patched Default style
4. Final pass: merge audio + burn ASS subtitles

## Stage 6 — uploading
`uploadToYouTube()` — googleapis v3 resumable upload, Shorts get `#Shorts` suffix

## Stage 7 — completed
Updates `video_jobs` with `shorts_url` + `youtube_url`, inserts into `published_videos`

---

# Data Flow

```text
User Topic (via dashboard or API)
   ↓
POST /api/jobs/create → video_jobs insert + BullMQ enqueue
   ↓
Gemma4:e2b → Script JSON (hook, scenes, narration, SEO)
   ↓
edge-tts → narration.mp3
   ↓
Pexels API → per-scene MP4 clips (trimmed to scene duration)
   ↓
Whisper → captions.srt → captions.ass
   ↓
FFmpeg → shorts_{id}.mp4 (1080x1920) + youtube_{id}.mp4 (1920x1080)
   ↓
YouTube API → shorts URL + youtube URL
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

## AI / Media
- Gemma4:e2b via Ollama (script gen)
- edge-tts 6.1.9 (TTS)
- openai-whisper base (captions)
- FFmpeg 8.x (assembly)
- Pexels Videos API (B-roll)

## Infrastructure
- Supabase (auth + postgres, ref: REDACTED_PROJECT_REF)
- Redis via Scoop v8.6.3 (localhost:6379)
- googleapis v3 (YouTube upload)

---

# Future Roadmap

- Electron desktop runtime (Phase 3)
- Kokoro / Chatterbox TTS (replace edge-tts)
- AI thumbnail generation
- TikTok + Instagram Reels publishing
- Multi-language dubbing
- Trend scraping agents
- Auto A/B testing
- Team collaboration
