# ReelForge — Dependencies & Setup Guide

Complete guide to install every dependency and get the full pipeline running from scratch.

---

## System Requirements

| Tool | Version | Purpose |
|------|---------|---------|
| Node.js | 20+ | Web app + worker runtime |
| pnpm | 9.1.0 | Package manager (monorepo) |
| Python | 3.10–3.13 | TTS and Whisper services |
| FFmpeg | 8.x | Video assembly + subtitle burning |
| Redis | 7+ | BullMQ job queue |
| Ollama | Latest | Local LLM runtime |
| Git | Any | Source control |

---

## 1. Node.js

Download from https://nodejs.org (choose LTS, v20+).

Verify:
```bash
node -v   # v20.x.x
```

---

## 2. pnpm

Install via npm after Node is set up:
```bash
npm install -g pnpm@9.1.0
```

Verify:
```bash
pnpm -v   # 9.1.0
```

---

## 3. Python

Download Python 3.10–3.13 from https://python.org/downloads.

> **Windows:** Check "Add Python to PATH" during installation.
> **Do not use Python 3.14+** — openai-whisper is not compatible yet.

Verify:
```bash
python --version   # 3.10.x – 3.13.x
pip --version
```

---

## 4. FFmpeg

### Windows
Download the essentials build from https://www.gyan.dev/ffmpeg/builds/ (ffmpeg-release-essentials.zip).

Extract to `C:\ffmpeg`, then add `C:\ffmpeg\bin` to your system PATH.

Or install via Scoop:
```powershell
scoop install ffmpeg
```

Verify:
```bash
ffmpeg -version   # ffmpeg version 8.x
```

---

## 5. Redis

### Windows (via Scoop — recommended)
```powershell
# Install Scoop first if you don't have it
Set-ExecutionPolicy RemoteSigned -Scope CurrentUser
irm get.scoop.sh | iex

# Install Redis
scoop install redis
```

### macOS
```bash
brew install redis
```

### Linux
```bash
sudo apt install redis-server
```

Verify:
```bash
redis-server --version   # Redis server v=8.x
```

---

## 6. Ollama + Gemma Model

### Install Ollama
Download from https://ollama.com/download and run the installer.

Verify:
```bash
ollama --version
```

### Pull the Gemma model
```bash
ollama pull gemma4:e2b
```

> This downloads ~2-4GB. Wait for it to complete before running the pipeline.

Verify:
```bash
ollama list   # should show gemma4:e2b
```

---

## 7. Clone & Install Node Packages

```bash
git clone https://github.com/Rupesh2026/on-device-AI-youtube-autogen.git
cd on-device-AI-youtube-autogen
pnpm install
```

This installs all packages across the monorepo in one command:
- `apps/web` — Next.js, Supabase JS client
- `apps/worker` — BullMQ, ioredis, axios, ollama, googleapis, zod
- `packages/shared` — Zod schemas
- `packages/db` — Supabase client

---

## 8. Python Services

### TTS Service (edge-tts)
```bash
cd apps/tts-service
pip install -r requirements.txt
```

Packages installed:
| Package | Version | Purpose |
|---------|---------|---------|
| fastapi | 0.111.0 | HTTP server |
| uvicorn[standard] | 0.29.0 | ASGI runner |
| edge-tts | 6.1.9 | Microsoft neural TTS |
| pydantic | 2.7.0 | Request validation |

### Whisper Service (captions)
```bash
cd apps/whisper-service
pip install -r requirements.txt
```

Packages installed:
| Package | Version | Purpose |
|---------|---------|---------|
| fastapi | 0.111.0 | HTTP server |
| uvicorn[standard] | 0.29.0 | ASGI runner |
| openai-whisper | 20231117 | Speech-to-text + SRT |
| pydantic | 2.7.0 | Request validation |

> **First run only:** Whisper downloads the `base` model (~140MB) automatically on startup.
> It saves to `apps/whisper-service/.cache/`.

