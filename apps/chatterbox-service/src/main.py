"""
ReelForge Chatterbox Voice Cloning Service — port 8002

POST /synthesize  { text, language, reference_url, output_path? }
  → downloads reference WAV → Chatterbox clone → saves MP3
  → { success, audio_url, filename }

GET /health  →  { status: "healthy" }
"""

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from contextlib import asynccontextmanager
import os
import re
import uuid
import hashlib
import httpx
import asyncio
import threading
from pathlib import Path

# The default ~/.cache/huggingface can fail to create on some Windows setups
# (same issue fixed for kokoro-service) — pin it to a path that always works.
os.environ.setdefault("HF_HOME", "C:/reelforge/hf-cache" if os.name == "nt" else "/var/reelforge/hf-cache")
os.makedirs(os.environ["HF_HOME"], exist_ok=True)
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")

SUPPORTED_LANGS = {"en", "es", "fr", "de", "it", "pt", "hi"}

# ─── Model singleton ───────────────────────────────────────────────────────────

_model = None
_model_error: str | None = None
_model_loading = False

def get_model():
    global _model, _model_error
    if _model is not None:
        return _model
    if _model_error:
        raise RuntimeError(f"Model failed to load: {_model_error}")
    raise RuntimeError("Model is still loading — retry shortly")

def _preload_model():
    global _model, _model_error, _model_loading
    _model_loading = True
    try:
        from chatterbox.tts import ChatterboxTTS
        device = "cuda" if _cuda_available() else "cpu"
        print(f"[Chatterbox] Loading model on {device}…")
        _model = ChatterboxTTS.from_pretrained(device=device)
        print("[Chatterbox] Model ready")
    except Exception as e:
        _model_error = str(e)
        print(f"[Chatterbox] Model load failed: {e}")
    finally:
        _model_loading = False

@asynccontextmanager
async def lifespan(app: FastAPI):
    t = threading.Thread(target=_preload_model, daemon=True)
    t.start()
    yield

app = FastAPI(title="ReelForge Chatterbox TTS Service", lifespan=lifespan)


def _cuda_available() -> bool:
    try:
        import torch
        return torch.cuda.is_available()
    except ImportError:
        return False


# ─── Helpers ──────────────────────────────────────────────────────────────────

def get_temp_dir() -> str:
    base = os.environ.get("TEMP_DIR",
        "C:/temp/reelforge" if os.name == "nt" else "/tmp/reelforge")
    return base


def get_cache_dir() -> str:
    path = os.path.join(get_temp_dir(), "voice_cache")
    os.makedirs(path, exist_ok=True)
    return path


def preprocess_script(text: str) -> str:
    text = re.sub(r'\[pause:\d+m?s\]', ' ', text)
    text = re.sub(r'\[emphasis\]([\s\S]*?)\[/emphasis\]', r'\1', text)
    text = re.sub(r'\[slow\]([\s\S]*?)\[/slow\]', r'\1', text)
    text = re.sub(r'\[fast\]([\s\S]*?)\[/fast\]', r'\1', text)
    text = re.sub(r'\[[^\]]+\]', '', text)
    return re.sub(r'  +', ' ', text).strip()


async def fetch_reference_audio(url: str) -> str:
    """Download signed reference URL → cached WAV path. Returns local path."""
    url_hash = hashlib.sha256(url.encode()).hexdigest()[:16]
    cache_path = os.path.join(get_cache_dir(), f"{url_hash}.wav")
    if os.path.exists(cache_path):
        return cache_path
    async with httpx.AsyncClient(timeout=60) as client:
        r = await client.get(url)
        r.raise_for_status()
    with open(cache_path, "wb") as f:
        f.write(r.content)
    return cache_path


# ─── Request/response ─────────────────────────────────────────────────────────

class SynthRequest(BaseModel):
    text: str
    language: str = "en"
    reference_url: str
    output_path: str | None = None


@app.post("/synthesize")
async def synthesize(req: SynthRequest):
    if req.language not in SUPPORTED_LANGS:
        raise HTTPException(400, f"Unsupported language: {req.language}. Supported: {sorted(SUPPORTED_LANGS)}")

    clean_text = preprocess_script(req.text)
    if not clean_text:
        raise HTTPException(400, "text is empty after preprocessing")

    output_dir = os.path.join(get_temp_dir(), "chatterbox_out")
    os.makedirs(output_dir, exist_ok=True)
    output_path = req.output_path or os.path.join(output_dir, f"{uuid.uuid4()}.mp3")

    try:
        reference_path = await fetch_reference_audio(req.reference_url)

        # Load model + synthesize in thread pool so we don't block the event loop
        def _synthesize():
            m = get_model()
            wav = m.generate(clean_text, audio_prompt_path=reference_path, exaggeration=0.5)
            return wav, m.sr

        wav, sample_rate = await asyncio.get_event_loop().run_in_executor(None, _synthesize)

        # Save as WAV first, convert to MP3 via soundfile + ffmpeg
        wav_tmp = output_path.replace(".mp3", "_tmp.wav")
        import torchaudio
        torchaudio.save(wav_tmp, wav, sample_rate)

        # Convert WAV → MP3 using ffmpeg (already in PATH for this project)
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

        print(f"[Chatterbox] Synthesized {len(clean_text)} chars → {output_path}")
        return {
            "success": True,
            "audio_url": output_path,
            "filename": os.path.basename(output_path),
        }

    except Exception as e:
        raise HTTPException(500, str(e))


@app.get("/health")
async def health():
    return {
        "status": "healthy",
        "model_loaded": _model is not None,
        "model_loading": _model_loading,
        "model_error": _model_error,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8002)
