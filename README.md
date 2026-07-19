# ReelForge

**On-device AI pipeline for YouTube Shorts, Reels & TikTok — script, voice, B-roll, captions, and music all generated locally, with just auth/sync in the cloud.**

Give it a topic and a target length, and ReelForge writes the script, narrates it, sources B-roll, burns styled captions, mixes in background music, and renders an exact-duration, ready-to-upload vertical (9:16) and horizontal (16:9) video — no cloud GPU, no per-video API bill for the AI itself.

---

## Key features

- **Local-first AI pipeline** — script generation (Ollama), narration (Kokoro-82M / voice cloning via Chatterbox), and captioning (Whisper) all run on your own machine. Only auth, job metadata, and B-roll search touch the network.
- **Exact-duration output** — pick 15s / 30s / 60s / 10m / custom, and the render lands on that duration to the millisecond (`ffprobe`-verified), not just "close enough."
- **Long-form support (up to 10 min)** — durations past 180s are written act-by-act by the LLM instead of one giant generation, so long scripts don't quietly fall short on word count.
- **Styled, format-aware captions** — burned captions are sized and positioned correctly for both 9:16 and 16:9 automatically, with three selectable presets (Clean White / Bold Yellow / Bold Box).
- **Optional background music** — mood-matched, randomly varied per render, mixed at a tuned low volume so narration always stays dominant.
- **Transitions** — cut / crossfade / slide between B-roll clips.
- **Voice cloning** — bring your own voice via Chatterbox, per language, with automatic fallback to Kokoro's built-in voices.
- **YouTube publishing** — direct upload via the YouTube Data API, with hardened metadata (AI-content disclosure, category inference, language tags).

---

## Dashboard

![ReelForge dashboard — generate a new video with duration, transition, caption style, music, language, and voice controls](docs/dashboard.png)

---

## Architecture

```mermaid
flowchart TD
    User(["User"]) -->|topic, duration, style| Web["Next.js Dashboard :3033"]
    Web -->|"POST /api/jobs/create"| DB[("Supabase Postgres")]
    DB -->|"Realtime INSERT event"| Worker["BullMQ Worker (Node)"]

    Worker --> S1["1 · Script"]
    S1 --> S2["2 · Voice"]
    S2 --> S3["3 · B-Roll"]
    S3 --> S4["4 · Music"]
    S4 --> S5["5 · Captions"]
    S5 --> S6["6 · Assemble"]
    S6 --> S7["7 · Persist"]
    S7 --> S8["8 · Upload"]

    S1 -. local .-> Ollama["Ollama\ngemma4:e2b"]
    S2 -. local .-> Kokoro["Kokoro-82M\n:8003"]
    S2 -. local .-> Chatterbox["Chatterbox\nvoice clone · :8002"]
    S2 -. "online fallback" .-> EdgeTTS["edge-tts\n:8000"]
    S3 -. "online API" .-> Pexels["Pexels Videos API"]
    S4 -. local .-> MusicPack["Local mood-tagged\nmusic pack"]
    S5 -. local .-> Whisper["Whisper base\n:8001"]
    S6 -. local .-> FFmpeg["FFmpeg 8.x"]
    S8 -. "online API" .-> YouTube["YouTube Data API v3"]

    S8 --> Output[("shorts.mp4  1080x1920\nyoutube.mp4  1920x1080")]

    classDef local fill:#dff0d8,stroke:#3c763d,color:#000
    classDef cloud fill:#d9edf7,stroke:#31708f,color:#000
    classDef online fill:#fcf1d8,stroke:#8a6d3b,color:#000
    class Ollama,Kokoro,Chatterbox,Whisper,FFmpeg,MusicPack local
    class DB cloud
    class EdgeTTS,Pexels,YouTube online
```

🟩 **Local** (your machine, no per-request cost) · 🟦 **Cloud control-plane** (Supabase: auth, job state, Realtime dispatch) · 🟨 **Online API** (network-dependent: B-roll search, YouTube upload, edge-tts fallback)

See [`ARCHITECTURE.md`](./ARCHITECTURE.md) for the full breakdown of every stage, data flow, and the monorepo layout.

---

## Local AI stack