### Kokoro Service (primary local TTS) — port 8003

> **This is the primary narration engine** — edge-tts is fallback-only. Skipping this step means every video falls back to online edge-tts (works, but defeats the "runs fully offline" goal) or fails over further to Chatterbox errors if a voice clone is set. Requires **Python 3.12 specifically** — `kokoro` caps at `<3.13`, and this is easy to miss if your system default is newer.

```powershell
cd apps/kokoro-service
py -3.12 -m venv venv          # must be 3.12, not your system default
venv\Scripts\activate           # Windows
# source venv/bin/activate      # macOS / Linux
pip install -r requirements.txt
```

Packages installed:
| Package | Purpose |
|---------|---------|
| kokoro | Kokoro-82M (Apache-2.0) TTS model |
| fastapi, uvicorn[standard] | HTTP server |
| soundfile | WAV read/write |
| torch | Model runtime (CPU-only is fine) |

> **First run:** downloads model weights via Hugging Face Hub to `HF_HOME` — the service pins this to `C:/reelforge/hf-cache` (Windows) / `/var/reelforge/hf-cache` before importing the model, because the default `~/.cache/huggingface` can fail to create on some Windows setups. No manual config needed, just be aware of where the ~300MB of weights land.

Verify:
```bash
curl http://localhost:8003/health
# → {"status":"healthy","model_loaded":true,"model_loading":false,"model_error":null}
```

4 voices available: `af_heart` (US Female, default), `af_bella` (US Female), `am_michael` (US Male), `am_fenrir` (US Male).

### Chatterbox Service (voice cloning) — port 8002

> **Python 3.12+ note:** `pip install -r requirements.txt` will fail with `pkgutil.ImpImporter` because some deps try to build numpy from source. Use the step-by-step install below instead.

```powershell
cd apps/chatterbox-service
python -m venv venv
venv\Scripts\activate          # Windows
# source venv/bin/activate     # macOS / Linux

# Step 1 — upgrade pip + force pre-built numpy (no C++ compiler needed)
pip install --upgrade pip setuptools wheel
pip install "numpy>=1.26.0,<2.1" --only-binary :all:

# Step 2 — install PyTorch (CPU — works everywhere)
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
# GPU (NVIDIA CUDA 12.1):
# pip install torch torchaudio --index-url https://download.pytorch.org/whl/cu121

# Step 3 — install Chatterbox (skip spacy-pkuseg which needs C++ Build Tools)
pip install git+https://github.com/resemble-ai/chatterbox.git --no-deps
pip install s3tokenizer

# Step 4 — pin version-conflicting deps to what Chatterbox 0.1.7 expects
pip install "safetensors==0.5.3" "transformers==5.2.0" "diffusers==0.29.0" pyloudnorm

# Step 5 — remaining service deps
pip install fastapi "uvicorn[standard]" httpx pydantic soundfile \
            transformers librosa einops omegaconf resemble-perth conformer
```

Verify the install:
```powershell
python -c "from chatterbox.tts import ChatterboxTTS; print('OK')"
# → OK
```

Packages installed (core):
| Package | Version | Purpose |
|---------|---------|---------|
| chatterbox-tts | 0.1.7 | Local voice cloning model |
| torch | 2.x | PyTorch runtime |
| torchaudio | 2.x | Audio I/O for PyTorch |
| transformers | 5.2.0 | Hugging Face model hub |
| diffusers | 0.29.0 | Diffusion model support |
| safetensors | 0.5.3 | Model weight loading |
| s3tokenizer | latest | S3 audio tokenizer |
| pyloudnorm | 0.2.0 | Loudness normalization |
| librosa | latest | Audio analysis |
| fastapi | 0.111.0 | HTTP server |
| uvicorn[standard] | 0.29.0 | ASGI runner |
| httpx | 0.27.0 | Async HTTP client (downloads reference audio) |
| pydantic | 2.7.0 | Request validation |
| soundfile | latest | WAV read/write |

