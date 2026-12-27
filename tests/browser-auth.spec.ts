import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestHarness } from '@paperclipai/plugin-sdk/testing';
// @ts-ignore — plain JS module
import { PaperclipClient } from '../src/api/client.js';
import manifest from '../src/manifest.js';
import plugin from '../src/worker.js';

const actor = (userId = 'board-a') => ({
  actor: { type: 'user', userId, agentId: null, runId: null, companyId: 'company-a' },
  companyId: 'company-a',
});
const auth = (token = 'test-board-token-a') => ({ origin: 'https://paperclip.test', token });
async function handlers(config = {}) {
  const harness = createTestHarness({ manifest, capabilities: manifest.capabilities, config });
  const register = vi.spyOn(harness.ctx.actions, 'register');
  await plugin.definition.setup(harness.ctx);
  return Object.fromEntries(register.mock.calls) as Record<string, Function>;
}
afterEach(() => vi.restoreAllMocks());
beforeEach(() => {
  vi.spyOn(PaperclipClient.prototype, '_fetch').mockResolvedValue({ revoked: true });
});

describe('action-scoped browser board authorization', () => {
  it('validates credential-free settings without trying a password sign-in', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 401 }));
    vi.stubGlobal('fetch', fetcher);
    try {
      // No configured URL: nothing to probe; actions use the invoking UI origin.
      expect(await plugin.definition.onValidateConfig!({})).toMatchObject({ ok: true });
      expect(fetcher).not.toHaveBeenCalled();
      expect(
        await plugin.definition.onValidateConfig!({ paperclipUrl: 'http://127.0.0.1:3200' }),
      ).toMatchObject({ ok: true });
      expect(fetcher).toHaveBeenCalledWith('http://127.0.0.1:3200/api/companies', {
        redirect: 'error',
      });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('returns only non-secret connection options', async () => {
    const actions = await handlers({
      paperclipEmail: 'user',
      paperclipPassword: 'private-password',
    });
    expect(await actions['auth-options']({})).toEqual({ mode: 'legacy', paperclipUrl: null });
  });

  it('refuses every action when an agent is the caller', async () => {
    // The worker acts with operator rights, so an agent could approve its own hires here.
    const connect = vi.spyOn(PaperclipClient.prototype, 'connect');
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    try {
      const actions = await handlers({ paperclipUrl: 'https://paperclip.test' });
      expect(Object.keys(actions)).toEqual(
        expect.arrayContaining(['approve-pending-hires', 'studio-release-delivery', 'ai-chat']),
      );
      const agent = { type: 'agent', userId: null, agentId: 'agent-a', runId: 'run-a' };
      for (const [key, action] of Object.entries(actions))
        for (const params of [{}, { credentials: auth() }, { instanceOrigin: auth().origin }])
          expect(await action(params, { actor: agent, companyId: 'company-a' }), key).toEqual({
            error: expect.stringContaining('only for the operator'),
          });
      expect(connect).not.toHaveBeenCalled();
      expect(fetcher).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([
    { browser: null, context: actor() },
    { browser: auth(), context: undefined },
    { browser: auth(), context: { actor: { type: 'agent', userId: 'board-a' } } },
    { browser: { ...auth(), origin: 'http://remote.test' }, context: actor() },
    { browser: { ...auth(), origin: 'https://paperclip.test/path' }, context: actor() },
    { browser: { ...auth(), origin: 'https://user:pass@paperclip.test' }, context: actor() },
  ])(
    'rejects invalid or untrusted browser auth before network calls: %j',
    async ({ browser, context }) => {
      const connect = vi.spyOn(PaperclipClient.prototype, 'connect');
      const actions = await handlers();
      expect(await actions['list-companies']({ credentials: browser }, context)).toHaveProperty(
        'error',
      );
      expect(connect).not.toHaveBeenCalled();
    },
  );

  it('does not send a browser key to a configured remote instance', async () => {
    const connect = vi.spyOn(PaperclipClient.prototype, 'connect');
    const actions = await handlers({ paperclipUrl: 'https://other.test' });
    expect(await actions['check-auth']({ credentials: auth() }, actor())).toHaveProperty('error');
    expect(connect).not.toHaveBeenCalled();
  });

  it('rejects a token belonging to another user, without using legacy credentials', async () => {
    vi.spyOn(PaperclipClient.prototype, 'connect').mockImplementation(async function (this: any) {
      this.boardUserId = 'board-b';
    });
    const list = vi.spyOn(PaperclipClient.prototype, 'listCompanies');
    const actions = await handlers({
      paperclipEmail: 'legacy-user',
      paperclipPassword: 'legacy-password',
    });
    expect(await actions['list-companies']({ credentials: auth() }, actor())).toHaveProperty(
      'error',
    );
    expect(list).not.toHaveBeenCalled();
  });

  it('isolates overlapping users and does not retain browser credentials for later actions', async () => {
    const connect = vi
      .spyOn(PaperclipClient.prototype, 'connect')
      .mockImplementation(async function (this: any) {
        this.boardUserId = this.credentials.token === 'token-b' ? 'board-b' : 'board-a';
        await new Promise((resolve) => setTimeout(resolve, 5));
      });
    vi.spyOn(PaperclipClient.prototype, 'ping').mockResolvedValue(false);
    vi.spyOn(PaperclipClient.prototype, 'listCompanies').mockImplementation(async function (
      this: any,
    ) {
      return [{ id: this.boardUserId, name: this.boardUserId }];
    });
    const actions = await handlers();
    const [a, b] = await Promise.all([
      actions['list-companies']({ credentials: auth() }, actor()),
      actions['list-companies']({ credentials: auth('token-b') }, actor('board-b')),
    ]);
    expect(a.companies[0].id).toBe('board-a');
    expect(b.companies[0].id).toBe('board-b');
    await actions['check-auth']({ instanceOrigin: 'https://paperclip.test' }, actor());
    expect(connect.mock.instances[2].credentials).not.toHaveProperty('token');
  });

  it('uses the browser credential without a password or a shared session', async () => {
    const connect = vi
      .spyOn(PaperclipClient.prototype, 'connect')
      .mockImplementation(async function (this: any) {
        this.boardUserId = 'board-a';
      });
    const list = vi.spyOn(PaperclipClient.prototype, 'listCompanies').mockResolvedValue([]);
    const actions = await handlers();
    const result = await actions['list-companies']({ credentials: auth() }, actor());
    expect(result).not.toHaveProperty('error');
    expect(connect.mock.instances[0]).toMatchObject({
      baseUrl: 'https://paperclip.test',
      credentials: { token: 'test-board-token-a' },
    });
    expect(list).toHaveBeenCalledOnce();
    expect(PaperclipClient.prototype._fetch).toHaveBeenCalledWith('/api/cli-auth/revoke-current', {
      method: 'POST',
      body: '{}',
      signal: expect.any(AbortSignal),
    });
  });
});

describe('Paperclip instance URL', () => {
  // Records the base URL each Paperclip call really used (the session cache may skip connect).
  const used: string[] = [];
  const connected = () => {
    used.length = 0;
    vi.spyOn(PaperclipClient.prototype, 'listCompanies').mockImplementation(async function (
      this: any,
    ) {
      used.push(this.baseUrl);
      return [];
    });
    return vi
      .spyOn(PaperclipClient.prototype, 'connect')
      .mockImplementation(async function (this: any) {
        this.boardUserId = 'board-a';
      });
  };

  it.each(['http://localhost:3100', 'http://127.0.0.1:3200'])(
    'targets the instance whose UI invoked the action (%s)',
    async (origin) => {
      const connect = connected();
      const actions = await handlers();
      expect(await actions['list-companies']({ instanceOrigin: origin }, actor())).not.toHaveProperty(
        'error',
      );
      expect(used).toEqual([origin]);
    },
  );

  it('sends a 3200 browser key only to 3200, never to a 3100 default', async () => {
    const connect = connected();
    const actions = await handlers();
    await actions['list-companies'](
      { credentials: { origin: 'http://127.0.0.1:3200', token: 'key-3200' } },
      actor(),
    );
    expect(used).toEqual(['http://127.0.0.1:3200']);
  });

  it('prefers a configured paperclipUrl over the UI origin', async () => {
    const connect = connected();
    const actions = await handlers({ paperclipUrl: 'http://127.0.0.1:3200' });
    await actions['list-companies']({ instanceOrigin: 'http://localhost:3100' }, actor());
    expect(used).toEqual(['http://127.0.0.1:3200']);
  });

  it.each([
    { name: 'no origin and no configured URL', config: {}, params: {} },
    { name: 'an untrusted origin', config: {}, params: { instanceOrigin: 'http://remote.test' } },
    {
      name: 'stored credentials without a configured URL',
      config: { paperclipEmail: 'user', paperclipPassword: 'secret' },
      params: { instanceOrigin: 'http://127.0.0.1:3200' },
    },
  ])('fails visibly instead of guessing with $name', async ({ config, params }) => {
    const connect = connected();
    const actions = await handlers(config);
    const result = await actions['check-auth'](params, actor());
    expect(JSON.stringify(result)).toMatch(/paperclipUrl/);
    expect(connect).not.toHaveBeenCalled();
  });

  it('refuses an instance that does not run this plugin install', async () => {
    vi.stubEnv('PAPERCLIP_PLUGIN_ID', 'install-3200');
    try {
      const connect = connected();
      vi.mocked(PaperclipClient.prototype._fetch).mockImplementation(async function (
        this: any,
        path: string,
      ) {
        if (path === '/api/plugins/install-3200' && this.baseUrl !== 'http://127.0.0.1:3200') {
          throw Object.assign(new Error('not found'), { status: 404 });
        }
        return {};
      });
      const actions = await handlers({ paperclipUrl: 'http://localhost:3100' });
      const wrong = await actions['list-companies']({}, actor());
      expect(JSON.stringify(wrong)).toMatch(/not the one running this Company Wizard/);
      expect(used).toEqual([]);

      const right = await (
        await handlers()
      )['list-companies']({ instanceOrigin: 'http://127.0.0.1:3200' }, actor());
      expect(right).not.toHaveProperty('error');
      expect(used).toEqual(['http://127.0.0.1:3200']);
      expect(connect.mock.instances.map((c: any) => c.baseUrl)).toContain('http://localhost:3100');
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
