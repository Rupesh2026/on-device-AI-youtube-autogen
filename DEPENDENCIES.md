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
git clone https://github.com/Rupesh2026/MilVideo.git
cd MilVideo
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

### YouTube (video upload)
1. Go to https://console.cloud.google.com
2. Create a project → Enable **YouTube Data API v3**
3. Create **OAuth 2.0 credentials** (Desktop app type)
4. Copy: `Client ID`, `Client Secret`
5. Add authorized redirect URI: `http://localhost:3033/api/auth/youtube/callback`

---

## 10. Environment Variables

Copy the example file and fill in your credentials:

```bash
# Worker (AI pipeline)
cp .env.example apps/worker/.env

# Web app
cp .env.example apps/web/.env.local
```

Edit each file with your actual values:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key

# Redis
REDIS_URL=redis://localhost:6379

# YouTube OAuth
YOUTUBE_CLIENT_ID=your-client-id
YOUTUBE_CLIENT_SECRET=your-client-secret
YOUTUBE_REDIRECT_URI=http://localhost:3033/api/auth/youtube/callback

# Pexels
PEXELS_API_KEY=your-pexels-key

# Ollama model
OLLAMA_MODEL=gemma4:e2b

# Internal service URLs (leave as-is for local dev)
TTS_SERVICE_URL=http://localhost:8000
WHISPER_SERVICE_URL=http://localhost:8001
CHATTERBOX_SERVICE_URL=http://localhost:8002
```

---

## 11. Database Migrations

Apply the Supabase schema (run once):

```bash
# Install Supabase CLI
npm install -g supabase

# Login and link your project
supabase login
supabase link --project-ref your-project-ref

# Push all migrations (currently 8)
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

---

## 12. Start All Services

### Manual (any OS)

Open 6 separate terminals:

```bash
# Terminal 1 — Redis
redis-server --port 6379

# Terminal 2 — TTS / edge-tts fallback
cd apps/tts-service && python src/main.py

# Terminal 3 — Whisper (downloads model on first run)
cd apps/whisper-service && python main.py

# Terminal 4 — Chatterbox voice cloning
cd apps/chatterbox-service && venv/Scripts/activate && python src/main.py
# macOS/Linux: source venv/bin/activate

# Terminal 5 — Worker
cd apps/worker && pnpm start

# Terminal 6 — Web app
cd apps/web && npx next dev -p 3033
```

---

## 13. Verify Everything Is Running

```bash
redis-cli ping                                  # PONG
curl http://localhost:8000/health               # {"status":"healthy"}
curl http://localhost:8001/health               # {"status":"healthy","model_loaded":true}
curl http://localhost:8002/health               # {"status":"healthy","model_loaded":false}
```

> Chatterbox reports `model_loaded: false` until the first synthesis request — that is normal.

Then open http://localhost:3033 in your browser.

---

## 14. Test the Pipeline

Run a full end-to-end test from the terminal (no browser needed):

```bash
cd apps/worker
pnpm test:pipeline "5 habits that changed my life"
```

Output files land in `C:/temp/reelforge/<job-id>/` (Windows) or `/tmp/reelforge/<job-id>/` (macOS/Linux).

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

# Chatterbox (Python 3.12 safe install — see Section 8 for full details)
cd apps/chatterbox-service && python -m venv venv && venv\Scripts\activate
pip install --upgrade pip setuptools wheel
pip install "numpy>=1.26.0,<2.1" --only-binary :all:
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
pip install git+https://github.com/resemble-ai/chatterbox.git --no-deps
pip install s3tokenizer "safetensors==0.5.3" "transformers==5.2.0" "diffusers==0.29.0" pyloudnorm
pip install fastapi "uvicorn[standard]" httpx pydantic soundfile librosa einops omegaconf resemble-perth conformer
cd ../..

# 5. Set up env files
cp .env.example apps/worker/.env
cp .env.example apps/web/.env.local
# → fill in credentials

# 6. Apply DB migrations
supabase db push --linked --include-all

# 7. Start everything
.\scripts\start-dev.ps1        # Windows
# or manually start 5 terminals (see above)
```
