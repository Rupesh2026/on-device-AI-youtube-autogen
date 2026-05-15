import 'dotenv/config';
import path from 'path';
import fs from 'fs/promises';
import axios from 'axios';
import { supabase } from '@reelforge/db';
import { generateScript } from './jobs/script';
import { fetchBroll } from './lib/pexels';
import { generateCaptions, saveCaptionsSrt } from './lib/captions';
import { assembleVideo } from './lib/ffmpeg';

const TEMP_BASE = process.env.TEMP_DIR || 'C:/temp/reelforge';
const TTS_URL   = process.env.TTS_SERVICE_URL || 'http://localhost:8000';
const TEST_USER = '00000000-0000-0000-0000-000000000001';

async function run() {
  const topic = process.argv[2] ?? '5 habits that changed my life';
  console.log(`\n=== ReelForge Test Pipeline ===`);
  console.log(`Topic: "${topic}"\n`);

  // Create a job record in Supabase
  await supabase.from('profiles').upsert(
    { id: TEST_USER, username: 'dev-test', onboarding_completed: true },
    { onConflict: 'id' }
  );

  const { data: job, error } = await supabase
    .from('video_jobs')
    .insert({ user_id: TEST_USER, topic, status: 'pending' })
    .select()
    .single();

  if (error || !job) { console.error('DB insert failed:', error); process.exit(1); }

  const id      = job.id;
  const jobDir  = path.join(TEMP_BASE, id);
  await fs.mkdir(jobDir, { recursive: true });

  console.log(`Job ID: ${id}`);
  console.log(`Temp dir: ${jobDir}\n`);

  const update = async (status: string, extra: Record<string, unknown> = {}) => {
    await supabase.from('video_jobs').update({ status, ...extra }).eq('id', id);
    console.log(`[${status}]`);
  };

  try {
    // Stage 1: Script
    await update('scripting');
    const script = await generateScript(
      topic,
      `Why ${topic} matters right now`,
      topic,
      'Follow for daily tips!'
    );
    console.log(`  Hook: ${script.hook}`);
    console.log(`  Scenes: ${script.scenes.length}`);
    await update('scripting', { script_json: script });

    // Stage 2: TTS
    await update('tts');
    const audioPath = path.join(jobDir, 'narration.mp3');
    await axios.post(`${TTS_URL}/synthesize`, {
      text: script.narration,
      voice: 'af_heart',
      output_path: audioPath,
    });
    console.log(`  Audio saved: narration.mp3`);
    await update('tts', { audio_url: audioPath });

    // Stage 3: B-roll
    await update('fetching_broll');
    const queries   = script.scenes.map(s => s.query);
    const clipPaths = await fetchBroll(id, queries, path.join(jobDir, 'broll'));
    console.log(`  Downloaded ${clipPaths.length} clips`);

    // Stage 4: Captions
    await update('captions');
    const srt     = await generateCaptions(audioPath);
    const srtPath = path.join(jobDir, 'captions.srt');
    await saveCaptionsSrt(srt, srtPath);
    console.log(`  Captions written: captions.srt`);
    await update('captions', { captions_srt: srt });

    // Stage 5: Assemble
    await update('assembling');
    const { shortsPath, youtubePath } = await assembleVideo({
      jobId: id,
      clipPaths,
      scenes: script.scenes,
      audioPath,
      srtPath,
      tempDir: jobDir,
    });
    console.log(`  Shorts: ${shortsPath}`);
    console.log(`  YouTube: ${youtubePath}`);

    await update('completed', {
      shorts_url: shortsPath,
      youtube_url: youtubePath,
    });

    console.log(`\n=== Done ===`);
    console.log(`Shorts MP4:  ${path.join(jobDir, shortsPath)}`);
    console.log(`YouTube MP4: ${path.join(jobDir, youtubePath)}`);
    console.log(`\nSkipped YouTube upload — files saved locally.`);

  } catch (err: any) {
    await supabase.from('video_jobs').update({ status: 'failed' }).eq('id', id);
    const detail = err.response?.data ?? err.cause ?? err.message ?? err;
    console.error('\n[FAILED]', detail);
    process.exit(1);
  }
}

run();
