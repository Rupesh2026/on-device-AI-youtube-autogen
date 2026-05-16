FROM python:3.11-slim

# ffmpeg required by openai-whisper for audio decoding
RUN apt-get update && apt-get install -y ffmpeg curl && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY apps/whisper-service/requirements.txt .

# PIP_NO_BUILD_ISOLATION=1 fixes openai-whisper's missing pkg_resources in its setup.py build
ENV PIP_NO_BUILD_ISOLATION=1
RUN pip install --no-cache-dir --upgrade pip "setuptools<70" wheel && pip install --no-cache-dir -r requirements.txt

COPY apps/whisper-service/main.py .

EXPOSE 8001

ENV WHISPER_MODEL=base
ENV WHISPER_CACHE_DIR=/tmp/whisper-cache

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001"]
