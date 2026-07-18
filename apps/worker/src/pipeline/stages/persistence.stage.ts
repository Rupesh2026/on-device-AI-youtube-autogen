import { PipelineStage } from "./types";
import { PipelineContext } from "../context";
import fs from "fs/promises";
import path from "path";
import { supabase } from "@reelforge/db";

const VIDEO_DIR = process.env.VIDEO_OUTPUT_DIR || (process.platform === "win32" ? "C:/reelforge/videos" : "/var/reelforge/videos");

export const PersistenceStage: PipelineStage = {
  name: "uploading",
  async execute(ctx: PipelineContext) {
    if (!ctx.shortsPath || !ctx.youtubePath) throw new Error("No assembled videos to persist");

    await supabase
      .from("video_jobs")
      .update({ status: "uploading", updated_at: new Date().toISOString() })
      .eq("id", ctx.jobId);

    const videoJobDir = path.join(VIDEO_DIR, ctx.jobId);
    await fs.mkdir(videoJobDir, { recursive: true });
    
    const localShortsPath = path.join(videoJobDir, "shorts.mp4");
    const localYoutubePath = path.join(videoJobDir, "youtube.mp4");
    
    await fs.copyFile(ctx.shortsPath, localShortsPath);
    await fs.copyFile(ctx.youtubePath, localYoutubePath);

    // Store physical paths for the upload stage, while updating the public URLs
    ctx.physicalShortsPath = localShortsPath;
    ctx.physicalYoutubePath = localYoutubePath;
    ctx.shortsPath = `/api/videos/${ctx.jobId}/shorts.mp4`;
    ctx.youtubePath = `/api/videos/${ctx.jobId}/youtube.mp4`;
  }
};
