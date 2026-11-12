import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveEffectiveGates } from './studio-gates.js';
import { buildStudioState, encodeStudioState, restoreStudioState, sha256 } from './studio-state.js';

const NOW = new Date('2026-11-12T12:00:00Z');
const approval = { version: 'v3', approvedBy: 'Op', approvedAt: '2026-11-10', confirmed: true };
const docs = {
  'docs/authority-matrix.md':
    '# Authority matrix\n\nStatus: approved v3\nBudget: 250 USD (operator edit)\n',
  'docs/studio-gates.md': '# Studio gates\n\nGate 1: delegated\n',
};

// Paperclip turns escaped "\\n" into newlines in stored document bodies; the encoding must survive it.
const store = (body) => body.replaceAll('\\n', '\n');
const roundTrip = (state) => restoreStudioState(store(encodeStudioState(state)), NOW);

describe('Studio state export/import', () => {
  it('restores gates, approval evidence and documents exactly after a round trip', () => {
    const gates = resolveEffectiveGates({ gate1: 'delegated', gate2: 'human' }, approval, NOW);
    const state = buildStudioState(gates, {
      ...docs,
      'docs/../escape.md': 'x',
      'agents/ceo/AGENTS.md': 'x',
    });
    assert.deepEqual(Object.keys(state.files), [
      'docs/authority-matrix.md',
      'docs/studio-gates.md',
    ]);
    assert.equal(state.authority.matrixSha256, sha256(docs['docs/authority-matrix.md']));

    const restored = roundTrip(state);
    assert.deepEqual(restored.gates, { gate1: 'delegated', gate2: 'human' });
    assert.deepEqual(restored.authority, {
      version: 'v3',
      approvedBy: 'Op',
      approvedAt: '2026-11-10',
      confirmed: true,
    });
    assert.deepEqual(restored.files, docs);
    assert.deepEqual(restored.warnings, []);
  });

  it('restores human gates when the approved matrix was changed after approval', () => {
    const state = buildStudioState(
      resolveEffectiveGates({ gate1: 'auto', gate2: 'delegated' }, approval, NOW),
      docs,
    );
    const edited = 'Budget: 9999 USD\n';
    state.files['docs/authority-matrix.md'] = { sha256: sha256(edited), content: edited };
    const restored = roundTrip(state);
    assert.deepEqual(restored.gates, { gate1: 'human', gate2: 'human' });
    assert.equal(restored.authority, null);
    assert.equal(restored.files['docs/authority-matrix.md'], edited);
    assert.match(restored.warnings.join('\n'), /does not match the saved authority matrix/);
  });

  it('never restores delegated/auto without complete approval evidence', () => {
    const state = buildStudioState(
      resolveEffectiveGates({ gate1: 'auto', gate2: 'auto' }, approval, NOW),
      docs,
    );
    delete state.authority.approvedBy;
    let restored = roundTrip(state);
    assert.deepEqual(restored.gates, { gate1: 'human', gate2: 'human' });
    assert.match(restored.warnings.join('\n'), /not usable/);

    // Delegated requested but provisioned without approval: still human.
    restored = roundTrip(
      buildStudioState(resolveEffectiveGates({ gate1: 'delegated' }, null, NOW), docs),
    );
    assert.deepEqual(restored.gates, { gate1: 'human', gate2: 'human' });
    assert.equal(restored.authority, null);
  });

  it('drops tampered or unsafe files and rejects unknown formats', () => {
    const state = buildStudioState(resolveEffectiveGates({}, null, NOW), docs);
    state.files['docs/studio-gates.md'].content += 'tampered';
    state.files['../../etc/passwd.md'] = { sha256: sha256('x'), content: 'x' };
    const restored = roundTrip(state);
    assert.deepEqual(Object.keys(restored.files), ['docs/authority-matrix.md']);
    assert.equal(restored.warnings.length, 2);
    assert.equal(restoreStudioState(encodeStudioState({ format: 'other' }), NOW), null);
    assert.equal(restoreStudioState(JSON.stringify(state), NOW), null);
    assert.equal(restoreStudioState('```text\nnot base64 json\n```', NOW), null);
    assert.equal(restoreStudioState(null, NOW), null);
  });
});
