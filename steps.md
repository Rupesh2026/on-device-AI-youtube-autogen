# Running ReelForge on Your Laptop

Everything runs locally on your machine. No cloud GPU, no monthly AI bill.
The web app is the UI; Docker runs the AI pipeline in the background.

---

## What You Need

| Requirement | Minimum | Notes |
|---|---|---|
| RAM | 8 GB | 16 GB recommended if using voice cloning |
| Disk | 20 GB free | Docker images + Whisper model + generated videos |
| OS | Windows 10/11, macOS 12+, Ubuntu 20+ | |
| Internet | Yes (setup only) | Pipeline runs fully offline after setup |

---

## Step 1 — Install Ollama (local script generation AI)

1. Go to **https://ollama.ai** and download for your OS
2. Install and open it — it runs silently in the background
3. Open a terminal and pull the model:

```bash
ollama pull gemma4:e2b
```

This downloads ~2 GB. Wait for `success` before continuing.

---

## Step 2 — Install Docker Desktop

1. Go to **https://www.docker.com/products/docker-desktop** and download
2. Install and open Docker Desktop
3. Wait until the bottom-left shows **"Engine running"** (green dot)

---

## Step 3 — Install Node.js and pnpm

1. Go to **https://nodejs.org** and install **Node.js 20 LTS**
2. Open a terminal and run:

```bash
npm install -g pnpm
```

---

## Step 4 — Clone the Repo

```bash
git clone https://github.com/Rupesh2026/on-device-AI-youtube-autogen.git
cd on-device-AI-youtube-autogen
git checkout feature/Rupesh
```

---

## Step 5 — Set Up Environment Files

The person who shared this repo with you will send you the API keys privately (never in GitHub).

### Docker stack (AI worker + Redis)

```bash
# Windows PowerShell
copy .env.docker.example .env.docker

# macOS / Linux
cp .env.docker.example .env.docker
```

Open `.env.docker` in any text editor and fill in:

```
NEXT_PUBLIC_SUPABASE_URL=        ← get from Supabase dashboard → Settings → API
NEXT_PUBLIC_SUPABASE_ANON_KEY=   ← same page, "anon public" key
SUPABASE_SERVICE_ROLE_KEY=       ← same page, "service_role" key (keep private)
PEXELS_API_KEY=                  ← free key from https://www.pexels.com/api/
```

YouTube fields are optional — leave blank if you don't want auto-publish.

### Web app

```bash
# Windows PowerShell
copy apps\web\.env.local.example apps\web\.env.local

# macOS / Linux
cp apps/web/.env.local.example apps/web/.env.local
```

Open `apps/web/.env.local` and fill in the same three Supabase keys.

---

## Step 6 — Install Dependencies

From the repo root:

```bash
pnpm install
```

---

## Step 7 — Start the AI Stack

```bash
docker compose up -d redis tts worker
```

Wait ~30 seconds, then verify everything is healthy:

```bash
docker compose ps
```

You should see `redis`, `tts`, and `worker` all showing **healthy** or **running**.

**To also enable caption generation (downloads ~150 MB Whisper model on first start):**

```bash
docker compose up -d whisper
```

**To also enable voice cloning (downloads ~4 GB PyTorch — skip if you don't need it):**

```bash
docker compose --profile voice-clone up -d chatterbox
```

---

## Step 8 — Start the Web App

```bash
cd apps/web
npx next dev -p 3033
```

Open your browser: **http://localhost:3033**

---

## Step 9 — Generate Your First Video

1. Sign up with your Google account
2. Enter a topic (e.g. "Python tips for beginners")
3. Click **Generate Roadmap** — Ollama creates a content plan
4. Click **Generate Video** on any roadmap item
5. Watch it process in real time — or check worker logs:

```bash
docker compose logs worker -f
```

When done, your video appears in the dashboard ready to download or publish.

---

## Stopping Everything

```bash
docker compose down        # stops all Docker services
# press Ctrl+C in the web app terminal to stop Next.js
```

---

## Troubleshooting

**Worker not picking up jobs**
```bash
docker compose logs worker --tail 50
```
Make sure `.env.docker` has correct Supabase keys.

**"Cannot connect to Docker daemon"**
Docker Desktop is not running. Open it and wait for the engine to start.

**"ollama: command not found"**
Ollama is not installed or not in PATH. Re-install from https://ollama.ai.

**Port 3033 already in use**
```bash
npx next dev -p 3034
```
Then open http://localhost:3034 instead.

**Video stuck at "scripting" stage**
Ollama is running but the model isn't pulled yet. Run:
```bash
ollama pull gemma4:e2b
```

**Out of disk space**
Clear Docker build cache:
```bash
docker system prune -f
```
