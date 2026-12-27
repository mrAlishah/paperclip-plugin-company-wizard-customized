export const STUDIO_REQUEST_DOCUMENT_KEY: 'studio-request';
export const WORKFLOWS: readonly ['new_idea', 'existing_repo', 'existing_source'];
export const DEPTHS: readonly ['lean', 'standard', 'comprehensive'];
export const DELIVERY_SCOPES: readonly ['discovery', 'prototype', 'build'];
export const GATE_MODES: readonly ['human', 'delegated', 'auto'];

export type IssueKey = 'request' | 'discovery' | 'gate1' | 'prototype' | 'gate2' | 'delivery';

export interface StudioRequestInput {
  title: string;
  brief?: string;
  workflow: string;
  depth: string;
  deliveryScope?: string;
  gate1Applies?: boolean;
  gate1Mode?: string;
  gate2Mode?: string;
  projectId?: string;
  requestKey: string;
  templateVersion?: string;
}

export interface StudioTeam {
  ceoAgentId: string;
  boardUserId: string;
  roleAgentIds: Record<string, string>;
}

export interface IssueSpec {
  key: IssueKey;
  title: string;
  description: string;
  parentKey: IssueKey | null;
  assigneeAgentId: string | null;
  blockedByKeys: IssueKey[];
  executionPolicy: Record<string, unknown> | null;
  expectedApproval: { type: 'user'; id: string } | null;
  projectId: string | null;
}

export function studioIssueMarker(requestKey: string, issueKey: string): string;

export function buildStudioRequestPlan(
  input: StudioRequestInput,
  team: StudioTeam,
):
  | { issues: IssueSpec[]; document: { key: 'studio-request'; title: string; body: string } }
  | { error: string };

export const independentReviewPolicy: (reviewerAgentId: string) => Record<string, unknown>;
export function hasIndependentReviewStage(
  policy: unknown,
  reviewerAgentId: string | null | undefined,
): boolean;
