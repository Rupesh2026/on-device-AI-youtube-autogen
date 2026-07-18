# ReelForge — AI Engineering Context

## Product
ReelForge is a BYOC AI media automation platform for generating Shorts/Reels/TikTok content.

## Key Architectural Principle
Heavy AI inference must happen locally whenever possible.

## Local AI Stack (currently running)
- **Gemma4:e2b via Ollama** — script generation (structured JSON)
- **Kokoro-82M** — primary local neural TTS (Apache-2.0), FastAPI on port 8003. Natural male + female voices: `af_heart`, `af_bella` (US female), `am_michael`, `am_fenrir` (US male). Requires a Python 3.12 venv (kokoro caps <3.13). Voice resolved per job: job override → `user_settings.tts_voice` → `af_heart`.
- **edge-tts** — Microsoft online TTS, FastAPI on port 8000. **Fallback only** when the Kokoro service is unreachable (not local — needs internet).
- **Chatterbox TTS** — local voice cloning, FastAPI on port 8002 (used when user has a voice clone; takes priority over Kokoro)
- **openai-whisper (base model)** — caption/SRT generation, FastAPI on port 8001
- **FFmpeg 8.x** — video assembly, subtitle burning (ASS filter, no force_style)
- **Pexels API** — B-roll video retrieval per scene

## Planned Local AI (not yet integrated)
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
| edge-tts (fallback) | 8000 | `python apps/tts-service/src/main.py`          |
| Whisper        | 8001 | `python apps/whisper-service/main.py`               |
| Chatterbox     | 8002 | `python apps/chatterbox-service/src/main.py`        |
| Kokoro (primary TTS)| 8003 | `apps/kokoro-service/venv/Scripts/python apps/kokoro-service/src/main.py` |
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
- **Exact-duration target**: user picks 15s/30s/60s/custom (dashboard) — stored as `video_jobs.duration_seconds` (falls back to `duration_minutes*60` for the long-form roadmap flow, which is untouched). `computeClipTrims()` (`apps/worker/src/lib/ffmpeg.ts`) proportionally trims/pads B-roll clips (via `tpad` when B-roll is shorter than target) so concatenation lands exactly on target; `finalPass` hard-caps with `-t <target>` + `apad=whole_dur=<target>` (replacing the old `-shortest`). Verified via `ffprobe` in `apps/worker/src/__tests__/ffmpeg.integration.test.ts` — real output duration matches target to the millisecond.
- **Transitions**: `cut` (default, unchanged concat-demuxer stream-copy — zero regression risk) / `crossfade` / `slide`, via `xfade` filter_complex chain (`buildXfadeFilterGraph()`). Duration configurable per job (`video_jobs.transition_duration_ms`, default 300ms, short by default).
- Force 30fps constant framerate on all clips (`fps=30` in vf filter + `-r 30`)
- 9:16 output: 1080x1920 (Shorts/Reels/TikTok)
- 16:9 output: 1920x1080 (YouTube long-form)
- **Captions**: SRT→ASS conversion runs once PER OUTPUT FORMAT (`srtToAssForFormat()`, `apps/worker/src/lib/ffmpeg.ts`) — each gets its own `PlayResX`/`PlayResY` rewritten to that format's real resolution (ffmpeg's SRT→ASS auto-conversion otherwise hardcodes a mismatched 384x288 canvas, the root cause of a past "captions rendered all over the video" bug) and a resolution-relative `Style:` line (`computeCaptionMetrics()` — font size ~3% of height, bottom margin ~18% of height for Shorts/Reels/TikTok's UI safe zone vs ~7% for YouTube). Burned via `ass=s_captions.ass` / `ass=y_captions.ass` in `finalPass`. Three selectable caption-style presets (`CAPTION_STYLES`: Clean White / Bold Yellow / Bold Box, `video_jobs.caption_style`) control font/color/border only — sizing/position is never user-configurable, always computed per format.
- **Background music (optional, off by default)**: `video_jobs.music_enabled` toggle on the dashboard. When on, `MusicStage` (`apps/worker/src/pipeline/stages/music.stage.ts`) picks a track from a local, mood-organized pack via `selectMusicTrack()` (`apps/worker/src/lib/music.ts`) — majority-vote across `scenes[].visual.mood` (falls back to `'calm'`), random pick within that mood's folder, falls back to `general/` if the mood folder is empty, returns `null` (never throws) if nothing is found at all. Pack lives at `apps/worker/assets/music/<mood>/*.mp3` (`mood` = the exact `VisualBriefSchema.mood` enum values: `tense, upbeat, calm, dramatic, inspiring, mysterious, urgent`, plus a `general/` fallback folder) — add more tracks anytime by dropping `.mp3`/`.wav`/`.m4a`/`.ogg` files into the right folder, no code change needed. Current pack is **placeholder synthesized tones** (ffmpeg `lavfi sine` + `tremolo`/`vibrato`, 2 per mood), generated because browser automation wasn't available to source real royalty-free tracks — swap in real tracks (individually licensed for commercial video use, e.g. from Pixabay Music's website) whenever convenient; **note there is no free, self-serve, programmatic API for music** (checked: Pixabay's API only covers images/video; Jamendo and Freesound APIs are non-commercial-free-tier-only, commercial requires contacting sales; Free Music Archive's API is shut down) — real tracks have to be sourced by hand, not fetched live like Pexels B-roll. Mixed in via a fixed low-volume `amix` in `finalPass` (`MUSIC_VOLUME = 0.4` constant, `apps/worker/src/lib/ffmpeg.ts` — tuned against real narration via a frequency-targeted bandpass/volumedetect check, `apps/worker/scripts/manual-music-check.ts`, landing at +7.1dB over narration-only in the music's band: clearly present, still well under narration) — deliberately NOT sidechain-ducked, so narration stays predictably dominant with no compressor tuning against variable TTS output levels. `-stream_loop -1` on the music input covers any narration length; the existing `-t <target>` hard cap truncates correctly. Zero-regression: when `musicPath` is unset (the default), `finalPass`'s ffmpeg args are byte-for-byte the pre-music-feature code path.
- Export H264 MP4, AAC audio, `-movflags +faststart`
- Always format ffmpeg numeric args with `.toFixed(3)`, never raw `String()` — floating-point residue (e.g. `1.77e-15`) renders in scientific notation, which ffmpeg's duration parser rejects.

## Upload Rules
- YouTube via googleapis v3 `videos.insert` (single-shot, not resumable — fine at current file sizes; revisit if uploads start timing out)
- Auto token refresh via oauth2 `tokens` event
- Shorts: append `#Shorts` to title, URL is `youtube.com/shorts/`
- Metadata hardening (`apps/worker/src/lib/youtube.ts`): `containsSyntheticMedia: true` (real Data API v3 field, added Oct 2024 — this pipeline is 100% AI-generated so always disclose), `embeddable`/`publicStatsViewable`/`license: 'youtube'`, `defaultLanguage`/`defaultAudioLanguage` from the job's language, `categoryId` inferred from topic/tags via keyword heuristic (falls back to `'22'` People & Blogs).
- **Caveat, stated deliberately**: none of the above guarantees YouTube Partner Program manual review approval or Content ID clearance — those are human/algorithmic processes with no API surface to test against. Only the technical/metadata correctness is programmatically verifiable.
- Retry failures automatically
