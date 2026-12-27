import { describe, expect, it } from 'vitest';
import { provisionCompanySkills } from '../src/worker';
// @ts-ignore
import { EXTERNAL_SKILL_MARKER } from '../src/logic/external-skills.js';

const MARKER = EXTERNAL_SKILL_MARKER;
const skill = (body: string, files: any[] = []) => ({
  slug: 'systematic-debugging',
  name: 'Systematic Debugging',
  description: 'Use when debugging',
  markdown: `---\nname: systematic-debugging\ndescription: Use when debugging\n---\n\n${body}\n\n${MARKER}\n\nPinned.\n`,
  categories: ['superpowers-engineering'],
  external: true,
  files,
});
const FILES = [
  { path: 'root-cause-tracing.md', content: 'trace v1\n' },
  { path: 'find-polluter.sh', content: '#!/bin/sh\n', executable: true },
];

/** In-memory stand-in for Paperclip's company skill API. */
function host(initial: any[] = []) {
  const skills = new Map<string, any>();
  const writes: string[] = [];
  const log = { creates: 0 };
  for (const s of initial) skills.set(s.id, s);
  const client = {
    async listCompanySkills() {
      return [...skills.values()].map(({ markdown, files, ...summary }) => summary);
    },
    async createCompanySkill(companyId: string, body: any) {
      log.creates += 1;
      const id = `id-${skills.size + 1}`;
      skills.set(id, {
        id,
        companyId,
        key: `company/${companyId}/${body.slug}`,
        slug: body.slug,
        name: body.slug,
        sourceType: 'managed',
        editable: true,
        markdown: body.markdown,
        files: {},
      });
      return { id, key: `company/${companyId}/${body.slug}` };
    },
    async getCompanySkill(_c: string, id: string) {
      return skills.get(id);
    },
    async getCompanySkillFile(_c: string, id: string, path: string) {
      const s = skills.get(id);
      if (path === 'SKILL.md') return { content: s.markdown };
      if (!(path in s.files)) throw Object.assign(new Error('nf'), { status: 404 });
      return s.files[path];
    },
    async updateCompanySkillFile(_c: string, id: string, { path, content, executable }: any) {
      writes.push(path);
      const s = skills.get(id);
      if (path === 'SKILL.md') s.markdown = content;
      else s.files[path] = { content, executable: Boolean(executable) };
      return {};
    },
    async renameCompanySkill() {
      return {};
    },
    async updateCompanySkill() {
      return {};
    },
  };
  return { client, skills, writes, log };
}
const run = (h: any, skills: any[], warnings: string[] = []) =>
  provisionCompanySkills(h.client, 'co', skills, () => {}, {
    continueOnError: true,
    onWarning: (m) => warnings.push(m),
  });

describe('company skill synchronization with support files', () => {
  it('creates a skill with its pinned support files and executable bit', async () => {
    const h = host();
    const keys = await run(h, [skill('v1', FILES)]);
    const stored = [...h.skills.values()][0];
    expect(keys.get('systematic-debugging')).toBe('company/co/systematic-debugging');
    expect(stored.files['root-cause-tracing.md'].content).toBe('trace v1\n');
    expect(stored.files['find-polluter.sh'].executable).toBe(true);
  });

  it('is idempotent: a second identical run writes nothing and creates no duplicate', async () => {
    const h = host();
    await run(h, [skill('v1', FILES)]);
    h.writes.length = 0;
    await run(h, [skill('v1', FILES)]);
    expect(h.writes).toEqual([]);
    expect(h.log.creates).toBe(1);
    expect(h.skills.size).toBe(1);
  });

  it('updates changed content in place: support files first, SKILL.md last, operator files untouched', async () => {
    const h = host();
    await run(h, [skill('v1', FILES)]);
    const stored = [...h.skills.values()][0];
    stored.files['operator-notes.md'] = { content: 'mine\n', executable: false };
    h.writes.length = 0;
    await run(h, [
      skill('v2', [{ path: 'root-cause-tracing.md', content: 'trace v2\n' }, FILES[1]]),
    ]);
    expect(h.writes).toEqual(['root-cause-tracing.md', 'SKILL.md']);
    expect(stored.markdown).toContain('v2');
    expect(stored.files['root-cause-tracing.md'].content).toBe('trace v2\n');
    expect(stored.files['operator-notes.md'].content).toBe('mine\n');
    expect(h.skills.size).toBe(1);
  });

  it('never overwrites an operator-customized skill that lacks the Wizard marker', async () => {
    const custom = {
      id: 'id-9',
      companyId: 'co',
      key: 'company/co/systematic-debugging',
      slug: 'systematic-debugging',
      name: 'systematic-debugging',
      sourceType: 'managed',
      editable: true,
      markdown: '# My own debugging rules\n',
      files: {},
    };
    const h = host([custom]);
    const warnings: string[] = [];
    const keys = await run(h, [skill('v2', FILES)], warnings);
    expect(h.writes).toEqual([]);
    expect(custom.markdown).toBe('# My own debugging rules\n');
    expect(keys.get('systematic-debugging')).toBe('company/co/systematic-debugging');
    expect(warnings.join(' ')).toMatch(/operator-managed/);
    expect(h.log.creates).toBe(0);
  });

  it('keeps read-only or forked skills unchanged', async () => {
    const ro = {
      id: 'id-8',
      companyId: 'co',
      key: 'company/co/systematic-debugging',
      slug: 'systematic-debugging',
      name: 'systematic-debugging',
      sourceType: 'github',
      editable: false,
      markdown: `x ${MARKER}`,
      files: {},
    };
    const h = host([ro]);
    const warnings: string[] = [];
    await run(h, [skill('v2', FILES)], warnings);
    expect(h.writes).toEqual([]);
    expect(warnings.join(' ')).toMatch(/read-only/);
  });

  it('reports a support file the host stored differently instead of claiming success', async () => {
    const h = host();
    const original = h.client.updateCompanySkillFile;
    h.client.updateCompanySkillFile = async (c: string, id: string, f: any) =>
      original(c, id, f.path === 'root-cause-tracing.md' ? { ...f, content: 'corrupted' } : f);
    const warnings: string[] = [];
    await run(h, [skill('v1', FILES)], warnings);
    expect(warnings.join(' ')).toMatch(/Could not reconcile company skill/);
  });
});
