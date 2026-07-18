# Kokoro-82M primary TTS service. Python 3.12 (kokoro caps <3.13); needs ffmpeg
# for WAV->MP3 conversion. espeak-ng phonemizer is bundled via espeakng-loader.
FROM python:3.12-slim

RUN apt-get update && apt-get install -y curl ffmpeg && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY apps/kokoro-service/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY apps/kokoro-service/src/main.py .

EXPOSE 8003

ENV TEMP_DIR=/tmp/reelforge
ENV HF_HOME=/tmp/hf-cache

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8003"]
