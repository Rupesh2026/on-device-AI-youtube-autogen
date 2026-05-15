from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import os
import re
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


def preprocess_script(text: str) -> str:
    # Convert pause markers to SSML break tags (embedded in edge_tts's prosody block)
    text = re.sub(r'\[pause:(\d+)ms\]', r'<break time="\1ms"/>', text)
    text = re.sub(r'\[pause:(\d+)s\]',  r'<break time="\1s"/>',  text)
    # Strip styling markers — keep inner text, drop the tags
    text = re.sub(r'\[emphasis\](.*?)\[/emphasis\]', r'\1', text, flags=re.DOTALL)
    text = re.sub(r'\[slow\](.*?)\[/slow\]',         r'\1', text, flags=re.DOTALL)
    text = re.sub(r'\[fast\](.*?)\[/fast\]',         r'\1', text, flags=re.DOTALL)
    # Strip any remaining unknown bracket markers
    text = re.sub(r'\[[^\]]+\]', '', text)
    return text.strip()


@app.post("/synthesize")
async def synthesize(request: TTSRequest):
    clean_text = preprocess_script(request.text)
    print(f"[TTS] Synthesizing {len(clean_text)} chars | voice: {request.voice}")

    output_dir = get_temp_dir()
    os.makedirs(output_dir, exist_ok=True)

    output_path = request.output_path or os.path.join(output_dir, f"{uuid.uuid4()}.mp3")
    voice_name = VOICES.get(request.voice, "en-US-JennyNeural")

    try:
        communicate = edge_tts.Communicate(clean_text, voice_name)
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
