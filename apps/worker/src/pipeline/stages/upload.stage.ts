import { PipelineStage } from "./types";
import { PipelineContext } from "../context";
import { uploadToYouTube } from "../../lib/youtube";
import { supabase } from "@reelforge/db";

export const UploadStage: PipelineStage = {
  name: "completed",
  async execute(ctx: PipelineContext) {
    if (!ctx.script) throw new Error("No script available for upload stage");

    let ytShortsUrl = "";
    let ytYoutubeUrl = "";

    try {
      if (ctx.physicalShortsPath && ctx.physicalYoutubePath) {
        const shorts = await uploadToYouTube(
          ctx.userId,
          ctx.physicalShortsPath,
          ctx.script.seo_title,
          ctx.script.seo_description,
          ctx.script.seo_tags,
          true,
          ctx.language,
        );
        ytShortsUrl = shorts.url;

        const yt = await uploadToYouTube(
          ctx.userId,
          ctx.physicalYoutubePath,
          ctx.script.seo_title,
          ctx.script.seo_description,
          ctx.script.seo_tags,
          false,
          ctx.language,
        );
        ytYoutubeUrl = yt.url;
      }
    } catch (e: any) {
      console.log("[Upload] YouTube upload skipped or failed: " + e.message);
    }

    await supabase
      .from("video_jobs")
      .update({ 
        status: "completed", 
        shorts_url: ctx.shortsPath, 
        youtube_url: ytYoutubeUrl || ctx.youtubePath, 
        updated_at: new Date().toISOString() 
      })
      .eq("id", ctx.jobId);

    await supabase.from("published_videos").insert({
      video_job_id: ctx.jobId,
      user_id: ctx.userId,
      url: ytShortsUrl || ctx.shortsPath,
      shorts_url: ctx.shortsPath,
      youtube_url: ytYoutubeUrl || ctx.youtubePath,
      platform: "local",
      view_count: 0,
    });
  }
};
