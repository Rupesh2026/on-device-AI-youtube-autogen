import { PipelineContext } from "./context";
import { PipelineStage } from "./stages/types";
import { describeError } from "../lib/error-detail";

export class PipelineRunner {
  private stages: PipelineStage[] = [];

  constructor(stages: PipelineStage[]) {
    this.stages = stages;
  }

  async run(context: PipelineContext) {
    console.log(`[Pipeline] Starting pipeline for job ${context.jobId}`);
    
    for (const stage of this.stages) {
      try {
        console.log(`[Pipeline] Executing stage: ${stage.name}`);
        await stage.execute(context);
      } catch (error: any) {
        const detail = describeError(error);
        console.error(`[Pipeline] Error in stage ${stage.name}: ${detail}`);
        // Re-throw with the enriched detail so the caller (worker/index.ts)
        // persists the *actual* upstream reason to video_jobs.error instead
        // of axios's generic "Request failed with status code 500".
        throw new Error(`[${stage.name}] ${detail}`);
      }
    }
    
    console.log(`[Pipeline] Successfully completed pipeline for job ${context.jobId}`);
  }
}