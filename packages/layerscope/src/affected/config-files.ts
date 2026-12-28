/** The changes that reach the whole app, so that the graph cannot say which layers they touch. */
import { basename, dirname, relative } from 'pathe';

import { baselineFileOf } from '#src/baseline/index.ts';
import type { Change } from '#src/git/changes.ts';
import { rootPrefix } from '#src/utils/fs.ts';

import { isInProject, layersOfPath } from './project.ts';
import type { Project } from './project.ts';
import { usesOf } from './uses.ts';

const EXTENSION = '(?:ts|js|mjs|mts|cjs|cts)';
const NUXT_CONFIG = new RegExp(
  `(?:^|/)(?:nuxt\\.config|app\\.config|\\.config/nuxt(?:\\.config)?)\\.${EXTENSION}$`,
  'u',
);
/** The files of the package manager and of Nuxt that can be above the Nuxt root in a monorepo. */
const PROJECT_FILES = new Set([
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'package-lock.json',
  'npm-shrinkwrap.json',
  'yarn.lock',
  'bun.lock',
  'bun.lockb',
  '.nuxtrc',
  '.nuxtignore',
]);
const LAYERSCOPE_CONFIG = /^layerscope\.config\.(?:ts|mts|js|mjs)$/u;

/** The config and the baseline of layerscope change no part of the app. */
export function isLayerscopeFile({ result }: Project, file: string): boolean {
  const baseline = baselineFileOf(true, result.config, result.rootDir);
  return file === baseline || LAYERSCOPE_CONFIG.test(basename(file));
}

/** `package.json` and friends of the project, of a dir above it, or of a layer. */
function isProjectFile({ result }: Project, file: string): boolean {
  const dir = dirname(file);
  return (
    PROJECT_FILES.has(basename(file)) &&
    (rootPrefix(result.rootDir).startsWith(rootPrefix(dir)) ||
      result.layers.some(layer => layer.root === dir))
  );
}

/** The files that a `nuxt.config` or an `app.config` imports, directly or not. */
export function configImports({ result }: Project): Set<string> {
  const imports = usesOf(result).filter(edge => edge.kind === 'import' && edge.to !== null);
  const files = new Set(imports.map(edge => edge.file).filter(file => NUXT_CONFIG.test(file)));
  // A `Set` also visits what is added while it is walked.
  for (const file of files) {
    for (const edge of imports) {
      if (edge.file === file && edge.to !== null) {
        files.add(edge.to);
      }
    }
  }
  return files;
}

/** A file of a layer folder that is gone: no layer owns its files now, so nothing is known. */
function isOfDeletedLayer({ result }: Project, { file, status }: Change): boolean {
  const [folder, name, ...rest] = relative(result.rootDir, file).split('/');
  const root = `${result.rootDir}/${folder}/${name}`;
  return (
    status === 'deleted' &&
    folder === 'layers' &&
    rest.length > 0 &&
    !result.layers.some(layer => layer.root === root)
  );
}

/** Whether the change reaches the whole app: config, dependencies or a local Nuxt module. */
export function reachesAll(project: Project, change: Change, imported: Set<string>): boolean {
  const { file } = change;
  const owned = isInProject(project, file) || layersOfPath(project, file).length > 0;
  return (
    isProjectFile(project, file) ||
    (owned &&
      (NUXT_CONFIG.test(file) ||
        imported.has(file) ||
        isOfDeletedLayer(project, change) ||
        project.result.layers.some(layer => file.startsWith(`${layer.modulesDir}/`))))
  );
}
