import { existsSync, statSync } from 'node:fs';

import { resolve } from 'pathe';
import { escapePath, glob } from 'tinyglobby';

import { LayerscopeError } from '#src/errors.ts';
import { realPath } from '#src/utils/fs.ts';
import { compareStrings } from '#src/utils/strings.ts';

const SKIPPED = ['**/node_modules/**', '**/.nuxt/**', '**/.output/**', '**/dist/**'];

async function matchesOf(input: string, cwd: string): Promise<string[]> {
  const path = resolve(cwd, input);
  // A path that exists is taken as written: `pages/[id].vue` is a file, not a glob.
  const written = existsSync(path);
  if (written && !statSync(path).isDirectory()) {
    return [path];
  }
  const pattern = written ? `${escapePath(path)}/**/*` : input;
  const found = await glob(pattern, { cwd, absolute: true, ignore: SKIPPED });
  return found;
}

/** The files that the file, folder and glob arguments name, with real paths. */
export async function selectFiles(inputs: string[], cwd: string): Promise<string[]> {
  if (inputs.length === 0) {
    throw new LayerscopeError('Give the files, folders or globs that the new layer gets.');
  }
  const files = new Set<string>();
  for (const input of inputs) {
    // eslint-disable-next-line no-await-in-loop -- one argument at a time, to name the empty one
    const found = await matchesOf(input, cwd);
    if (found.length === 0) {
      throw new LayerscopeError(`"${input}" matches no file.`);
    }
    for (const file of found) {
      files.add(realPath(file));
    }
  }
  return [...files].toSorted(compareStrings);
}
