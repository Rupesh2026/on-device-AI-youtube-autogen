from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import whisper
import os
import datetime

app = FastAPI(title="ReelForge Whisper Captions Service")

_model = None


@app.on_event("startup")
async def load_model():
    global _model
    model_name = os.environ.get("WHISPER_MODEL", "base")
    cache_dir = os.environ.get("WHISPER_CACHE_DIR", os.path.join(os.path.dirname(__file__), ".cache"))
    os.makedirs(cache_dir, exist_ok=True)
    print(f"[Whisper] Loading model: {model_name} (cache: {cache_dir})")
    _model = whisper.load_model(model_name, download_root=cache_dir)
    print("[Whisper] Model ready")


class TranscribeRequest(BaseModel):
    audio_path: str
    language: str | None = None


def _fmt_ts(seconds: float) -> str:
    h = int(seconds // 3600)
    m = int((seconds % 3600) // 60)
    s = int(seconds % 60)
    ms = int((seconds - int(seconds)) * 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def _to_srt(segments: list) -> str:
    lines = []
    for i, seg in enumerate(segments, 1):
        start = _fmt_ts(seg["start"])
        end = _fmt_ts(seg["end"])
        text = seg["text"].strip()
        lines.append(f"{i}\n{start} --> {end}\n{text}\n")
    return "\n".join(lines)


@app.post("/transcribe")
async def transcribe(req: TranscribeRequest):
    if _model is None:
        raise HTTPException(status_code=503, detail="Model not loaded yet")

    if not os.path.exists(req.audio_path):
        raise HTTPException(status_code=404, detail=f"File not found: {req.audio_path}")

    try:
        opts = {"language": req.language} if req.language else {}
        result = _model.transcribe(req.audio_path, **opts)
        srt = _to_srt(result["segments"])

        return {
            "srt": srt,
            "text": result["text"],
            "language": result["language"],
            "segments": result["segments"],
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/health")
async def health():
    return {"status": "healthy", "model_loaded": _model is not None}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
