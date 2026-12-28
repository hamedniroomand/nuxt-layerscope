import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vite-plus/test';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));

/** The files of the tarball. `npm pack --dry-run` lists them, offline and without a build. */
function packedFiles(): string[] {
  const output = execFileSync(
    'npm',
    ['pack', '--dry-run', '--json', '--ignore-scripts', '--offline'],
    // npm is a `.cmd` file on Windows, which needs a shell. Every argument is fixed.
    { cwd: PACKAGE, encoding: 'utf8', shell: process.platform === 'win32' },
  );
  const [pack] = JSON.parse(output) as { files: { path: string }[] }[];
  return pack.files.map(file => file.path);
}

describe('the npm package', () => {
  it('has the agent skill', () => {
    expect(packedFiles()).toContain('skills/nuxt-layerscope/SKILL.md');
  });
});
