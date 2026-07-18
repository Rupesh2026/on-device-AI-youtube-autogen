import { PipelineContext } from "../context";

export interface PipelineStage {
  name: string;
  execute(context: PipelineContext): Promise<void>;
}