Intentionally skipped (not needed for our 7 languages):
| Package | Reason skipped |
|---------|---------------|
| gradio | Demo UI only, not used in API |
| pykakasi | Japanese romanization — we don't support Japanese |
| spacy-pkuseg | Chinese segmentation — requires Microsoft C++ Build Tools |

> **First synthesis:** Chatterbox downloads model weights (~1–2 GB) on the first `/synthesize` request. Subsequent calls are fast.
> **GPU strongly recommended** for real-time synthesis. CPU works but takes 2–3× video length.

---

## 9. External APIs & Accounts

You need accounts and API keys for these services:

### Supabase (database + auth)
1. Create a free project at https://supabase.com
2. Go to **Project Settings → API**
3. Copy: `URL`, `anon key`, `service_role key`

### Pexels (B-roll video clips)
1. Sign up at https://www.pexels.com/api/
2. Copy your API key from the dashboard

### Background music (optional — no account needed)
Unlike B-roll, there's no free self-serve API for music (checked: Pixabay's API only covers images/video; Jamendo and Freesound are non-commercial-free-tier-only; Free Music Archive's API is shut down) — so tracks are sourced by hand into a local pack instead of fetched live.
1. Pack lives at `apps/worker/assets/music/<mood>/` — one folder per `VisualBriefSchema.mood` value (`tense, upbeat, calm, dramatic, inspiring, mysterious, urgent`) plus a `general/` fallback.
2. Drop `.mp3`/`.wav`/`.m4a`/`.ogg` files into the mood folder(s) of your choice — no code change needed, `selectMusicTrack()` (`apps/worker/src/lib/music.ts`) picks up whatever's there at render time.
3. The repo ships with **placeholder synthesized tones** (not real music) in each folder so the feature works out of the box — swap in real royalty-free tracks (e.g. individually downloaded from Pixabay Music, licensed for commercial video use) whenever convenient.
4. Feature is off by default per-job (dashboard toggle) even with tracks present — it's opt-in.

### YouTube (video upload) — optional, and currently incomplete (see §10)
1. Go to https://console.cloud.google.com
2. Create a project → Enable **YouTube Data API v3**
3. Create **OAuth 2.0 credentials**, client type **Web application** (not "Desktop app" — a custom `redirect_uri` like the one below requires the Web application type)
4. Copy: `Client ID`, `Client Secret`
5. Add authorized redirect URI: `http://localhost:3033/api/auth/youtube/callback`
6. Skip this whole section if you just want to test the pipeline locally — videos still generate and are viewable/downloadable without a connected YouTube account; upload is simply skipped gracefully.

---

## 10. Environment Variables

There are two separate env files — the worker (AI pipeline) and the web app each read their own:

```bash
# Worker (AI pipeline) — uses the root-level template
cp .env.example apps/worker/.env

# Web app — uses its own, smaller template (do NOT use the root .env.example here)
cp apps/web/.env.local.example apps/web/.env.local
```

> **Security note:** `.env.example` at the repo root is committed to git and is meant to hold placeholder values only — before you fill in your own credentials, double-check it doesn't already contain real ones (it has in the past; if you find live-looking Supabase/Google/Pexels keys already in there, do not use them — rotate them and replace with your own).

**`apps/worker/.env`** — fill in your own values:

