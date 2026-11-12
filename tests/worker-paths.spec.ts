import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolveWritableCompaniesDir } from '../src/worker.js';

function eacces(message: string): NodeJS.ErrnoException {
  const error = new Error(message) as NodeJS.ErrnoException;
  error.code = 'EACCES';
  return error;
}

const tmpDirs: string[] = [];
function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wizard-companies-'));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  for (const dir of tmpDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('resolveWritableCompaniesDir', () => {
  it('fails closed without a configured companiesDir and never touches a default instance', () => {
    const mkdir = vi.spyOn(fs, 'mkdirSync');
    expect(() => resolveWritableCompaniesDir({})).toThrow(/Set companiesDir/);
    expect(() => resolveWritableCompaniesDir({ companiesDir: '   ' })).toThrow(/Set companiesDir/);
    expect(mkdir).not.toHaveBeenCalled();
  });

  it('rejects a relative companiesDir', () => {
    expect(() => resolveWritableCompaniesDir({ companiesDir: 'companies' })).toThrow(/absolute/);
  });

  it('fails fast when configured companiesDir is not writable', () => {
    vi.spyOn(fs, 'mkdirSync').mockImplementation(() => {
      throw eacces('permission denied');
    });
    expect(() => resolveWritableCompaniesDir({ companiesDir: '/custom/companies' })).toThrow(
      /Configured companiesDir is not writable/,
    );
  });

  it('keeps two Paperclip instances in separate directories', () => {
    const defaultDir = tempDir();
    const testDir = tempDir();

    vi.stubEnv('PAPERCLIP_PLUGIN_ID', 'install-default-3100');
    expect(resolveWritableCompaniesDir({ companiesDir: defaultDir })).toBe(defaultDir);
    vi.stubEnv('PAPERCLIP_PLUGIN_ID', 'install-test-3200');
    expect(resolveWritableCompaniesDir({ companiesDir: testDir })).toBe(testDir);

    // Each instance keeps using its own directory on later runs.
    expect(resolveWritableCompaniesDir({ companiesDir: testDir })).toBe(testDir);
    vi.stubEnv('PAPERCLIP_PLUGIN_ID', 'install-default-3100');
    expect(resolveWritableCompaniesDir({ companiesDir: defaultDir })).toBe(defaultDir);

    // A second instance pointed at the first instance's directory is refused.
    vi.stubEnv('PAPERCLIP_PLUGIN_ID', 'install-test-3200');
    expect(() => resolveWritableCompaniesDir({ companiesDir: defaultDir })).toThrow(
      /belongs to another Paperclip instance \(Company Wizard install install-default-3100\)/,
    );
    expect(
      JSON.parse(fs.readFileSync(path.join(defaultDir, '.company-wizard-instance.json'), 'utf-8')),
    ).toEqual({ pluginInstallId: 'install-default-3100' });
  });
});
