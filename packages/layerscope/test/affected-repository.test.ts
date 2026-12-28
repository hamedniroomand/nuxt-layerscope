import { realpathSync, rmSync, symlinkSync } from 'node:fs';

import { join } from 'pathe';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vite-plus/test';

import { EXIT_ERROR } from '#src/cli.ts';
import { ProjectSession } from '#src/mcp/session.ts';

import { affected, affectedProject, noRepository, report } from './affected-project.ts';
import type { AffectedProject } from './affected-project.ts';
import { callTool } from './mcp-helpers.ts';
import { write } from './watch-project.ts';

const NOTICE = 'layers/shared/app/composables/useNotice.ts';

let project: AffectedProject;

beforeAll(() => {
  project = affectedProject({ nested: true });
}, 120_000);

afterAll(() => {
  project.close();
});

afterEach(() => {
  vi.restoreAllMocks();
  project.reset();
});

describe('layerscope affected below the git root', () => {
  it('reads the paths of git from the top of the repository', async () => {
    project.write(NOTICE, 'export const useNotice = () => 2;\n');
    const { changed, via } = await report(project.root);
    expect(changed).toEqual(['shared']);
    expect(Object.keys(via).toSorted()).toEqual(['admin', 'root', 'shared', 'shop']);
  });

  it('leaves out another app of the repository', async () => {
    project.write('../other/a.ts', 'export const other = 2;\n');
    const result = await affected(project.root);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('1 changed file not counted');
  });

  it('lists every layer for the lockfile above the Nuxt root', async () => {
    project.write('../../pnpm-lock.yaml', 'lockfileVersion: 10\n');
    const { changed, via } = await report(project.root);
    expect(changed).toEqual([]);
    expect(Object.keys(via)).toHaveLength(5);
  });
});

describe('layerscope affected without a base', () => {
  it('gives the hint of check in a clone without a merge base', async () => {
    project.git('switch', '-q', '-c', 'feature');
    project.write(NOTICE, 'export const useNotice = () => 2;\n');
    project.commit('wip');
    const target = noRepository();
    project.git('clone', '-q', '--no-local', '--single-branch', project.repo, join(target, 'c'));
    const clone = join(target, 'c');
    symlinkSync(
      realpathSync(join(project.root, 'node_modules')),
      join(clone, 'apps/web/node_modules'),
    );
    const git = ['-C', clone];
    project.git(...git, 'checkout', '-q', '--detach');
    project.git(...git, 'branch', '-q', '-D', 'feature');
    project.git(...git, 'remote', 'remove', 'origin');
    const result = await affected(join(clone, 'apps/web'));
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.stderr).toContain('fetch-depth: 0');
    rmSync(target, { recursive: true, force: true });
    project.git('switch', '-q', 'main');
    project.git('branch', '-q', '-D', 'feature');
  });

  it('exits 2 without a git repository and without files', async () => {
    const dir = noRepository();
    write(dir, 'layerscope.config.mjs', 'export default {};\n');
    const result = await affected(dir);
    expect(result.code).toBe(EXIT_ERROR);
    expect(result.stderr).toContain('--changed needs a git repository');
  });
});

describe('the MCP tool affected', () => {
  const session = (): ProjectSession =>
    new ProjectSession({ rootDir: project.root, source: 'auto' });

  it('takes the changes of the working tree without files', async () => {
    project.write(NOTICE, 'export const useNotice = () => 2;\n');
    const result = await callTool('affected', {}, session());
    expect(result.structuredContent).toMatchObject({ changed: ['shared'] });
  });

  it('takes a list of files', async () => {
    const result = await callTool('affected', { files: [NOTICE] }, session());
    expect(result.structuredContent).toMatchObject({ changed: ['shared'] });
    const bad = await callTool('affected', { files: ['nope.ts'] }, session());
    expect(bad.isError).toBe(true);
  });
});
