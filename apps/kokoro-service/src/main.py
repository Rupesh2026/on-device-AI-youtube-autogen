"""
ReelForge Kokoro TTS Service — port 8003

Local, natural neural TTS (Kokoro-82M, Apache-2.0) with male + female voices.
Primary narration engine for the pipeline; the worker falls back to edge-tts
(:8000) if this service is unreachable, and uses Chatterbox (:8002) for clones.

POST /synthesize  { text, voice?, output_path? }
  → Kokoro synth → WAV → MP3 (ffmpeg) → { success, audio_url, filename }
GET  /voices   →  whitelisted voice ids + labels
GET  /health   →  { status, model_loaded, model_loading, model_error }
"""

import os

# Point HF cache at a short, writable path BEFORE importing kokoro/transformers.
# (The default ~/.cache/huggingface can fail to create on some Windows setups.)
os.environ.setdefault("HF_HOME", "C:/reelforge/hf-cache" if os.name == "nt" else "/var/reelforge/hf-cache")
os.makedirs(os.environ["HF_HOME"], exist_ok=True)
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

import re
import uuid
import asyncio
import threading
from pathlib import Path

import numpy as np
import soundfile as sf
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from contextlib import asynccontextmanager

# ─── Voices ─────────────────────────────────────────────────────────────────
# Whitelisted subset of Kokoro's American-English voices (grades: af_heart A,
# af_bella A-, am_michael/am_fenrir C+). All lang_code 'a' (American English).
VOICES = {
    "af_heart":   "US Female — Heart",
    "af_bella":   "US Female — Bella",
    "am_michael": "US Male — Michael",
    "am_fenrir":  "US Male — Fenrir",
}
DEFAULT_VOICE = "af_heart"
SAMPLE_RATE = 24000

# ─── Model singleton (loaded in a background thread so /health works early) ──
_pipeline = None
_model_error: str | None = None
_model_loading = False


def _preload_model():
    global _pipeline, _model_error, _model_loading
    _model_loading = True
    try:
        from kokoro import KPipeline
        print("[Kokoro] Loading pipeline (lang_code='a')…", flush=True)
        _pipeline = KPipeline(lang_code="a", repo_id="hexgrad/Kokoro-82M")
        print("[Kokoro] Pipeline ready", flush=True)
    except Exception as e:  # noqa: BLE001
        _model_error = str(e)
        print(f"[Kokoro] Pipeline load failed: {e}", flush=True)
    finally:
        _model_loading = False


def get_pipeline():
    if _pipeline is not None:
        return _pipeline
    if _model_error:
        raise RuntimeError(f"Model failed to load: {_model_error}")
    raise RuntimeError("Model is still loading — retry shortly")


@asynccontextmanager
async def lifespan(app: FastAPI):
    threading.Thread(target=_preload_model, daemon=True).start()
    yield


app = FastAPI(title="ReelForge Kokoro TTS Service", lifespan=lifespan)


# ─── Helpers ────────────────────────────────────────────────────────────────
def get_temp_dir() -> str:
    base = os.environ.get("TEMP_DIR", "C:/temp/reelforge" if os.name == "nt" else "/tmp/reelforge")
    return base


def preprocess_script(text: str) -> str:
    """Kokoro has no SSML — turn pause markers into natural punctuation pauses
    and strip styling markers, keeping the inner words."""
    text = re.sub(r'\[pause:\d+m?s\]', ', ', text)
    text = re.sub(r'\[emphasis\]([\s\S]*?)\[/emphasis\]', r'\1', text)
    text = re.sub(r'\[slow\]([\s\S]*?)\[/slow\]', r'\1', text)
    text = re.sub(r'\[fast\]([\s\S]*?)\[/fast\]', r'\1', text)
    text = re.sub(r'\[[^\]]+\]', '', text)          # any remaining bracket markers
    return re.sub(r'\s{2,}', ' ', text).strip()


def _synthesize_wav(text: str, voice: str, wav_path: str) -> float:
    pipeline = get_pipeline()
    chunks = []
    for _gs, _ps, audio in pipeline(text, voice=voice):
        arr = audio.detach().cpu().numpy() if hasattr(audio, "detach") else np.asarray(audio)
        chunks.append(arr.astype("float32"))
    if not chunks:
        raise RuntimeError("Kokoro produced no audio")
    full = np.concatenate(chunks)
    sf.write(wav_path, full, SAMPLE_RATE)
    return len(full) / SAMPLE_RATE


# ─── Request / response ─────────────────────────────────────────────────────
class TTSRequest(BaseModel):
    text: str
    voice: str = DEFAULT_VOICE
    output_path: str | None = None


@app.post("/synthesize")
async def synthesize(request: TTSRequest):
    clean_text = preprocess_script(request.text)
    if not clean_text:
        raise HTTPException(status_code=400, detail="text is empty after preprocessing")

    voice = request.voice if request.voice in VOICES else DEFAULT_VOICE
    if request.voice not in VOICES:
        print(f"[Kokoro] Unknown voice '{request.voice}', defaulting to {DEFAULT_VOICE}", flush=True)

    output_dir = os.path.join(get_temp_dir(), "kokoro_out")
    os.makedirs(output_dir, exist_ok=True)
    output_path = request.output_path or os.path.join(output_dir, f"{uuid.uuid4()}.mp3")
    wav_tmp = output_path.replace(".mp3", "_tmp.wav")

    try:
        print(f"[Kokoro] Synthesizing {len(clean_text)} chars | voice: {voice}", flush=True)
        loop = asyncio.get_event_loop()
        duration = await loop.run_in_executor(None, _synthesize_wav, clean_text, voice, wav_tmp)

        # WAV → MP3 via ffmpeg (already on PATH for this project)
        ffmpeg = os.environ.get("FFMPEG_PATH", "ffmpeg")
        proc = await asyncio.create_subprocess_exec(
            ffmpeg, "-y", "-i", wav_tmp,
            "-codec:a", "libmp3lame", "-qscale:a", "2",
            output_path,
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        await proc.wait()
        Path(wav_tmp).unlink(missing_ok=True)

        if proc.returncode != 0 or not os.path.exists(output_path):
            raise RuntimeError("ffmpeg WAV→MP3 conversion failed")

        return {
            "success": True,
            "audio_url": output_path,
            "filename": os.path.basename(output_path),
            "voice": voice,
            "duration": round(duration, 2),
        }
    except HTTPException:
        raise
    except Exception as e:  # noqa: BLE001
        Path(wav_tmp).unlink(missing_ok=True)
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/voices")
async def list_voices():
    return {"voices": [{"id": k, "label": v} for k, v in VOICES.items()], "default": DEFAULT_VOICE}


@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "model_loaded": _pipeline is not None,
        "model_loading": _model_loading,
        "model_error": _model_error,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8003)
