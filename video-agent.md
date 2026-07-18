# Video Assembly Stage

> This file previously described an aspirational architecture (intro/outro templates, background-music mixing, R2 storage, `apps/worker/src/workers/assembly.ts`). None of that was ever built. Rewritten to describe the actual implementation, including the exact-duration + transitions work added this session.

## Role
Given B-roll clips, narration audio, and an SRT caption file, produce two H.264 MP4s — 9:16 (Shorts) and 16:9 (YouTube) — whose duration matches a user-selected target **exactly**.

## Trigger
`apps/worker/src/pipeline/stages/assembling.stage.ts` — the `AssemblingStage`, fifth stage (`... → CaptionsStage → AssemblingStage → PersistenceStage → UploadStage`). Calls `assembleVideo()` in `apps/worker/src/lib/ffmpeg.ts`, the single exported entry point.

---

## Pre-Assembly Requirements

`AssemblingStage` validates before calling `assembleVideo`:
```ts
if (!ctx.script || !ctx.clipPaths || !ctx.audioPath || !ctx.srtPath || typeof ctx.durationSeconds !== 'number') {
  throw new Error('Missing dependencies for assembling stage');
}
```
`ctx.durationSeconds`/`ctx.transitionType`/`ctx.transitionDurationMs` are resolved once in `apps/worker/src/index.ts`'s job handler (`duration_seconds ?? duration_minutes*60`, defaulting `transition_type` to `'cut'`) and carried on `PipelineContext` for the whole pipeline run.

---

## Assembly Pipeline (exact order, real code)

### Step 0: Probe + plan (new — makes duration exact)
```ts
const sourceDurations = await Promise.all(clipPaths.map(p => getMediaDuration(p))); // ffprobe.ts
const sceneDurationHints = clipPaths.map((_, i) => scenes[i]?.duration ?? 0);
const plan = computeClipTrims(sourceDurations, sceneDurationHints, targetDurationSeconds, transitionSeconds);
// plan.trims[i]      — seconds to trim clip i to
// plan.padSeconds    — extra tpad seconds needed on the LAST clip if total B-roll < target
```
`computeClipTrims` (pure function, exported, unit-tested in `apps/worker/src/__tests__/ffmpeg-trim.test.ts`) proportionally weights each clip's trim by its scene's `duration` hint, clamps to the clip's real probed length, redistributes any shortfall across clips with slack, and reports how much padding the last clip needs if the B-roll genuinely runs short. It accounts for transition overlap up front: `effectiveContentSeconds = target + (n-1)*transitionSeconds`, so trims always sum to exactly enough content to produce the target duration *after* transitions eat into it.

### Step 1: Per-clip trim/scale (`processClip`, called once per clip per format)
```
ffmpeg -y -t <trim> -i <input>
  -t <trim+pad>
  -vf "scale=W:H:force_original_aspect_ratio=increase,crop=W:H,fps=30,setpts=PTS-STARTPTS[,tpad=stop_mode=clone:stop_duration=<pad>]"
  -an -r 30 -c:v libx264 -preset ultrafast -crf 28
  <output>
```
- Input-side `-t` trims from the clip's start (no `-ss` offset — always trims from 0).
- `tpad` (only on the last clip, only if `padSeconds > 0`) freeze-extends the final frame when there isn't enough B-roll to reach the target duration.
- Output-side `-t` re-caps the (possibly tpad-extended) result so it isn't accidentally re-clipped.
- All numeric durations are formatted with `.toFixed(3)` — raw `String()` can emit scientific notation (e.g. `1.77e-15` from floating-point arithmetic upstream) which ffmpeg's duration parser rejects outright. This was a real bug caught by the integration test.

### Step 2: Concat — two paths depending on transition type

**`cut` (default)** — unchanged from the original implementation, stream-copy, zero re-encode:
```
ffmpeg -y -f concat -safe 0 -i concat_list.txt -c copy <output>
```

