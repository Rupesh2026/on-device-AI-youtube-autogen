import { PipelineStage } from "./types";
import { PipelineContext } from "../context";
import { generateScript } from "../../jobs/script";
import { supabase } from "@reelforge/db";

export const ScriptingStage: PipelineStage = {
  name: "scripting",
  async execute(ctx: PipelineContext) {
    const script = await generateScript(
      ctx.topic,
      "Create a gripping hook based on the topic",
      "Viral and educational",
      "Subscribe for more!",
      ctx.durationSeconds,
    );
    
    ctx.script = script;

    await supabase
      .from("video_jobs")
      .update({ status: "scripting", script_json: script, updated_at: new Date().toISOString() })
      .eq("id", ctx.jobId);
  }
};