| Component | Model / Tool | Port | Role |
|---|---|---|---|
| Script generation | Gemma via Ollama (`gemma4:e2b`) | 11434 | Structured JSON script (hook, narration, scenes, SEO) |
| Narration (primary) | Kokoro-82M (Apache-2.0) | 8003 | 4 built-in voices, local neural TTS |
| Narration (voice clone) | Chatterbox | 8002 | Clone your own voice, per language |
| Narration (fallback) | edge-tts (online) | 8000 | Used only if Kokoro is unreachable |
| Captions | openai-whisper (base) | 8001 | Speech-to-text → SRT → styled ASS |
| Video assembly | FFmpeg 8.x | — | Trim/scale/concat/transitions, exact-duration render, caption burn, audio mix |
| B-roll | Pexels Videos API | — | Per-scene clip search + download (online) |
| Background music | Local mood-tagged pack | — | No free self-serve API exists for music, so tracks are sourced by hand — see [`DEPENDENCIES.md`](./DEPENDENCIES.md#9-external-apis--accounts) |

---

## Quick start

Full step-by-step setup (every dependency, every `pip install`, every gotcha) lives in **[`DEPENDENCIES.md`](./DEPENDENCIES.md)**. Short version:

```bash
# 1. Clone + install
git clone https://github.com/Rupesh2026/on-device-AI-youtube-autogen.git
cd on-device-AI-youtube-autogen
pnpm install

# 2. Pull the local LLM
ollama pull gemma4:e2b

# 3. Set up env files (see DEPENDENCIES.md §10 — two separate templates)
cp .env.example apps/worker/.env
cp apps/web/.env.local.example apps/web/.env.local
# → fill in your Supabase + Pexels credentials in both

# 4. Apply the database schema
supabase db push --linked --include-all

# 5. Start everything
.\scripts\start-dev.ps1        # Windows — starts all 7 services in order
```

Then open **http://localhost:3033** and generate your first video, or test the pipeline directly from the terminal:

```bash
cd apps/worker
pnpm test:pipeline "5 habits that changed my life"
```

---

## Project structure

```text
.
├── apps/
│   ├── web/                  # Next.js 15 dashboard (port 3033)
│   ├── worker/                # BullMQ pipeline worker (Node/tsx)
│   ├── kokoro-service/        # FastAPI · Kokoro-82M primary TTS (port 8003)
│   ├── tts-service/           # FastAPI · edge-tts fallback TTS (port 8000)
│   ├── chatterbox-service/    # FastAPI · voice cloning (port 8002)
│   └── whisper-service/       # FastAPI · openai-whisper captions (port 8001)
├── packages/
│   ├── db/                    # Supabase client + migration source
│   └── shared/                # Zod schemas / shared TypeScript types
├── supabase/migrations/       # SQL migrations (applied via Supabase CLI)
└── scripts/start-dev.ps1      # Starts all services in the right order
```

---

## Testing

```bash
cd apps/worker
pnpm test               # unit tests (vitest) — fast, no ffmpeg/network required
pnpm test:integration   # real-ffmpeg duration/caption/audio-mix accuracy tests
pnpm test:pipeline "<topic>" [--duration 30s] [--transition crossfade]   # real end-to-end run, CLI only
```

---

## Known limitations

- The dashboard's language picker (ES/FR/DE/IT/PT/HI) currently only affects voice-clone lookup — script generation and captions are English-only regardless of selection. Real localization (translated script generation + Whisper language hints) isn't wired up yet.
- YouTube OAuth's callback route is incomplete — connecting an account via the UI doesn't currently complete end-to-end (see `DEPENDENCIES.md` §9-10 for the manual workaround). Generation and local playback work fully without it; only auto-upload is affected.
- The background-music pack ships with placeholder synthesized tones, not licensed music — see `DEPENDENCIES.md` for how to add real royalty-free tracks.

More detail and the full roadmap: [`ARCHITECTURE.md`](./ARCHITECTURE.md#future-roadmap).

---

## Documentation

- [`DEPENDENCIES.md`](./DEPENDENCIES.md) — complete setup guide, every dependency and gotcha
- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — full pipeline stage breakdown, data flow, tech stack
- [`CLAUDE.md`](./CLAUDE.md) — engineering context and conventions for this codebase