**`crossfade` / `slide`** — new: `xfade` filter_complex chain (`buildXfadeFilterGraph()`, pure function, unit-tested with exact string assertions):
```
ffmpeg -y -i clip0 -i clip1 -i clip2 ...
  -filter_complex "[0:v][1:v]xfade=transition=fade:duration=0.3:offset=9.7[x1];[x1][2:v]xfade=transition=fade:duration=0.3:offset=...[vout]"
  -map "[vout]" -r 30 -c:v libx264 -preset ultrafast -crf 28
  <output>
```
`crossfade` maps to xfade's `fade` transition; `slide` maps to `slideleft` (one representative direction — the schema only has a single `slide` value today). Offsets accumulate so each merge consumes exactly `transitionSeconds` of overlap, matching what `computeClipTrims` budgeted for — the final duration is provably `sum(trims) - (n-1)*transitionSeconds`.

**Audio is not part of this step at all.** Every B-roll clip has its audio stripped in Step 1 (`-an`) — there is nothing to crossfade on the audio side. No `acrossfade` anywhere. Narration is a single full-length track, muxed once in Step 3.

### Step 3: Final pass (`finalPass`) — audio mux + captions + hard duration cap
```
ffmpeg -y -i <concat_or_xfade_video> -i <narration.mp3>
  -vf "ass=captions.ass"
  -af "apad=whole_dur=<target>"
  -map 0:v -map 1:a
  -c:v libx264 -preset fast -crf 22
  -c:a aac -b:a 192k
  -t <target>
  -movflags +faststart
  <output>
```
Run with `cwd=tempDir` so the ASS filename can be a bare relative path (avoids Windows drive-letter colon escaping inside the filter graph).

`-t <target>` (replacing the old `-shortest`, which only ever trimmed to whichever stream was shorter and never guaranteed a floor) + `apad=whole_dur=<target>` (pads narration with silence if TTS ran short) together guarantee the container is **exactly** `target` seconds regardless of whether the video or narration were longer or shorter. **Deliberate, accepted tradeoff**: narration longer than the target gets cut off at the boundary — extending the video to match an overrun narration would defeat the entire point of an exact-duration Shorts feature.

Run twice (once per format), reusing the same `captions.ass` and `narration.mp3`.

---

## Output Specs (unchanged from before, still enforced)

| | Shorts | YouTube |
|---|---|---|
| Resolution | 1080×1920 | 1920×1080 |
| FPS | 30 (constant, forced both via `fps=30` filter and `-r 30`) | 30 |
| Video codec | H.264 (`libx264`) | H.264 |
| Audio codec | AAC 192kbps | AAC 192kbps |
| Container flag | `-movflags +faststart` | `-movflags +faststart` |
| Duration | **exact match to target**, verified via `ffprobe` | same |

---

## Testing (real, exists — this was previously untested entirely)

- `apps/worker/src/__tests__/ffmpeg-trim.test.ts` — `computeClipTrims` (proportional allocation, clamping, redistribution, padding, single-clip, fallback-to-equal-weighting) and `buildXfadeFilterGraph` (exact filter strings for 2/3/4-clip chains) — pure functions, no ffmpeg spawned, fast.
- `apps/worker/src/__tests__/ffmpeg.integration.test.ts` (`pnpm test:integration`, separate `vitest.integration.config.ts` so the default `pnpm test` stays hermetic) — generates real tiny synthetic clips via `ffmpeg -f lavfi -i color=...`, runs `assembleVideo` for real, and asserts actual output duration via a new `apps/worker/src/lib/ffprobe.ts` helper (`getMediaDuration()`) is within ±0.15s of target, for both `cut` and `crossfade`. This test caught the scientific-notation `tpad` bug above.
- Manually verified twice against live local services (30s crossfade, 15s slide) through the real UI-equivalent API → Realtime → BullMQ → worker path — `ffprobe` confirmed `duration=30.000000` / `duration=15.000000` exactly.

## Common FFmpeg Errors and Fixes (real, encountered)

| Error | Cause | Fix |
|---|---|---|
| `Unable to parse "stop_duration" option value "1.77e-15e..."` | Floating-point residue formatted with raw `String()` instead of fixed decimal | Always `.toFixed(3)` numeric ffmpeg args |
| `Missing dependencies for assembling stage` | `ctx.durationSeconds` (or clipPaths/audioPath/srtPath) not set — check the worker's job handler actually populated `PipelineContext` | Verify `apps/worker/src/index.ts` destructures and resolves `duration_seconds`/`duration_minutes` before building `context` |
| Output shorter than expected | `-shortest` era only — no longer applicable now that `finalPass` uses a hard `-t` cap | N/A, fixed |
