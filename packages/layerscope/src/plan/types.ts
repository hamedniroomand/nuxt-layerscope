import type { AllowEntry } from '#src/types.ts';
import type { BlindSpot } from '#src/unused/blind-spots.ts';

/** All paths here are absolute; the report makes them relative to the project root. */
export interface PlannedFile {
  from: string;
  /** Where the file lands; `null` for a file to move by hand. */
  to: string | null;
  /** Why layerscope gives no place; `null` when it does. */
  byHand: string | null;
}

export interface SymbolUses {
  name: string;
  uses: number;
}

export interface LayerUses {
  layer: string;
  symbols: SymbolUses[];
}

export interface CrossUse {
  fromLayer: string;
  toLayer: string;
  symbol: string;
  /** The file that uses the symbol, where it is now. */
  file: string;
}

export interface PlanImport {
  /** The file that has the import, where it is now. */
  file: string;
  line: number;
  column: number;
  from: string;
  /** `null` when only the user can write it. */
  to: string | null;
}

export interface LayerEntry {
  allow?: AllowEntry[];
  expose?: string[];
  path?: string;
}

export interface NameConflict {
  kind: string;
  name: string;
  /** The moved file, at its new place. */
  file: string;
  other: string;
  /** The layer whose file Nuxt uses after the move; `null` when the layer order is not known. */
  winner: string | null;
}

export interface LayerPlan {
  layer: { name: string; path: string };
  files: PlannedFile[];
  uses: LayerUses[];
  usedBy: LayerUses[];
  bothWays: CrossUse[];
  takeToo: string[];
  imports: PlanImport[];
  /** The keys to set in `layers` of the config, by layer. */
  config: Record<string, LayerEntry>;
  /** Layer pairs that the config accepts and that `check` reports today. */
  accepted: { fromLayer: string; toLayer: string }[];
  conflicts: NameConflict[];
  blindSpots: BlindSpot[];
  /** References in the moved files that layerscope could not resolve. */
  unresolved: { file: string; line: number; symbol: string }[];
  /** Files that choose a component by a name at runtime. */
  dynamicComponentFiles: string[];
  /** Moved global components: Vue can render them by name. */
  globalComponents: string[];
  /** Without the registry, uses of layouts and route middleware by name, and by URL, are not seen. */
  noNamedUses: boolean;
}
