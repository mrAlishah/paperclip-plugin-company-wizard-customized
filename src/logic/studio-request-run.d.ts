import type { StudioRequestInput } from './studio-request.js';

export interface StudioRequestResult {
  error?: string;
  requestIssueId?: string;
  identifier?: string;
  issueIds?: Record<string, string>;
  createdIssueIds?: string[];
  released?: boolean;
  warnings?: string[];
}

export function runStudioRequest(
  client: any,
  companyId: string,
  input: StudioRequestInput,
  options?: { templateVersion?: string },
): Promise<StudioRequestResult>;
