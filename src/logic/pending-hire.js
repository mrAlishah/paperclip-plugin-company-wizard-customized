/**
 * Paperclip freezes the configuration of a hire that still awaits board approval
 * (HTTP 409, code `pending_approval_agent_config_frozen`). Such an agent already
 * carries the complete instruction bundle submitted with its hire request, so a
 * later "update existing company" run can skip syncing it instead of aborting.
 */
export function isPendingConfigFrozenError(err) {
  const text = err instanceof Error ? `${err.message} ${err.cause ?? ''}` : String(err ?? '');
  return text.includes('pending_approval_agent_config_frozen');
}
