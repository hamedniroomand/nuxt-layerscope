import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';

import { dirname, join } from 'pathe';
import { describe, expect, it } from 'vite-plus/test';

import { ADMIN, SHARED, SHOP, WEB, cartProject } from './fix-project.ts';

const page = readFileSync(new URL('../../docs/guide/coding-tools.md', import.meta.url), 'utf8');

/** The hook script of the docs page, as a reader copies it. */
const script = /^```js \[\.claude\/hooks\/layerscope-check\.mjs\]\n(?<code>.*?)^```$/msu.exec(page)
  ?.groups?.code;

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

/** A project with the installed CLI, which runs the CLI of the source, and the hook script. */
function hookProject(): string {
  const root = realpathSync(cartProject([WEB, SHARED, ADMIN, SHOP]));
  const bin = new URL('../src/bin.ts', import.meta.url).href;
  write(join(root, 'node_modules/nuxt-layerscope/dist/bin.mjs'), `await import('${bin}');\n`);
  return root;
}

function runHook(root: string, file: string): { status: number | null; stderr: string } {
  const hook = join(realpathSync(mkdtempSync(join(tmpdir(), 'layerscope-hook-'))), 'hook.mjs');
  writeFileSync(hook, script ?? '');
  return spawnSync(process.execPath, [hook], {
    input: JSON.stringify({ tool_name: 'Edit', tool_input: { file_path: join(root, file) } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: root },
    encoding: 'utf8',
  });
}

describe('the hook example of the coding assistants page', () => {
  it('gives the findings of the edited file to the assistant with exit 2', () => {
    const root = hookProject();
    const run = runHook(root, 'layers/admin/app/pages/admin.vue');
    expect(run.stderr).toContain('layer-boundary');
    expect(run.status).toBe(2);
  });

  it('is silent for a clean file and for a file that is not a source file', () => {
    const root = hookProject();
    write(join(root, 'layers/admin/app/utils/$(touch ran).ts'), 'export const a = 1;\n');
    expect(runHook(root, 'layers/admin/app/utils/$(touch ran).ts').status).toBe(0);
    expect(runHook(root, 'README.md')).toMatchObject({ status: 0, stderr: '' });
  });
});
