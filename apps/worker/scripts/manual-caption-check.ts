import path from 'path';
import fs from 'fs/promises';
import { assembleVideo } from '../src/lib/ffmpeg';

const FIXTURE = 'C:/temp/reelforge/70cfee3a-826e-483d-85e3-b886831a8774';
const OUT = 'C:/temp/caption-check';

async function main() {
  const brollDir = path.join(FIXTURE, 'broll');
  const clipPaths = (await fs.readdir(brollDir)).map((f) => path.join(brollDir, f));
  const style = (process.argv[2] ?? 'clean_white') as 'clean_white' | 'bold_yellow' | 'bold_box';

  const tempDir = path.join(OUT, `run-${style}`);
  const { shortsPath, youtubePath } = await assembleVideo({
    jobId: `manual-${style}`,
    clipPaths,
    scenes: clipPaths.map(() => ({ duration: 12 })),
    audioPath: path.join(FIXTURE, 'narration.mp3'),
    srtPath: path.join(FIXTURE, 'captions.srt'),
    tempDir,
    targetDurationSeconds: 60,
    transitionType: 'cut',
    captionStyle: style,
  });
  console.log(JSON.stringify({ style, shortsPath, youtubePath }));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
