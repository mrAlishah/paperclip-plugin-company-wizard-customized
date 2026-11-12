import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeInstanceOrigin, resolvePaperclipUrl } from './paperclip-url.js';

describe('resolvePaperclipUrl', () => {
  it('uses the invoking UI origin on any port and never defaults to 3100', () => {
    for (const origin of ['http://localhost:3100', 'http://127.0.0.1:3200', 'https://pc.example']) {
      assert.equal(
        resolvePaperclipUrl({ instanceOrigin: origin, hasStoredCredentials: false }),
        origin,
      );
    }
    assert.throws(() => resolvePaperclipUrl({ hasStoredCredentials: false }), /paperclipUrl/);
  });

  it('prefers configuration and requires it for stored credentials', () => {
    assert.equal(
      resolvePaperclipUrl({
        configuredUrl: 'http://127.0.0.1:3200',
        instanceOrigin: 'http://localhost:3100',
        hasStoredCredentials: true,
      }),
      'http://127.0.0.1:3200',
    );
    assert.throws(
      () =>
        resolvePaperclipUrl({
          instanceOrigin: 'http://127.0.0.1:3200',
          hasStoredCredentials: true,
        }),
      /stored login credentials/,
    );
  });

  it('accepts only exact https or loopback-http origins', () => {
    for (const bad of [
      'http://remote.test',
      'https://pc.example/path',
      'https://u:p@pc.example',
      'x',
      7,
    ]) {
      assert.equal(normalizeInstanceOrigin(bad), null, String(bad));
    }
  });
});
