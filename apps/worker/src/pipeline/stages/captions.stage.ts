import { PipelineStage } from "./types";
import { PipelineContext } from "../context";
import { generateCaptions, saveCaptionsSrt } from "../../lib/captions";
import path from "path";
import { supabase } from "@reelforge/db";

export const CaptionsStage: PipelineStage = {
  name: "captions",
  async execute(ctx: PipelineContext) {
    if (!ctx.audioPath) throw new Error("No audio path available for captions stage");

    await supabase
      .from("video_jobs")
      .update({ status: "captions", updated_at: new Date().toISOString() })
      .eq("id", ctx.jobId);

    const captionsSrt = await generateCaptions(ctx.audioPath);
    const srtPath = path.join(ctx.jobDir, "captions.srt");
    await saveCaptionsSrt(captionsSrt, srtPath);

    ctx.srtPath = srtPath;

    await supabase
      .from("video_jobs")
      .update({ captions_srt: captionsSrt, updated_at: new Date().toISOString() })
      .eq("id", ctx.jobId);
  }
};
