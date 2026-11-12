export function normalizeInstanceOrigin(value: unknown): string | null;

export function resolvePaperclipUrl(input: {
  configuredUrl?: string;
  instanceOrigin?: unknown;
  hasStoredCredentials: boolean;
}): string;
