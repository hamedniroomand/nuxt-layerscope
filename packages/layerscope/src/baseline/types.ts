import type { Finding, RuleName } from '#src/types.ts';

/**
 * A finding counts by rule, file, symbol and target layer, never by line. A `layer-cycle` finding
 * counts without its file.
 */
export interface BaselineEntry {
  rule: RuleName;
  /** Relative to the project root. */
  file: string;
  symbol: string;
  toLayer: string | null;
  /** How often the key occurs; defaults to 1. */
  count?: number;
}

export interface BaselineResult {
  file: string;
  /** Findings present in the baseline, left out of `findings`. */
  suppressed: Finding[];
  /** Entries that no longer occur and can be removed with `--update-baseline`. */
  removable: BaselineEntry[];
}
