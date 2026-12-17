import { EventEmitter } from "events";

export const analysisEvents = new EventEmitter();
analysisEvents.setMaxListeners(100);

export const ANALYSIS_PROGRESS_EVENT = "analysis_progress";

export interface AnalysisProgressPayload {
  jobId: string;
  analysisId?: number | string;
  status: "queued" | "running" | "completed" | "failed";
  stage: "queued" | "fetch" | "lighthouse" | "ai" | "assets" | "completed" | "failed";
  progress: number;
  message: string;
  result?: unknown;
  error?: string;
  statusCode?: number;
}

export function emitAnalysisProgress(payload: AnalysisProgressPayload) {
  analysisEvents.emit(ANALYSIS_PROGRESS_EVENT, payload);
  analysisEvents.emit(`job:${payload.jobId}`, payload);
}
