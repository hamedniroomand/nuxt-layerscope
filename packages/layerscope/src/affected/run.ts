import type { Changes } from '#src/git/changes.ts';
import type { AnalyzeResult } from '#src/types.ts';

import { affectedBy } from './index.ts';
import type { AffectedReport } from './index.ts';

export interface AffectedRun {
  report: AffectedReport;
  notes: string[];
  /** `null` when nothing changed, so nothing was read. */
  result: AnalyzeResult | null;
}

/** With no changed file there is nothing to read, so the analysis does not run. */
export async function runAffected(
  changes: Changes,
  analysis: () => Promise<AnalyzeResult>,
): Promise<AffectedRun> {
  if (changes.changes.length === 0) {
    return { report: { changed: [], affected: [] }, notes: ['No changed files.'], result: null };
  }
  const result = await analysis();
  return { ...affectedBy(result, changes), result };
}
