import { relative } from 'pathe';

import { LayerscopeError } from '#src/errors.ts';
import { realPath } from '#src/utils/fs.ts';
import { git } from '#src/utils/git.ts';

import { gitPaths, isOutside, typeAt, unreadable, workTree } from './git.ts';

/**
 * The text of the file `name` at `ref`, or `null` when the ref has no such file or it is outside
 * the repository. A link or a directory is an error. The caller checked the ref.
 */
export function fileAt(rootDir: string, ref: string, name: string): string | null {
  const top = workTree(rootDir);
  for (const path of gitPaths(rootDir, top, name).paths) {
    const type = typeAt(top, ref, name, path);
    if (type === null) {
      continue;
    }
    if (type !== 'blob') {
      throw new LayerscopeError(`${name} at ${ref} is not a regular file.`);
    }
    try {
      return git(top, 'show', `${ref}:${path}`);
    } catch (error) {
      throw unreadable(name, ref, error);
    }
  }
  return null;
}

/**
 * Whether `dir` is in the work tree and `ref` has nothing there. A dir of an installed package is
 * never in git, so it does not count.
 */
export function isAbsentAt(rootDir: string, ref: string, dir: string): boolean {
  const top = workTree(rootDir);
  const path = relative(top, realPath(dir));
  if (path === '' || isOutside(path) || /(?:^|\/)(?:node_modules|\.c12)\//u.test(`${path}/`)) {
    return false;
  }
  return typeAt(top, ref, path, `./${path}`) === null;
}
