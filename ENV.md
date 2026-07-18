
# ReelForge Environment Variables

## Web App

```bash
NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=

SUPABASE_SERVICE_ROLE_KEY=

NEXT_PUBLIC_APP_URL=http://localhost:3033

STRIPE_SECRET_KEY=
STRIPE_PUBLISHABLE_KEY=

REDIS_URL=redis://localhost:6379
```

---

## Worker (actual, in use — `apps/worker/.env`)

```bash
OLLAMA_HOST=http://localhost:11434       # note: OLLAMA_HOST, not OLLAMA_BASE_URL
OLLAMA_MODEL=gemma4:e2b

FFMPEG_PATH=                              # optional — defaults to 'ffmpeg' on PATH
FFPROBE_PATH=                             # optional — defaults to deriving from FFMPEG_PATH, else 'ffprobe' on PATH

TEMP_DIR=C:/temp/reelforge                # Windows default; /tmp/reelforge on macOS/Linux
VIDEO_OUTPUT_DIR=C:/reelforge/videos      # persisted output after each job, served by /api/videos/[jobId]/[filename]

PEXELS_API_KEY=                           # falls back to user_settings.pexels_key per-user if unset

KOKORO_SERVICE_URL=http://localhost:8003
TTS_SERVICE_URL=http://localhost:8000     # edge-tts, fallback only
WHISPER_SERVICE_URL=http://localhost:8001
CHATTERBOX_SERVICE_URL=http://localhost:8002

REDIS_URL=redis://localhost:6379

YOUTUBE_CLIENT_ID=
YOUTUBE_CLIENT_SECRET=
YOUTUBE_REDIRECT_URI=

NEXT_PUBLIC_SUPABASE_URL=                 # worker uses the same Supabase project as the web app
SUPABASE_SERVICE_ROLE_KEY=
```

> `WORKER_CONCURRENCY` is not read anywhere — BullMQ concurrency is hardcoded to `2` in `apps/worker/src/index.ts`. `GOOGLE_AI_API_KEY` is not read anywhere (no cloud-AI fallback is implemented).

---

## TTS

Kokoro and Chatterbox are **local FastAPI services** invoked over HTTP (`KOKORO_SERVICE_URL`/`CHATTERBOX_SERVICE_URL` above) — there is no in-process model-path config. `ELEVENLABS_API_KEY` is not read anywhere; the Settings page has a UI field for it, but ElevenLabs is not actually integrated into the TTS stage.

---

## Not implemented — do not rely on these being read

The following appear in earlier drafts of this file but nothing in the codebase reads them today:
```bash
GOOGLE_AI_API_KEY       # no cloud-AI fallback exists
ELEVENLABS_API_KEY      # ElevenLabs is not wired into the TTS stage (see TTS section)
KOKORO_MODEL_PATH       # Kokoro is a service (KOKORO_SERVICE_URL), not an in-process model load
CHATTERBOX_MODEL_PATH   # same — CHATTERBOX_SERVICE_URL
STRIPE_SECRET_KEY       # no billing integration built
STRIPE_PUBLISHABLE_KEY
R2_ACCOUNT_ID           # no R2/object-storage integration — video files live in local temp dirs + Supabase Storage (voice reference clips only)
R2_ACCESS_KEY_ID
R2_SECRET_ACCESS_KEY
R2_BUCKET
```
