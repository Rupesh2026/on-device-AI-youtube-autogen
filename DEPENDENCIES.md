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

# Push all 4 migrations
supabase db push --linked --include-all
```

---

## 12. Start All Services

### Windows (one command)
```powershell
.\scripts\start-dev.ps1
```

This opens 5 windows:

| Window | Service | Port |
|--------|---------|------|
| Minimized | Redis | 6379 |
| Minimized | TTS service | 8000 |
| Minimized | Whisper service | 8001 |
| Normal | Worker (BullMQ) | — |
| Normal | Web app (Next.js) | 3033 |

### Manual (any OS)

Open 5 separate terminals:

```bash
# Terminal 1 — Redis
redis-server --port 6379

# Terminal 2 — TTS
cd apps/tts-service && python src/main.py

# Terminal 3 — Whisper (downloads model on first run)
cd apps/whisper-service && python main.py

# Terminal 4 — Worker
cd apps/worker && pnpm start

# Terminal 5 — Web app
cd apps/web && npx next dev -p 3033
```

---

## 13. Verify Everything Is Running

```bash
redis-cli ping                                  # PONG
curl http://localhost:8000/health               # {"status":"healthy"}
curl http://localhost:8001/health               # {"status":"healthy","model_loaded":true}
```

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
