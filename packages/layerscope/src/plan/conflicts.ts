import { nuxtScansSrcTypes } from '#src/nuxt/kit.ts';
import type { AnalyzeResult, Layer } from '#src/types.ts';
import { compareStrings } from '#src/utils/strings.ts';

import { namesKept, namesOfFile } from './names.ts';
import type { FileName } from './names.ts';
import type { Placement } from './place.ts';
import { winnerOf } from './priority.ts';
import type { NameConflict } from './types.ts';

function meet(a: FileName, b: FileName): boolean {
  return (
    a.kind === b.kind &&
    a.name === b.name &&
    (a.context === b.context || a.context === 'shared' || b.context === 'shared')
  );
}

/** The names that a moved file would share with a file of another layer, and who wins then. */
export function nameConflicts(
  placements: Placement[],
  result: AnalyzeResult,
  target: Layer,
): NameConflict[] {
  const moved = placements.filter(placement => placement.to !== null);
  const srcTypes = nuxtScansSrcTypes(result.rootDir);
  const own = moved.flatMap(({ from, to }) => namesOfFile(from, to ?? from, target, srcTypes));
  if (own.length === 0) {
    return [];
  }
  const gone = new Set(moved.map(placement => placement.from));
  const winner = winnerOf(result, target);
  const rows = new Map<string, NameConflict>();
  for (const layer of result.layers) {
    for (const other of namesKept(layer, result, gone)) {
      for (const name of own.filter(candidate => meet(candidate, other))) {
        const { kind, file } = name;
        rows.set([kind, name.name, file, other.file].join('\0'), {
          kind,
          name: name.name,
          file,
          other: other.file,
          winner: winner(layer),
        });
      }
    }
  }
  return [...rows.values()].toSorted(
    (a, b) => compareStrings(a.name, b.name) || compareStrings(a.other, b.other),
  );
}
