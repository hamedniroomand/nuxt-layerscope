import type { LayerList, LayerRow } from '#src/layer-list.ts';
import { plural } from '#src/utils/strings.ts';
import { displayWidth, printable } from '#src/utils/width.ts';

export const LAYERS_FORMATS = ['text', 'json'] as const;

export type LayersFormat = (typeof LAYERS_FORMATS)[number];

export function isLayersFormat(value: string): value is LayersFormat {
  return (LAYERS_FORMATS as readonly string[]).includes(value);
}

const INTRO = 'Highest priority first: when two layers define the same name, the first one wins.';

function mayUse(allow: LayerRow['allow']): string {
  if (allow === null) {
    return 'every layer';
  }
  const entries = allow.map(entry =>
    'only' in entry ? `${entry.layer} (${plural(entry.only.length, 'name')})` : entry.layer,
  );
  return entries.join(', ') || 'nothing';
}

function exposes(expose: LayerRow['expose']): string {
  if (expose === null) {
    return 'all';
  }
  return expose.length === 0 ? 'nothing' : plural(expose.length, 'name');
}

const HEADER = ['#', 'layer', 'root', 'from', 'files', 'may use', 'exposes', 'replaces'];

/** Numbers that line up at the right. */
const RIGHT_ALIGNED = new Set([HEADER.indexOf('files')]);

function cells(row: LayerRow): string[] {
  return [
    String(row.priority),
    row.name,
    row.root,
    row.from,
    String(row.files),
    mayUse(row.allow),
    exposes(row.expose),
    row.replaces === null ? '-' : String(row.replaces),
  ].map(cell => printable(cell));
}

function table(rows: string[][]): string[] {
  const widths = HEADER.map((_, column) => Math.max(...rows.map(row => displayWidth(row[column]))));
  return rows.map(row => {
    const padded = row.map((cell, column) => {
      const space = ' '.repeat(widths[column] - displayWidth(cell));
      return RIGHT_ALIGNED.has(column) ? `${space}${cell}` : `${cell}${space}`;
    });
    return `  ${padded.join('  ')}`.trimEnd();
  });
}

function presetLine({ preset }: LayerList): string[] {
  if (preset === null) {
    return [];
  }
  const base = preset.base.length === 0 ? '' : ` (base: ${preset.base.join(', ')})`;
  return ['', printable(`Preset: ${preset.name}${base}`)];
}

export function formatLayers(list: LayerList, format: LayersFormat): string {
  if (format === 'json') {
    return `${JSON.stringify(list, null, 2)}\n`;
  }
  const rows = [HEADER, ...list.layers.map(row => cells(row))];
  return `${[INTRO, '', ...table(rows), ...presetLine(list)].join('\n')}\n`;
}
