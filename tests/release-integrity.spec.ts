import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../src/manifest';

describe('release integrity', () => {
  it('declares the same version in package.json and the plugin manifest', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    expect(manifest.version).toBe(pkg.version);
  });

  it('packs only a production build (the host provides no react/jsx-dev-runtime)', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
    // npm pack does not run prepublishOnly; without prepack a dev bundle that imports
    // react/jsx-dev-runtime can ship, and the host cannot load the Wizard UI.
    expect(pkg.scripts.prepack).toBe('pnpm build:prod');
    expect(pkg.scripts['build:prod']).toContain('--production');
  });

  it('ships a studio preset with a semantic template version', () => {
    const preset = JSON.parse(readFileSync('templates/presets/studio/preset.meta.json', 'utf8'));
    expect(preset.name).toBe('studio');
    expect(preset.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
