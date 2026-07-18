import { PipelineStage } from "./types";
import { PipelineContext } from "../context";
import { fetchBroll } from "../../lib/pexels";
import path from "path";
import { supabase } from "@reelforge/db";

export const BrollStage: PipelineStage = {
  name: "fetching_broll",
  async execute(ctx: PipelineContext) {
    if (!ctx.script) throw new Error("No script available for B-roll stage");

    await supabase
      .from("video_jobs")
      .update({ status: "fetching_broll", updated_at: new Date().toISOString() })
      .eq("id", ctx.jobId);

    const clipPaths = await fetchBroll(
      ctx.jobId, 
      ctx.script.scenes, 
      path.join(ctx.jobDir, "broll"), 
      ctx.topic
    );

    ctx.clipPaths = clipPaths;
  }
};
