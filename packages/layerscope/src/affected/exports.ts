import { existsSync, readFileSync } from 'node:fs';

import type { Change } from '#src/git/changes.ts';
import { textBefore } from '#src/git/changes.ts';
import { exportedNames, SCANNED } from '#src/suggest/names.ts';

/** The auto-import names that a change adds or removes; `null` when they cannot be known. */
export function changedExports(change: Change, top: string | null): string[] | null {
  const { file, status } = change;
  if (!SCANNED.test(file) || /\.d\.[cm]?ts$/u.test(file)) {
    return [];
  }
  const read = (source: string | null): { names: string[]; unknown: boolean; stars: string } =>
    source === null
      ? { names: [], unknown: true, stars: '' }
      : {
          ...exportedNames(file, new Set(), source),
          stars: (source.match(/export\s*\*[^;\n]*/gu) ?? []).join('\n'),
        };
  const now = existsSync(file) ? read(readFileSync(file, 'utf8')) : null;
  const before = status === 'added' ? null : read(textBefore(top, change));
  const unknown = now?.unknown === true || before?.unknown === true;
  if (now === null || before === null) {
    // A new or a deleted file: every name of it counts.
    const only = now ?? before;
    return unknown || only === null ? null : only.names;
  }
  if (unknown && now.stars !== before.stars) {
    return null;
  }
  const had = new Set(before.names);
  const has = new Set(now.names);
  return [
    ...before.names.filter(name => !has.has(name)),
    ...now.names.filter(name => !had.has(name)),
  ];
}

/** The `definePageMeta()` call, when it gives the page other paths than its file does. */
function ownPaths(source: string | null): string {
  const meta = /definePageMeta\(\s*\{[\s\S]*?\}\s*\)/u.exec(source ?? '')?.[0] ?? '';
  return /\b(?:alias|path)\s*:/u.test(meta) ? meta : '';
}

/** Whether the change can add or remove a path that a page sets itself. */
export function changedPageMeta(change: Change, top: string | null): boolean {
  if (!change.file.endsWith('.vue')) {
    return false;
  }
  const now = existsSync(change.file) ? readFileSync(change.file, 'utf8') : null;
  return ownPaths(now) !== ownPaths(textBefore(top, change));
}
