import { MAX_SYMBOL_LIMIT } from '#src/symbol-list.ts';
import type { SymbolList, SymbolRow } from '#src/symbol-list.ts';
import { plural } from '#src/utils/strings.ts';
import { alignRows, printable } from '#src/utils/width.ts';

export const SYMBOLS_FORMATS = ['text', 'json'] as const;

export type SymbolsFormat = (typeof SYMBOLS_FORMATS)[number];

export function isSymbolsFormat(value: string): value is SymbolsFormat {
  return (SYMBOLS_FORMATS as readonly string[]).includes(value);
}

function cells(row: SymbolRow): string[] {
  return [
    row.name,
    row.kind,
    row.layer,
    ...(row.status === undefined ? [] : [row.status]),
    plural(row.uses, 'use'),
    row.winners === undefined
      ? row.files.join(', ')
      : `${row.files.join(', ')} (Nuxt runs ${row.winners.join(', ')})`,
  ].map(cell => printable(cell));
}

/** What the caller may do with the matches; empty without `--from`. */
function verdict({ total, mayUse }: SymbolList, name: string): string {
  if (mayUse === null || total === 0) {
    return '';
  }
  if (total === 1) {
    return ` "${name}" may ${mayUse === 1 ? '' : 'not '}use it.`;
  }
  const some = mayUse === 0 ? 'none' : String(mayUse);
  return ` "${name}" may use ${mayUse === total ? 'all' : some} of them.`;
}

function summary(list: SymbolList, allowedOnly: boolean): string[] {
  const { total, omitted, from } = list;
  const name = from === null ? '' : (from.file ?? from.layer);
  // With `--allowed`, the sentence itself says who may use them.
  const who = allowedOnly ? ` that "${name}" may use` : '';
  const head =
    total === 0
      ? `No symbol${who} matches.`
      : `${plural(total, 'symbol')}${who} ${total === 1 ? 'matches' : 'match'}.`;
  const rest =
    omitted === 0
      ? []
      : [`${omitted} of them are not shown. --limit takes up to ${MAX_SYMBOL_LIMIT}.`];
  return [printable(`${head}${allowedOnly ? '' : verdict(list, name)}`), ...rest];
}

export function formatSymbols(
  list: SymbolList,
  format: SymbolsFormat,
  allowedOnly = false,
): string {
  if (format === 'json') {
    return `${JSON.stringify(list, null, 2)}\n`;
  }
  const rows = alignRows(list.symbols.map(row => cells(row)));
  const table = rows.length === 0 ? [] : [...rows, ''];
  return `${[...table, ...summary(list, allowedOnly)].join('\n')}\n`;
}
