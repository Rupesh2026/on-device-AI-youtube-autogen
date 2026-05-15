from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import os
import uuid
import edge_tts
import asyncio

app = FastAPI(title="ReelForge TTS Service")

VOICES = {
    "af_heart":    "en-US-JennyNeural",
    "af_bella":    "en-US-AriaNeural",
    "am_echo":     "en-US-GuyNeural",
    "am_michael":  "en-US-ChristopherNeural",
    "af_sky":      "en-US-SaraNeural",
}


def get_temp_dir() -> str:
    if os.name == "nt":
        return os.environ.get("TEMP_DIR", "C:/temp/reelforge/tts")
    return os.environ.get("TEMP_DIR", "/tmp/reelforge/tts")


class TTSRequest(BaseModel):
    text: str
    voice: str = "af_heart"
    output_path: str | None = None


@app.post("/synthesize")
async def synthesize(request: TTSRequest):
    print(f"[TTS] Synthesizing {len(request.text)} chars | voice: {request.voice}")

    output_dir = get_temp_dir()
    os.makedirs(output_dir, exist_ok=True)

    output_path = request.output_path or os.path.join(output_dir, f"{uuid.uuid4()}.mp3")
    voice_name = VOICES.get(request.voice, "en-US-JennyNeural")

    try:
        communicate = edge_tts.Communicate(request.text, voice_name)
        await communicate.save(output_path)

        return {
            "success": True,
            "audio_url": output_path,
            "filename": os.path.basename(output_path),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/voices")
async def list_voices():
    return {"voices": list(VOICES.keys()), "mapping": VOICES}


@app.get("/health")
async def health():
    return {"status": "healthy"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
