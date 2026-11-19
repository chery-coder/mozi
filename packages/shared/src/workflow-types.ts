export type WorkflowStageStatus = 'pending' | 'running' | 'completed' | 'failed' | 'skipped' | 'waiting_approval';

export interface WorkflowStage {
  id: string;
  name: string;
  agentRole?: string;
  prompt: string;
  dependsOn?: string[];
  requireApproval?: boolean;
  maxRetries?: number;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description?: string;
  stages: WorkflowStage[];
}

export interface StageExecutionResult {
  stageId: string;
  status: WorkflowStageStatus;
  output?: string;
  error?: string;
  durationMs: number;
  retries: number;
}

export interface WorkflowRunResult {
  workflowId: string;
  status: 'completed' | 'failed' | 'aborted';
  stageResults: Record<string, StageExecutionResult>;
  durationMs: number;
}

export interface SpeculativeCandidate {
  id: string;
  strategyName: string;
  branchName: string;
  prompt: string;
}

export interface SpeculativeRaceResult {
  winnerCandidateId: string;
  winnerBranch: string;
  scores: Record<string, { passRate: number; coverage?: number; comment: string }>;
}
