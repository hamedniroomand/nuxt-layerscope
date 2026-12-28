/** A Nuxt project with layers in its own git repository, for the tests of `affected`. */
import { renameSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { join } from 'pathe';
import { expect } from 'vite-plus/test';

import type { AffectedReport } from '#src/affected/index.ts';
import { EXIT_CLEAN } from '#src/cli.ts';

import { git } from './git-project.ts';
import { layerscope, nuxtProject } from './plan-project.ts';
import { prepareFixture } from './private-fixture.ts';
import { tempDir, write } from './watch-project.ts';

const MODULE = fileURLToPath(new URL('../src/index.ts', import.meta.url));

const vue = (script: string, template = '<div />'): string =>
  `<script setup lang="ts">\n${script}\n</script>\n<template>\n  ${template}\n</template>\n`;

const LAYER = 'export default defineNuxtConfig({});\n';

/**
 * `shop` uses `shared` by auto-import, `admin` uses only `shop`, and `blog` uses nothing. `root`
 * overrides the `Badge` of `shared` on purpose, and `shop` renders it.
 */
const FILES: Record<string, string> = {
  'layerscope.config.mjs':
    "export default { layers: { root: { overrides: ['Badge'] } }, rules: {} };\n",
  '.gitignore': 'node_modules\n.nuxt\n',
  'app/app.vue': '<template><NuxtPage /></template>\n',
  'layers/shared/nuxt.config.ts': LAYER,
  'layers/shared/app/composables/useNotice.ts': 'export const useNotice = () => 1;\n',
  'layers/shared/app/components/BaseButton.vue': vue(''),
  'layers/shared/app/components/Badge.vue': vue(''),
  'layers/shop/nuxt.config.ts': LAYER,
  'layers/shop/app/composables/useCart.ts': 'export const useCart = () => useNotice();\n',
  'layers/shop/app/components/CartBox.vue': vue('', '<div><BaseButton /><Badge /></div>'),
  'layers/shop/app/assets/shop.css': '.shop {}\n',
  'layers/admin/nuxt.config.ts': LAYER,
  'layers/admin/app/pages/admin.vue': vue('useCart();'),
  'layers/blog/nuxt.config.ts': LAYER,
  'layers/blog/app/pages/blog.vue': vue(''),
};

export interface AffectedProject {
  /** The Nuxt root. */
  root: string;
  repo: string;
  git: (...args: string[]) => string;
  write: (path: string, content: string) => void;
  remove: (path: string) => void;
  prepare: () => void;
  commit: (message: string) => void;
  /** Back to the first commit, with its generated files. */
  reset: () => void;
  close: () => void;
}

export interface ProjectOptions {
  nested?: boolean;
  /** More files of the project. */
  files?: Record<string, string>;
}

/** Writes the project; with `nested`, it moves it to `apps/web` of a repository with more. */
function makeProject({ nested, files }: ProjectOptions): { root: string; repo: string } {
  const made = nuxtProject({ ...FILES, ...files });
  write(
    made,
    'nuxt.config.ts',
    `export default defineNuxtConfig({\n  modules: ['${MODULE}'],\n  compatibilityDate: '2025-07-15',\n});\n`,
  );
  if (nested !== true) {
    return { root: made, repo: made };
  }
  // Next to the fixtures, so that the packages of the nuxt4 fixture still resolve.
  const repo = `${made}-repo`;
  const root = join(repo, 'apps/web');
  write(repo, 'pnpm-lock.yaml', 'lockfileVersion: 9\n');
  write(repo, 'apps/other/a.ts', 'export const other = 1;\n');
  write(repo, '.gitignore', 'node_modules\n.nuxt\n');
  renameSync(made, root);
  return { root, repo };
}

/** With `nested`, the Nuxt root is `apps/web` of the repository, with a lockfile at its top. */
export function affectedProject(options: ProjectOptions = {}): AffectedProject {
  const { root, repo } = makeProject(options);
  const run = (...args: string[]): string => git(repo, ...args);
  run('init', '-q', '-b', 'main');
  run('add', '-A');
  run('commit', '-q', '-m', 'start');
  const start = run('rev-parse', 'HEAD').trim();
  prepareFixture(root);
  return {
    root,
    repo,
    git: run,
    write: (path, content): void => {
      write(root, path, content);
    },
    remove: (path): void => {
      rmSync(join(root, path), { recursive: true });
    },
    prepare: (): void => {
      prepareFixture(root);
    },
    commit: (message): void => {
      run('add', '-A');
      run('commit', '-q', '-m', message);
    },
    reset: (): void => {
      run('switch', '-q', '-f', 'main');
      run('reset', '-q', '--hard', start);
      run('clean', '-q', '-f', '-d');
      prepareFixture(root);
    },
    close: (): void => {
      rmSync(repo, { recursive: true, force: true });
    },
  };
}

/** A temp dir without a git repository. */
export const noRepository = tempDir;

export async function affected(
  root: string,
  ...args: string[]
): Promise<{ code: number; stdout: string; stderr: string }> {
  const result = await layerscope('affected', root, ...args);
  return result;
}

/** The JSON report, as `changed` and a map of each affected layer to its `via`. */
export async function report(
  root: string,
  ...args: string[]
): Promise<{ changed: string[]; via: Record<string, string | null> }> {
  const { code, stdout, stderr } = await affected(root, ...args, '--format', 'json');
  expect(stderr).not.toMatch(/^layerscope: Generated/u);
  expect(code).toBe(EXIT_CLEAN);
  const json = JSON.parse(stdout) as AffectedReport;
  const via = Object.fromEntries(json.affected.map(entry => [entry.layer, entry.via]));
  return { changed: json.changed, via };
}

/** The text output, one name on each line. */
export async function names(root: string, ...args: string[]): Promise<string[]> {
  const { code, stdout } = await affected(root, ...args);
  expect(code).toBe(EXIT_CLEAN);
  return stdout.split('\n').filter(line => line !== '');
}
