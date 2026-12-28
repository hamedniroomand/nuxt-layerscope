import { existsSync, readFileSync } from 'node:fs';

import { dirname, resolve } from 'pathe';

import { resolveFile } from '#src/resolve/file.ts';

/**
 * Nuxt 5 names a package with this prefix when only its `modulesDir` copy resolves. The rest is the
 * specifier that the source writes.
 */
const SOURCE_PREFIX = '#internal/server-imports/';
// `export { getCart, default as useDb } from '../../server/utils/db';`
const RE_EXPORT = /^export \{([^}]*)\} from (['"])(.+?)\2/u;
// `export * as zod from 'zod';`
const STAR_EXPORT = /^export \* as ([\w$]+) from (['"])(.+?)\2/u;

export interface ReExport {
  name: string;
  as: string;
  from: string;
}

export function sourceSpecifier(specifier: string): string {
  return specifier.startsWith(SOURCE_PREFIX) ? specifier.slice(SOURCE_PREFIX.length) : specifier;
}

/** An absolute file for a path, which the file writes without an extension. */
function toFrom(specifier: string, fromDir: string): string {
  const source = sourceSpecifier(specifier);
  if (!source.startsWith('.') && !source.startsWith('/')) {
    return source;
  }
  const path = resolve(fromDir, source);
  return resolveFile(path) ?? path;
}

/** The names of one line, without the type exports: they are no auto-imports at runtime. */
function namesOf(line: string): { name: string; as: string; specifier: string }[] {
  const star = STAR_EXPORT.exec(line);
  if (star !== null) {
    return [{ name: '*', as: star[1], specifier: star[3] }];
  }
  const match = RE_EXPORT.exec(line);
  if (match === null) {
    return [];
  }
  const [, names, , specifier] = match;
  return names
    .split(',')
    .map(entry => entry.trim())
    .filter(entry => entry !== '' && !entry.startsWith('type '))
    .map(entry => {
      const [name = '', as = name] = entry.split(' as ');
      return { name, as, specifier };
    });
}

/**
 * The server auto-imports in `types/server-imports.d.ts` of Nuxt 5, or `null` when there is no
 * file.
 */
export function readServerReExports(buildDir: string): ReExport[] | null {
  const file = resolve(buildDir, 'types/server-imports.d.ts');
  if (!existsSync(file)) {
    return null;
  }
  return readFileSync(file, 'utf8')
    .split('\n')
    .flatMap(line => namesOf(line))
    .map(({ name, as, specifier }) => ({ name, as, from: toFrom(specifier, dirname(file)) }));
}
