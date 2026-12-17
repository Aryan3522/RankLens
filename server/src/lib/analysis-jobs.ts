import { v4 as uuid } from "uuid";
import { emitAnalysisProgress, type AnalysisProgressPayload } from "./analysis-events.js";

export interface AnalysisJobState {
  jobId: string;
  userId: string | null;
  url: string;
  type: string;
  status: "queued" | "running" | "completed" | "failed";
  stage: AnalysisProgressPayload["stage"];
  progress: number;
  message: string;
  result?: any;
  error?: string;
  statusCode?: number;
  createdAtMs: number;
  updatedAtMs: number;
}

const JOB_TTL_MS = 15 * 60 * 1000;
const jobs = new Map<string, AnalysisJobState>();

const jobCleanup = setInterval(() => {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [id, job] of jobs.entries()) {
    if (
      (job.status === "completed" || job.status === "failed") &&
      job.updatedAtMs < cutoff
    ) {
      jobs.delete(id);
    }
  }
}, 5 * 60 * 1000);
jobCleanup.unref();

export function createAnalysisJob(params: {
  userId: string | null;
  url: string;
  type: string;
}): AnalysisJobState {
  const now = Date.now();
  const job: AnalysisJobState = {
    jobId: uuid(),
    userId: params.userId,
    url: params.url,
    type: params.type,
    status: "queued",
    stage: "queued",
    progress: 5,
    message: "Queued for analysis",
    createdAtMs: now,
    updatedAtMs: now,
  };
  jobs.set(job.jobId, job);
  return job;
}

export function getAnalysisJob(jobId: string): AnalysisJobState | undefined {
  return jobs.get(jobId);
}

export function updateAnalysisJobProgress(
  jobId: string,
  stage: AnalysisProgressPayload["stage"],
  progress: number,
  message: string,
) {
  const job = jobs.get(jobId);
  if (!job) return;
  job.status = "running";
  job.stage = stage;
  job.progress = progress;
  job.message = message;
  job.updatedAtMs = Date.now();
  emitAnalysisProgress({
    jobId,
    status: "running",
    stage,
    progress,
    message,
  });
}

export function completeAnalysisJob(jobId: string, result: any) {
  const job = jobs.get(jobId);
  if (!job) return;
  job.status = "completed";
  job.stage = "completed";
  job.progress = 100;
  job.message = "Analysis complete";
  job.result = result;
  job.updatedAtMs = Date.now();
  emitAnalysisProgress({
    jobId,
    analysisId: result?.id,
    status: "completed",
    stage: "completed",
    progress: 100,
    message: "Analysis complete",
    result,
  });
}

export function failAnalysisJob(jobId: string, error: string, statusCode = 500) {
  const job = jobs.get(jobId);
  if (!job) return;
  job.status = "failed";
  job.stage = "failed";
  job.message = error;
  job.error = error;
  job.statusCode = statusCode;
  job.updatedAtMs = Date.now();
  emitAnalysisProgress({
    jobId,
    status: "failed",
    stage: "failed",
    progress: job.progress,
    message: error,
    error,
    statusCode,
  });
}
