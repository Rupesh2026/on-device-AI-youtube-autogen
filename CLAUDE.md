# ReelForge — AI Engineering Context

## Product
ReelForge is a BYOC AI media automation platform for generating Shorts/Reels/TikTok content.

## Key Architectural Principle
Heavy AI inference must happen locally whenever possible.

## Local AI Stack (currently running)
- **Gemma4:e2b via Ollama** — script generation (structured JSON)
- **edge-tts** — Microsoft neural TTS voices, FastAPI on port 8000 (fallback when no voice clone)
- **Chatterbox TTS** — local voice cloning, FastAPI on port 8002 (used when user has a voice clone)
- **openai-whisper (base model)** — caption/SRT generation, FastAPI on port 8001
- **FFmpeg 8.x** — video assembly, subtitle burning (ASS filter, no force_style)
- **Pexels API** — B-roll video retrieval per scene

## Planned Local AI (not yet integrated)
- Kokoro TTS
- Thumbnail generation

## Cloud Responsibilities
- Auth (Supabase)
- Job metadata + status (Supabase Postgres)
- Sync
- Analytics
- Notifications

## Running Services
| Service        | Port | Start command                          |
|----------------|------|----------------------------------------|
| Redis          | 6379 | `redis-server --port 6379`                          |
| TTS (edge-tts) | 8000 | `python apps/tts-service/src/main.py`               |
| Whisper        | 8001 | `python apps/whisper-service/main.py`               |
| Chatterbox     | 8002 | `python apps/chatterbox-service/src/main.py`        |
| Worker (BullMQ)| —    | `cd apps/worker && pnpm start`                      |
| Web (Next.js)  | 3033 | `cd apps/web && npx next dev -p 3033`               |

All services: `.\scripts\start-dev.ps1` from project root.

## Development Rules
- TypeScript strict mode
- Zod validation at all AI output boundaries
- Feature-driven architecture
- BullMQ orchestration (queue: `video-pipeline`, Redis localhost:6379)
- Retry-safe uploads (3 attempts, exponential backoff)

## Rendering Rules
- Use FFmpeg directly (v8.x — no `force_style` on ass filter, patch ASS file instead)
- Trim each B-roll clip to its scene duration before concat (prevents freeze)
- Force 30fps constant framerate on all clips (`fps=30` in vf filter + `-r 30`)
- 9:16 output: 1080x1920 (Shorts/Reels/TikTok)
- 16:9 output: 1920x1080 (YouTube long-form)
- Burn captions via SRT→ASS conversion, then `ass=captions.ass` filter
- Export H264 MP4, AAC audio, `-movflags +faststart`

## Upload Rules
- YouTube via googleapis v3 (resumable upload)
- Auto token refresh via oauth2 `tokens` event
- Shorts: append `#Shorts` to title, URL is `youtube.com/shorts/`
- Retry failures automatically
