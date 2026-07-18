import { PipelineStage } from "./types";
import { PipelineContext } from "../context";
import { assembleVideo } from "../../lib/ffmpeg";
import { supabase } from "@reelforge/db";

export const AssemblingStage: PipelineStage = {
  name: "assembling",
  async execute(ctx: PipelineContext) {
    if (!ctx.script || !ctx.clipPaths || !ctx.audioPath || !ctx.srtPath || typeof ctx.durationSeconds !== "number") {
      throw new Error("Missing dependencies for assembling stage");
    }

    await supabase
      .from("video_jobs")
      .update({ status: "assembling", updated_at: new Date().toISOString() })
      .eq("id", ctx.jobId);

    const { shortsPath, youtubePath } = await assembleVideo({
      jobId: ctx.jobId,
      clipPaths: ctx.clipPaths,
      scenes: ctx.script.scenes,
      audioPath: ctx.audioPath,
      srtPath: ctx.srtPath,
      tempDir: ctx.jobDir,
      targetDurationSeconds: ctx.durationSeconds,
      transitionType: ctx.transitionType,
      transitionDurationMs: ctx.transitionDurationMs,
      captionStyle: ctx.captionStyle,
      musicPath: ctx.musicPath,
    });

    ctx.shortsPath = shortsPath;
    ctx.youtubePath = youtubePath;
  }
};
