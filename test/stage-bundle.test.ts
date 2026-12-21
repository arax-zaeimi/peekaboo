import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

describe('phone baby screen page', () => {
  it('is built from the current baby screen code (run npm run build:stage if this fails)', () => {
    expect(() => execFileSync(process.execPath, ['scripts/build-stage.mjs', '--check'], { stdio: 'pipe' })).not.toThrow();
  });
});
