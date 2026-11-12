import { describe, expect, it, vi } from 'vitest';
import { writeIssueDocument } from '../src/worker.js';

const conflict = () => Object.assign(new Error('409'), { status: 409 });
const doc = { title: 'Decision Log', format: 'markdown', body: 'new body' };

function fakeClient(existing?: { body: string; title: string; latestRevisionId: string }) {
  return {
    putIssueDocument: vi.fn(async (_issue: string, _key: string, input: any) => {
      if (existing && input.baseRevisionId !== existing.latestRevisionId) throw conflict();
    }),
    getIssueDocument: vi.fn(async () => existing),
  };
}

describe('writeIssueDocument (re-run on hosts that require baseRevisionId)', () => {
  it('creates an absent document', async () => {
    const client = fakeClient();
    expect(await writeIssueDocument(client, 'i1', 'decision-log', doc)).toBe(true);
    expect(client.putIssueDocument).toHaveBeenCalledWith('i1', 'decision-log', {
      ...doc,
      baseRevisionId: null,
    });
  });

  it('keeps an existing agent-maintained document untouched', async () => {
    const client = fakeClient({ body: 'CEO decisions', title: 'Decision Log', latestRevisionId: 'r1' });
    expect(
      await writeIssueDocument(client, 'i1', 'decision-log', doc, { keepExisting: true }),
    ).toBe(false);
    expect(client.putIssueDocument).toHaveBeenCalledOnce();
    expect(client.getIssueDocument).not.toHaveBeenCalled();
  });

  it('updates an existing document against its current revision', async () => {
    const client = fakeClient({ body: 'old', title: 'Decision Log', latestRevisionId: 'r7' });
    expect(await writeIssueDocument(client, 'i1', 'company-wizard-manifest', doc)).toBe(true);
    expect(client.putIssueDocument).toHaveBeenLastCalledWith('i1', 'company-wizard-manifest', {
      ...doc,
      baseRevisionId: 'r7',
    });
  });

  it('skips an identical update and rethrows other errors', async () => {
    const same = fakeClient({ ...doc, latestRevisionId: 'r2' });
    expect(await writeIssueDocument(same, 'i1', 'k', doc)).toBe(false);
    expect(same.putIssueDocument).toHaveBeenCalledOnce();
    const broken = {
      putIssueDocument: vi.fn(async () => {
        throw Object.assign(new Error('boom'), { status: 500 });
      }),
      getIssueDocument: vi.fn(),
    };
    await expect(writeIssueDocument(broken, 'i1', 'k', doc)).rejects.toThrow('boom');
  });
});
