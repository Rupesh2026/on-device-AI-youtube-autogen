# ReelForge — Feature Reference Guide

> Status legend: ✅ Built and verified · 🟡 Partially built / not fully verified · ⬜ Not built (aspirational)
> This file mixes the original product vision with what's actually implemented today — statuses were added/corrected during a full pipeline audit; re-verify anything marked 🟡 before relying on it.

## Module 1: Onboarding & Channel Setup

* ✅ **User Authentication**: Email/password via Supabase Auth (`/auth/signin`, `/auth/signup`), session-protected routes via `apps/web/src/middleware.ts`.
* ⬜ **Google OAuth login for the app itself**: Not wired — only YouTube's own OAuth (for publishing) is connected.
* ✅ **Channel Setup Wizard**: 5-step process — channel name/niche, audience/tone, posting schedule, YouTube connect, Pexels key.
* ✅ **YouTube OAuth Connect**: `/api/auth/youtube`, tokens stored in `youtube_accounts`, auto-refreshed via the oauth2 `tokens` event.
* ⬜ **Multi-Channel Dashboard**: Not built — one implicit channel per user account, no channel switcher.

## Module 2: AI Content Roadmap

* 🟡 **Roadmap Generator**: `/api/roadmap` + `generateRoadmap()` job exist and are wired from onboarding completion; full 30-day title/angle/keyword output not re-verified this pass.
* ⬜ **Niche & CPM Scorer**: Not built.
* ⬜ **Hook Variant Generator**: Not built — script generation currently produces one hook per script, not five variants.

## Module 3: Script Generation

* 🟡 **Scheduled Script Auto-Generation**: A daily cron exists (`auto-publish-cron`, runs 8am — not 2am) but its actual script-generation behavior wasn't re-verified this pass.
* 🟡 **SEO Metadata Generator**: Title/description/tags are generated per script (`seo_title`/`seo_description`/`seo_tags`) and used on YouTube upload. Chapter timestamps are not generated.

## Module 4: Voice Engine (TTS)

* ✅ **Kokoro TTS (local, primary)**: Kokoro-82M, FastAPI on :8003, 4 voices (`af_heart`/`af_bella`/`am_michael`/`am_fenrir`). No reverb or other post-processing is applied — straight synth → MP3.
* ⬜ **ElevenLabs TTS (Pro/cloud)**: Settings UI has a field for an ElevenLabs key, but it is **not actually wired into the TTS stage** — Kokoro/Chatterbox/edge-tts are the only real providers today.
* ✅ **edge-tts (online fallback)**: Microsoft neural voices, FastAPI on :8000, used only when Kokoro is unreachable.
* ✅ **Voice Cloning (Chatterbox)**: Record a 30–45s sample per language in the Voice Clone UI; used automatically when generating in that language. Falls back to Kokoro on any Chatterbox failure (hardened this session — a Windows cache-path bug and an outdated `generate()` kwarg were both fixed).
* ⬜ **Audio Post-Processing (compression/normalization)**: Not built.

## Module 5: Video Assembly

* ✅ **Pexels B-Roll Fetcher**: Per-scene query chains with fallback cascades, dedup across scenes (`apps/worker/src/lib/pexels.ts`).
* ✅ **FFmpeg Video Assembly**: Stitches video + narration + burned captions into 9:16 (1080×1920) and 16:9 (1920×1080) MP4s. No background-music mixing exists (narration is the only audio track).
* ✅ **Exact-Duration Control**: User selects 15s / 30s / 60s / custom on the dashboard; `computeClipTrims()` + `finalPass`'s hard `-t` cap + `apad` guarantee the rendered output matches the target duration exactly (verified via `ffprobe`, not just approximately via the old `-shortest` flag).
* ✅ **Transitions**: Cut (default) / crossfade / slide between B-roll clips via an `xfade` filter graph, transition duration configurable (300ms default).
* ✅ **Caption Generation (Whisper)**: `openai-whisper` base model, SRT → ASS conversion, burned in via the `ass` filter.
* ⬜ **Thumbnail Engine**: Not built (tracked in `CLAUDE.md` as planned).
* ⬜ **Shorts Auto-Slicer**: Not built — the pipeline renders both Shorts and long-form directly from the same generated script rather than slicing an existing long-form video.

## Module 6: Publishing & Analytics

* ✅ **YouTube Auto-Upload**: `apps/worker/src/lib/youtube.ts`, single-shot `videos.insert` (not resumable — fine at current file sizes). Metadata hardened this session: `containsSyntheticMedia` (AI-content disclosure), `embeddable`, `publicStatsViewable`, `license`, `defaultLanguage`/`defaultAudioLanguage`, topic-based `categoryId` inference. No thumbnail delivery (no thumbnail engine yet). **Cannot guarantee YouTube Partner Program manual review or Content ID outcomes** — only technical/metadata correctness is programmatically verifiable.
* ✅ **Manual Publish flow**: `/publish` page lets a user re-trigger upload for a completed job after connecting YouTube later (fixed this session — the worker previously silently ignored these jobs).
* ⬜ **Smart Upload Scheduler**: Not built — uploads are immediate/public, no `publishAt` scheduling.
* 🟡 **Performance Dashboard**: `/analytics` shows real Supabase counts (total videos, published count, languages, this-month, 30-day chart). No CTR or estimated-revenue metrics (would require the YouTube Analytics API, not integrated).
* ⬜ **AI Roadmap Adjustment**: Not built.

## Module 7: BYOC Desktop (Empire Tier)

* ⬜ **Electron Desktop Companion**: Scaffold only (`apps/desktop`), not functional.
* ⬜ **Ollama Auto-Installer**: Not built.
* ⬜ **Cloud-Local Smart Routing**: Not built.

## Module 8: Business & Billing

* ⬜ **Stripe Subscription Tiers**: Not built.
* ⬜ **Affiliate Program**: Not built.
