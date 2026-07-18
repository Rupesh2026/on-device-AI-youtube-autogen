# TTS (Text-to-Speech) Stage

> This file previously described an aspirational architecture (ElevenLabs, `kokoro-js` ONNX in-process, R2 storage, `apps/worker/src/workers/tts.ts`). None of that was ever built. Rewritten to describe the actual implementation.

## Role
Produce narration audio (MP3) from the generated script's narration text.
Three local/hybrid providers, tried in priority order, each falling back to the next on failure.

## Trigger
`apps/worker/src/pipeline/stages/tts.stage.ts` — the `TTSStage`, second stage in the pipeline (`ScriptingStage → TTSStage → BrollStage → ...`), run by `PipelineRunner` (`apps/worker/src/pipeline/runner.ts`).

---

## Provider Priority (actual, as implemented)

```
1. Chatterbox (voice clone) — IF the user has recorded a clone for ctx.language
   AND GET :8002/health reports model_loaded && !model_error
   → try POST :8002/synthesize
     → on ANY failure (including timeout): fall through to step 2, do not fail the stage
2. Kokoro (primary, local, natural) — resolveVoice(ctx): ctx.voice override →
   user_settings.tts_voice → 'af_heart' default
   → POST :8003/synthesize
     → on failure: fall through to step 3
3. edge-tts (online fallback, Microsoft neural voices)
   → POST :8000/synthesize
     → on failure: stage throws, pipeline fails
```

Voice id mapping across providers (Kokoro id → edge-tts id), since edge-tts doesn't share Kokoro's voice namespace:
```ts
const EDGE_FALLBACK: Record<string, string> = {
  af_heart: 'af_heart', af_bella: 'af_bella',
  am_michael: 'am_michael', am_fenrir: 'am_echo', // no am_fenrir on edge-tts — maps to GuyNeural
};
```

---

## Service Contracts (all three are FastAPI sidecars, not in-process libraries)

All three implement the same `POST /synthesize { text, voice?, output_path? } → { success, audio_url, filename }` shape (Chatterbox also takes `language`, `reference_url` instead of `voice`), plus `GET /health` and `GET /voices`.

| Service | Port | Source | Model |
|---|---|---|---|
| Kokoro (primary) | 8003 | `apps/kokoro-service/src/main.py` | Kokoro-82M (Apache-2.0), Python 3.12 venv required (`kokoro` caps `<3.13`) |
| edge-tts (fallback) | 8000 | `apps/tts-service/src/main.py` | Microsoft edge-tts — **online, not local** |
| Chatterbox (voice clone) | 8002 | `apps/chatterbox-service/src/main.py` | `chatterbox-tts`, CPU-only on this box (no CUDA) |
| Whisper (captions, not TTS) | 8001 | `apps/whisper-service/main.py` | `openai-whisper` base — used by `CaptionsStage`, listed here only for port-map completeness |

Both Kokoro and Chatterbox pin `HF_HOME` to `C:/reelforge/hf-cache` (Windows) before importing the model — the default `~/.cache/huggingface` fails to create on some Windows setups. This was already fixed for Kokoro; a matching bug in Chatterbox (which lacked the fix) was found and fixed this session.

### Kokoro voices (real, whitelisted subset)
```
af_heart   — US Female, grade A  (default)
af_bella   — US Female, grade A-
am_michael — US Male,   grade C+
am_fenrir  — US Male,   grade C+
```
Voice resolution precedence: per-job override (`video_jobs.voice`) → `user_settings.tts_voice` → `af_heart`.

### Markup handling
Script narration can contain `[pause:800ms]`, `[emphasis]word[/emphasis]`, `[slow]...[/slow]`, `[fast]...[/fast]` (the LLM is instructed to insert these). Both Kokoro and edge-tts strip/convert these server-side before synthesis (`preprocess_script()` in each service) — Kokoro converts pause markers to punctuation pauses (no SSML support), edge-tts converts them to real `<break time="Xms"/>` SSML tags. **Do not assume the raw narration text is safe to pass to any external system directly** — it needs this preprocessing first.

---

## Voice Cloning (Chatterbox)

Real request:
```ts
await axios.post(`${CHATTERBOX_URL}/synthesize`, {
  text, language: ctx.language, reference_url: voiceCloneUrl, output_path: audioPath,
}, { timeout: 5 * 60 * 1000 });
```
`voiceCloneUrl` comes from `getUserVoiceCloneUrl(userId, language)` (`apps/worker/src/lib/voice-clone.ts`) — a signed Supabase Storage URL for the reference WAV the user recorded in the Voice Clone UI (`apps/web/src/app/voice-clone/page.tsx`, MediaRecorder in-browser, min 45s).

**Known limitation, not a bug**: Chatterbox runs CPU-only on this dev box (`torch.cuda.is_available() == False`). A single synthesis can exceed the 5-minute axios timeout, in which case the stage logs a warning and falls back to Kokoro — the video still generates, just without the cloned voice. There's no GPU-acceleration path configured; would need a CUDA-enabled torch build to make cloning reliably fast.

**Real bug found and fixed this session**: the Chatterbox service called `ChatterboxTTS.generate(text, audio_prompt_path=ref, exps=0.5)` — `exps` isn't a real parameter on the installed library; the actual parameter is `exaggeration`. This caused an instant `TypeError` → 500 on every single voice-clone attempt. Fixed. Also, the TTS stage's Chatterbox call previously had **no try/catch at all** — any Chatterbox failure (this bug or any future one) killed the entire pipeline job instead of falling back to Kokoro. Fixed to match the Kokoro→edge-tts fallback pattern.

---

## Error Handling (actual)

| Failure | Behavior |
|---|---|
| Chatterbox health check fails or times out | Skip straight to Kokoro (no clone attempt) |
| Chatterbox `/synthesize` throws (any reason) | Caught, logged, falls through to Kokoro |
| Kokoro `/synthesize` throws | Caught, logged, falls through to edge-tts with mapped voice id |
| edge-tts `/synthesize` throws | **Uncaught** — propagates up, fails the pipeline stage. `runner.ts` enriches the error with stage name + response detail before it's persisted to `video_jobs.error` (fixed this session — previously only axios's generic "Request failed with status code 500" was saved, discarding the actual cause) |

There is no retry/backoff logic within the TTS stage itself — a failure either falls through to the next provider or fails the job (BullMQ retries the whole job up to 3 times with exponential backoff at the queue level).
