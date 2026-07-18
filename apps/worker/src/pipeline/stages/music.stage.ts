import { PipelineStage } from "./types";
import { PipelineContext } from "../context";
import { selectMusicTrack, MUSIC_DIR } from "../../lib/music";
import { supabase } from "@reelforge/db";

export const MusicStage: PipelineStage = {
  name: "fetching_music",
  async execute(ctx: PipelineContext) {
    if (!ctx.musicEnabled) return; // opt-in, off by default — skip entirely

    if (!ctx.script) throw new Error("No script available for music stage");

    await supabase
      .from("video_jobs")
      .update({ status: "fetching_music", updated_at: new Date().toISOString() })
      .eq("id", ctx.jobId);

    // selectMusicTrack never throws — a missing/empty track pool just skips
    // music for this job rather than failing the whole pipeline.
    const musicPath = await selectMusicTrack(ctx.script.scenes, MUSIC_DIR);
    ctx.musicPath = musicPath ?? undefined;
  }
};
