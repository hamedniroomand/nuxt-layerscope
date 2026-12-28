import { createOwnerLookup } from '#src/nuxt/owner.ts';
import { isLocal } from '#src/suggest/context.ts';
import type { AnalyzeResult, Edge, Layer } from '#src/types.ts';

import { placer } from './place.ts';

function usersByFile(edges: Edge[]): Map<string, Set<string>> {
  const users = new Map<string, Set<string>>();
  for (const { file, to, winner, otherFiles = [] } of edges) {
    // Nuxt runs the winner of an accepted override, so the use is a use of both files.
    // A URL can reach several route files.
    for (const used of [to, winner ?? null, ...otherFiles]) {
      if (used !== null && used !== file) {
        users.set(used, (users.get(used) ?? new Set()).add(file));
      }
    }
  }
  return users;
}

/** A file that a move can take along: in a layer of the project, and with a place in the new one. */
function canFollow(result: AnalyzeResult, target: Layer): (file: string) => boolean {
  const ownerOf = createOwnerLookup(result.layers);
  const collected = new Set(result.files);
  const global = new Set(result.globalComponentFiles);
  const place = placer(result, target);
  return file => {
    const owner = ownerOf(file);
    return (
      collected.has(file) &&
      // Vue can render a global component by name, so its users are not all known.
      !global.has(file) &&
      owner !== null &&
      (owner.root === result.rootDir || isLocal(owner, result.rootDir)) &&
      place(file).to !== null
    );
  };
}

/**
 * The files that only the selected files use, and then the files that only those use, until there
 * are no more.
 */
export function takeToo(
  selected: string[],
  edges: Edge[],
  result: AnalyzeResult,
  target: Layer,
): string[] {
  const users = usersByFile(edges);
  const follows = canFollow(result, target);
  const taken = new Set(selected);
  const found: string[] = [];
  for (let grown = true; grown;) {
    grown = false;
    for (const [file, used] of users) {
      if (!taken.has(file) && [...used].every(user => taken.has(user)) && follows(file)) {
        taken.add(file);
        found.push(file);
        grown = true;
      }
    }
  }
  return found.toSorted();
}