```env
# Supabase — same project as the web app (Project Settings → API)
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Redis
REDIS_URL=redis://localhost:6379

# Ollama
OLLAMA_MODEL=gemma4:e2b
# OLLAMA_HOST=http://localhost:11434          # optional — this is the default

# Pexels (B-roll)
PEXELS_API_KEY=your-pexels-key

# YouTube OAuth (optional — only needed for auto-publish; see §9 and the caveat below)
YOUTUBE_CLIENT_ID=your-client-id
YOUTUBE_CLIENT_SECRET=your-client-secret
YOUTUBE_REDIRECT_URI=http://localhost:3033/api/auth/youtube/callback

# Local AI service URLs — leave as-is unless you've moved a service to another host/port
KOKORO_SERVICE_URL=http://localhost:8003      # primary TTS
TTS_SERVICE_URL=http://localhost:8000         # edge-tts, fallback only
WHISPER_SERVICE_URL=http://localhost:8001
CHATTERBOX_SERVICE_URL=http://localhost:8002  # voice cloning

# Optional overrides — sane defaults apply if unset
# FFMPEG_PATH=C:/ffmpeg/bin/ffmpeg.exe        # defaults to 'ffmpeg' on PATH
# FFPROBE_PATH=C:/ffmpeg/bin/ffprobe.exe      # defaults to deriving from FFMPEG_PATH, else 'ffprobe' on PATH
# TEMP_DIR=C:/temp/reelforge                  # scratch space, cleaned up after each job
VIDEO_OUTPUT_DIR=C:/reelforge/videos          # persisted output — must match apps/web/.env.local's copy below
```

**`apps/web/.env.local`** — fill in your own values:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# YouTube OAuth (optional — only needed for auto-publish)
YOUTUBE_CLIENT_ID=your-client-id
YOUTUBE_CLIENT_SECRET=your-client-secret
YOUTUBE_REDIRECT_URI=http://localhost:3033/api/auth/youtube/callback

VIDEO_OUTPUT_DIR=C:/reelforge/videos          # must match the worker's value — this is how the web app serves finished videos
```

> **Known gap — YouTube OAuth callback is incomplete.** `/api/auth/youtube` (GET) redirects to Google's consent screen using `YOUTUBE_REDIRECT_URI`, and the same route's POST handler exchanges an auth code for tokens — but nothing in the codebase currently handles Google's redirect back to that URI (no route exists at `/api/auth/youtube/callback`, and `/auth/callback` is a *different* route for Supabase's own sign-in flow, unrelated to YouTube). Connecting a YouTube account via the Settings/Onboarding "Connect YouTube" button will not currently complete end-to-end. Auto-publish to YouTube requires a `youtube_accounts` row to exist for your user — until this callback gap is fixed, that means inserting one manually (via the Supabase dashboard or CLI) with tokens obtained through some other means, or fixing the callback route yourself.

---

## 11. Database Migrations

Apply the Supabase schema (run once):

```bash
# Install Supabase CLI
npm install -g supabase

# Login and link your project
supabase login
supabase link --project-ref your-project-ref

# Push all migrations (currently 12)
supabase db push --linked --include-all
```

Migrations applied:
| File | Purpose |
|------|---------|
| 20260514000000 | Create video_jobs table |
| 20260514000001 | User roadmaps + analytics |
| 20260514000002 | YouTube accounts |
| 20260514000003 | Pipeline fields (script_json, captions_srt, etc.) |
| 20260514000004 | User settings |
| 20260515000005 | Profiles onboarding fields |
| 20260515000006 | Add duration_minutes to video_jobs |
| 20260515000007 | Add voice_clones table + language column on video_jobs |
| 20260515000008 | Create voice-references Supabase Storage bucket |
| 20260716000009 | Add duration_seconds / transition_type / transition_duration_ms to video_jobs (exact-duration + transitions feature) |
| 20260717000010 | Add caption_style to video_jobs (caption style presets) |
| 20260718000011 | Add music_enabled to video_jobs (background music toggle) |

---

## 12. Start All Services

### Manual (any OS)

Open 7 separate terminals:

```bash
# Terminal 1 — Redis
redis-server --port 6379

# Terminal 2 — edge-tts (fallback TTS only — Kokoro is primary)
cd apps/tts-service && python src/main.py

