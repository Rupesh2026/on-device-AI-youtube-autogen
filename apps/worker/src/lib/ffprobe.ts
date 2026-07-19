import { spawn } from 'child_process';

const FFPROBE = process.env.FFPROBE_PATH
  ?? (process.env.FFMPEG_PATH ? process.env.FFMPEG_PATH.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1') : 'ffprobe');

const MAX_ATTEMPTS = 10;
const RETRY_DELAY_MS = 1000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function runFfprobeOnce(filePath: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const proc = spawn(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'json', filePath]);
    let out = '';
    let err = '';
    proc.stdout.on('data', (d: Buffer) => { out += d.toString(); });
    proc.stderr.on('data', (d: Buffer) => { err += d.toString(); });
    proc.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffprobe exited ${code}: ${err.slice(-1000)}`));
      try {
        resolve(parseFloat(JSON.parse(out).format.duration));
      } catch {
        reject(new Error(`ffprobe: could not parse duration from: ${out}`));
      }
    });
    proc.on('error', reject);
  });
}

// ffprobe occasionally fails to even start under system memory pressure --
// reproduced live on Windows as exit code 3221225794 (0xC0000142,
// STATUS_DLL_INIT_FAILED), a kernel-level process-initialization failure,
// not a problem with the input file or ffprobe's own logic (a genuine
// missing/malformed file fails with a real ffprobe exit code + stderr
// message instead, and fails identically on every retry, so this doesn't
// mask real errors -- worst case it adds ~45s before the real error
// surfaces, trivial next to jobs that already take minutes). Retrying with
// a short backoff papers over this transient OS-level failure, which the
// same command re-run moments later reliably succeeds at once memory
// pressure eases even slightly. Attempt count raised 3 -> 10 after a real
// job exhausted all 3 retries under sustained (not just brief-spike)
// memory pressure on a 12GB dev machine running the full local AI stack
// concurrently (Whisper + Kokoro + Chatterbox + Ollama + worker + web).
export async function getMediaDuration(filePath: string): Promise<number> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      return await runFfprobeOnce(filePath);
    } catch (err) {
      lastError = err;
      if (attempt < MAX_ATTEMPTS) {
        console.warn(`[ffprobe] attempt ${attempt}/${MAX_ATTEMPTS} failed (${err instanceof Error ? err.message : String(err)}), retrying...`);
        await sleep(RETRY_DELAY_MS * attempt);
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}
