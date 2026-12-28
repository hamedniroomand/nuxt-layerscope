import { REGISTRY_ONLY_RULES, ruleSeverity, SHADOWED_NEEDS_REGISTRY } from '#src/config/rules.ts';
import type { OwnerLookup } from '#src/nuxt/owner.ts';
import type { Registry } from '#src/registry/schema.ts';
import { addSuggestions, scannedDirs } from '#src/suggest/index.ts';
import type { Edge, Finding, Layer, LayerscopeConfig } from '#src/types.ts';
import { yieldTurn } from '#src/utils/yield.ts';

import { compareByPosition } from './compare.ts';
import { cycleFindings } from './layer-cycle.ts';
import { edgeFindings, urlFindings, urlNotes } from './layer-rules.ts';
import { overrideNotes, shadowedFileFindings, shadowedFindings } from './shadowed.ts';

export { replacedFileCounts } from './shadowed.ts';

export interface RuleInput {
  edges: Edge[];
  /** The uses by URL, which only the URL rules read. */
  urlEdges?: Edge[];
  /** Found while analyzing files. */
  unresolved: Finding[];
  registry: Registry | null;
  ownerOf: OwnerLookup;
  config: LayerscopeConfig;
  layers: Layer[];
  rootDir: string;
  /** Off for a run on some files: suggestions need the edges of every file. */
  suggest?: boolean;
  /** Layers whose `allow` a preset filled. */
  presetLayers?: string[];
  /** Off for a run on some files: a note on an `overrides` entry needs a full check. */
  full?: boolean;
}

/** Every rule's findings in report order, and notes on rules that could not run. */
export async function runRules(
  input: RuleInput,
): Promise<{ findings: Finding[]; notes: string[] }> {
  const { registry, config } = input;
  const notes: string[] = [];
  if (registry === null && REGISTRY_ONLY_RULES.some(rule => ruleSeverity(config, rule) !== 'off')) {
    notes.push(SHADOWED_NEEDS_REGISTRY);
  }
  if (registry !== null && input.full !== false) {
    notes.push(...overrideNotes(config, registry, input.ownerOf));
  }
  notes.push(...urlNotes(registry, config));
  const found = [
    ...input.unresolved,
    ...edgeFindings(input.edges, config, input.layers),
    ...cycleFindings(input.edges, config),
    ...urlFindings(input.urlEdges ?? [], config, input.layers),
    ...(registry === null ? [] : shadowedFindings(registry, input.ownerOf, config)),
    ...(registry === null ? [] : shadowedFileFindings(registry, input.ownerOf, config)),
  ].toSorted(compareByPosition);
  // The rules and the suggestions each get a task of their own.
  await yieldTurn();
  const findings =
    input.suggest === false
      ? found
      : await addSuggestions(
          found,
          input.edges,
          input.layers,
          config,
          input.rootDir,
          input.presetLayers,
          null,
          scannedDirs(input.registry),
        );
  return { findings, notes };
}