# Terminal 3 — Whisper (downloads model on first run)
cd apps/whisper-service && python main.py

# Terminal 4 — Chatterbox voice cloning
cd apps/chatterbox-service && venv/Scripts/activate && python src/main.py
# macOS/Linux: source venv/bin/activate

# Terminal 5 — Kokoro (primary TTS — do not skip this one)
cd apps/kokoro-service && venv/Scripts/activate && python src/main.py
# macOS/Linux: source venv/bin/activate

# Terminal 6 — Worker
cd apps/worker && pnpm start

# Terminal 7 — Web app
cd apps/web && npx next dev -p 3033
```

Or just run `.\scripts\start-dev.ps1` from the project root (Windows) — it starts all 7 in the right order.

---

## 13. Verify Everything Is Running

```bash
redis-cli ping                                  # PONG
curl http://localhost:8000/health               # {"status":"healthy"}
curl http://localhost:8001/health               # {"status":"healthy","model_loaded":true}
curl http://localhost:8002/health               # {"status":"healthy","model_loaded":false}
curl http://localhost:8003/health               # {"status":"healthy","model_loaded":true}
```

> Chatterbox reports `model_loaded: false` until the first synthesis request — that is normal. Kokoro loads its model in a background thread at startup, so `model_loaded` should flip to `true` within a few seconds of the process starting (before that it shows `model_loading: true`).

Then open http://localhost:3033 in your browser.

---

## 14. Test the Pipeline

Run a full end-to-end test from the terminal (no browser needed):

```bash
cd apps/worker
pnpm test:pipeline "5 habits that changed my life"
```

Output files land in `C:/temp/reelforge/<job-id>/` (Windows) or `/tmp/reelforge/<job-id>/` (macOS/Linux).

Test a specific duration + transition:
```bash
pnpm test:pipeline "quick tip" --duration 30s --transition crossfade --transition-ms 400
```
`--duration` accepts `Ns`/`Nm` (e.g. `15s`, `2m`) or a bare number (interpreted as minutes, back-compat).

### Automated tests
```bash
cd apps/worker
pnpm test               # unit tests (vitest) — fast, no ffmpeg/network required
pnpm test:integration   # real-ffmpeg duration-accuracy tests — needs ffmpeg + ffprobe on PATH
```

---

## Quick Reference — All Install Commands

```bash
# 1. System tools
node -v && pnpm -v && python --version && ffmpeg -version && redis-server --version && ollama --version

# 2. Pull AI model
ollama pull gemma4:e2b

# 3. Node packages
pnpm install

# 4. Python packages
pip install -r apps/tts-service/requirements.txt
pip install -r apps/whisper-service/requirements.txt

# Kokoro (primary TTS — needs Python 3.12 specifically, see Section 8)
cd apps/kokoro-service && py -3.12 -m venv venv && venv\Scripts\activate
pip install -r requirements.txt
cd ../..

# Chatterbox (Python 3.12 safe install — see Section 8 for full details)
cd apps/chatterbox-service && python -m venv venv && venv\Scripts\activate
pip install --upgrade pip setuptools wheel
pip install "numpy>=1.26.0,<2.1" --only-binary :all:
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
pip install git+https://github.com/resemble-ai/chatterbox.git --no-deps
pip install s3tokenizer "safetensors==0.5.3" "transformers==5.2.0" "diffusers==0.29.0" pyloudnorm
pip install fastapi "uvicorn[standard]" httpx pydantic soundfile librosa einops omegaconf resemble-perth conformer
cd ../..

# 5. Set up env files (two different templates — see Section 10, incl. a security note)
cp .env.example apps/worker/.env
cp apps/web/.env.local.example apps/web/.env.local
# → fill in your own credentials in both files

# 6. Apply DB migrations
supabase db push --linked --include-all

# 7. Start everything
.\scripts\start-dev.ps1        # Windows
# or manually start 7 terminals (see Section 12)
```
