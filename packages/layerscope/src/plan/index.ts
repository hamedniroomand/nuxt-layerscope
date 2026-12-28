import type { AnalyzeResult, Layer } from '#src/types.ts';
import { findBlindSpots } from '#src/unused/blind-spots.ts';

import { planConfig } from './config.ts';
import { nameConflicts } from './conflicts.ts';
import { planImports } from './imports.ts';
import { placeFiles } from './place.ts';
import type { Placement } from './place.ts';
import { takeToo } from './take-too.ts';
import type { LayerPlan } from './types.ts';
import { afterAll, allUses, crossingsOf, projectUses } from './uses.ts';

export { selectFiles } from './select.ts';
export { newLayer } from './target.ts';
export type { LayerPlan } from './types.ts';

/** What the analysis does not know about the files that move. */
function uncertain(
  result: AnalyzeResult,
  moved: Set<string>,
): Pick<
  LayerPlan,
  'blindSpots' | 'unresolved' | 'dynamicComponentFiles' | 'globalComponents' | 'noNamedUses'
> {
  return {
    // `outside-root` says what `unused` does not list. The uses in those layers are read.
    blindSpots: findBlindSpots(result).filter(spot => spot.kind !== 'outside-root'),
    unresolved: result.findings
      .filter(finding => finding.rule === 'unresolved-reference' && moved.has(finding.file))
      .map(({ file, line, symbol }) => ({ file, line, symbol })),
    dynamicComponentFiles: result.dynamicComponentFiles,
    globalComponents: result.globalComponentFiles.filter(file => moved.has(file)),
    noNamedUses: result.source === 'types',
  };
}

/** What happens if the files become layer `target`. It reads only. */
export function planLayer(result: AnalyzeResult, target: Layer, files: string[]): LayerPlan {
  const placements: Placement[] = placeFiles(files, result, target);
  // Files with no place that belong to the layer count as moved: the user puts them there.
  const inLayer = placements.filter(placement => placement.virtual !== null);
  const moves = new Map(
    inLayer.map(({ from, virtual }) => [from, { layer: target.name, file: virtual ?? from }]),
  );
  const moved = new Set(moves.keys());
  const uses = projectUses(result, moved);
  const order = [...result.layers, target].map(layer => layer.name);
  return {
    layer: { name: target.name, path: `layers/${target.name}` },
    files: placements.map(({ from, to, byHand }) => ({ from, to, byHand })),
    ...crossingsOf(uses, moves, target.name, order),
    takeToo: takeToo([...moved], [...allUses(uses), ...uses.split], result, target),
    imports: planImports(allUses(uses), placements, result, target),
    ...planConfig({ result, target, before: uses.found, after: afterAll(uses.checked, moves) }),
    conflicts: nameConflicts(placements, result, target),
    ...uncertain(result, moved),
  };
}
