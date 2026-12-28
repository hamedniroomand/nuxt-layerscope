import { nuxtVersion } from '#src/nuxt/kit.ts';
import { originLookup } from '#src/nuxt/layer-origin.ts';
import type { AnalyzeResult, Layer } from '#src/types.ts';

/**
 * How Nuxt orders the dirs of `layers/` by name: `1` when the later name wins (Nuxt 3.19, 4.1 and
 * later), `-1` when the earlier one does (Nuxt 4.0), `null` when it is not known.
 */
function orderByName(result: AnalyzeResult, local: Layer[]): 1 | -1 | null {
  // The order that the project shows now is the best answer.
  const names = local.map(layer => layer.name);
  if (names.length > 1) {
    const sorted = names.toSorted((a, b) => a.localeCompare(b));
    if (names.join('\0') === sorted.join('\0')) {
      return -1;
    }
    if (names.join('\0') === sorted.toReversed().join('\0')) {
      return 1;
    }
    return null;
  }
  const version = nuxtVersion(result.rootDir);
  if (version === null) {
    return null;
  }
  const [major, minor] = version;
  if (major === 4 && minor === 0) {
    return -1;
  }
  return major >= 4 || minor >= 19 ? 1 : null;
}

/**
 * The layer whose file Nuxt uses when the new layer and `other` have the same name: the project
 * wins over every layer, and a dir in `layers/` wins over `extends`. `null` when the order of the
 * dirs in `layers/` is not known.
 */
export function winnerOf(result: AnalyzeResult, target: Layer): (other: Layer) => string | null {
  const origin = originLookup(result.rootDir);
  const local = result.layers.filter(layer => origin(layer) === 'layers/');
  const order = orderByName(result, local);
  return other => {
    const from = origin(other);
    if (from === 'project') {
      return other.name;
    }
    if (from !== 'layers/') {
      return target.name;
    }
    if (order === null) {
      return null;
    }
    return target.name.localeCompare(other.name) * order > 0 ? target.name : other.name;
  };
}
