import type { AffectedReport } from '#src/affected/index.ts';
import { printable } from '#src/utils/width.ts';

export const AFFECTED_FORMATS = ['text', 'json'] as const;

export type AffectedFormat = (typeof AFFECTED_FORMATS)[number];

export function isAffectedFormat(value: string): value is AffectedFormat {
  return (AFFECTED_FORMATS as readonly string[]).includes(value);
}

/** Text has only the layer names, one on each line, so a script can read it. */
export function formatAffected(report: AffectedReport, format: AffectedFormat): string {
  return format === 'json'
    ? `${JSON.stringify(report, null, 2)}\n`
    : report.affected.map(({ layer }) => `${printable(layer)}\n`).join('');
}
