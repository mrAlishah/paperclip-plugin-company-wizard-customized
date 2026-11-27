import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../src/manifest';

describe('release integrity', () => {
  it('declares the same version in package.json and the plugin manifest', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(manifest.version).toBe(pkg.version);
  });

  it('ships a studio preset with a semantic template version', () => {
    const preset = JSON.parse(readFileSync('templates/presets/studio/preset.meta.json', 'utf8'));
    expect(preset.name).toBe('studio');
    expect(preset.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
