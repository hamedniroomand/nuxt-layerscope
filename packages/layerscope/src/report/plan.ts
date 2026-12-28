import { relative } from 'pathe';

import type { CrossUse, LayerPlan, LayerUses } from '#src/plan/types.ts';
import type { AllowEntry } from '#src/types.ts';
import { plural } from '#src/utils/strings.ts';
import { alignRows, printable } from '#src/utils/width.ts';

import { JSON_REPORT_VERSION } from './json.ts';
import { blindSpotLines, toBlindSpotRows, unreadableOf, unreadableText } from './unused.ts';

export const PLAN_FORMATS = ['text', 'json'] as const;

export type PlanFormat = (typeof PLAN_FORMATS)[number];

export function isPlanFormat(value: string): value is PlanFormat {
  return (PLAN_FORMATS as readonly string[]).includes(value);
}

type Path = (file: string) => string;

/** The plan with paths relative to the project root, as both formats show them. */
function relativePlan(plan: LayerPlan, rootDir: string): object {
  const path: Path = file => relative(rootDir, file);
  const optional = (file: string | null): string | null => (file === null ? null : path(file));
  return {
    version: JSON_REPORT_VERSION,
    layer: plan.layer,
    files: plan.files.map(({ from, to, byHand }) => ({
      from: path(from),
      to: optional(to),
      byHand,
    })),
    uses: plan.uses,
    usedBy: plan.usedBy,
    bothWays: plan.bothWays.map(use => ({ ...use, file: path(use.file) })),
    takeToo: plan.takeToo.map(file => path(file)),
    imports: plan.imports.map(update => ({ ...update, file: path(update.file) })),
    config: plan.config,
    accepted: plan.accepted,
    conflicts: plan.conflicts.map(conflict => ({
      ...conflict,
      file: path(conflict.file),
      other: path(conflict.other),
    })),
    blindSpots: toBlindSpotRows(plan.blindSpots, rootDir),
    unresolved: plan.unresolved.map(row => ({ ...row, file: path(row.file) })),
    dynamicComponentFiles: plan.dynamicComponentFiles.map(file => path(file)),
    globalComponents: plan.globalComponents.map(file => path(file)),
  };
}

const rows = (cells: string[][]): string[] =>
  alignRows(cells.map(row => row.map(cell => printable(cell))));

function section(title: string, lines: string[]): string[] {
  return lines.length === 0 ? [] : [[title, ...lines].join('\n')];
}

function layerRows(uses: LayerUses[]): string[] {
  return rows(
    uses.map(({ layer, symbols }) => [
      layer,
      symbols.map(symbol => `${symbol.name} (${plural(symbol.uses, 'use')})`).join(', '),
    ]),
  );
}

function crossRows(uses: CrossUse[], path: Path): string[] {
  return rows(uses.map(use => [`${use.fromLayer} → ${use.toLayer}`, use.symbol, path(use.file)]));
}

/** `'a'`, or `{ layer: 'a', only: ['b'] }`, as a config file writes it. */
function literal(value: string | AllowEntry): string {
  const quoted = (text: string): string => `'${text.replaceAll(/['\\]/gu, '\\$&')}'`;
  return typeof value === 'string'
    ? quoted(value)
    : `{ layer: ${quoted(value.layer)}, only: [${value.only.map(name => quoted(name)).join(', ')}] }`;
}

function configLines(config: LayerPlan['config']): string[] {
  return Object.entries(config).map(([name, entry]) => {
    const keys = [
      ...(entry.path === undefined ? [] : [`path: ${literal(entry.path)}`]),
      ...(['allow', 'expose'] as const).flatMap(key => {
        const list = entry[key];
        return list === undefined
          ? []
          : [`${key}: [${list.map(item => literal(item)).join(', ')}]`];
      }),
    ];
    const key = /^[A-Za-z_$][\w$]*$/u.test(name) ? name : literal(name);
    return `  ${key}: { ${keys.join(', ')} },`;
  });
}

function importRows(plan: LayerPlan, path: Path): string[] {
  return [
    ...new Set(
      rows(
        plan.imports.map(update => [
          path(update.file),
          `${update.from} → ${update.to ?? 'by hand'}`,
        ]),
      ),
    ),
  ];
}

function conflictRows(plan: LayerPlan, path: Path): string[] {
  return plan.conflicts.map(({ kind, name, file, other, winner }) =>
    printable(
      `  ${kind} "${name}": ${path(file)} and ${path(other)}; ${
        winner === null
          ? 'the order of the layers says which one Nuxt uses'
          : `after the move Nuxt uses the one of "${winner}"`
      }`,
    ),
  );
}

/** What the plan cannot see, the last part of the report. */
function unseen(plan: LayerPlan, rootDir: string): string[] {
  const path: Path = file => relative(rootDir, file);
  const simple = plan.blindSpots.filter(spot =>
    ['test-files', 'ignored', 'package-layers'].includes(spot.kind),
  );
  const listed = (title: string, lines: string[]): string[] =>
    section(
      title,
      lines.map(line => printable(`  ${line}`)),
    );
  const lines = [
    ...blindSpotLines(simple),
    'Not seen: uses by runtimeConfig keys, useNuxtApp().$x, CSS and i18n keys, asset paths in templates and styles, and URLs in a custom wrapper, router.push() or <a href>.',
    ...(plan.noNamedUses
      ? [
          'Without the registry, uses of layouts and route middleware by name, and uses by URL, are not seen.',
        ]
      : []),
    ...(plan.blindSpots.some(spot => spot.kind === 'nuxt-content')
      ? ['Nuxt Content can render any component by its name from a content file.']
      : []),
  ];
  return [
    ...unreadableText(unreadableOf(plan.blindSpots), rootDir),
    ...listed(
      'Not resolved in the moved files:',
      plan.unresolved.map(row => `${path(row.file)}:${row.line}  ${row.symbol}`),
    ),
    ...listed(
      'Files that choose a component at runtime, so a use can be missing:',
      plan.dynamicComponentFiles.map(file => path(file)),
    ),
    ...listed(
      'Global components that move, which Vue can render by name:',
      plan.globalComponents.map(file => path(file)),
    ),
    lines.join('\n'),
  ];
}

function formatText(plan: LayerPlan, rootDir: string): string {
  const path: Path = file => relative(rootDir, file);
  const { name } = plan.layer;
  const byHand = plan.files.filter(file => file.byHand !== null);
  const parts = [
    `New layer "${name}" in ${plan.layer.path}, ${plural(plan.files.length, 'file')}`,
    ...(plan.uses.length === 0
      ? ['It uses no other layer.']
      : section('It uses:', layerRows(plan.uses))),
    ...(plan.usedBy.length === 0
      ? ['No other layer uses it.']
      : section('It is used by:', layerRows(plan.usedBy))),
    ...section('Both ways, cut one side first:', crossRows(plan.bothWays, path)),
    ...section('Move by hand:', rows(byHand.map(file => [path(file.from), file.byHand ?? '']))),
    ...section('Name conflicts:', conflictRows(plan, path)),
    ...section(
      `Take these too, only "${name}" uses them:`,
      plan.takeToo.map(file => printable(`  ${path(file)}`)),
    ),
    ...section(`Imports to update: ${importRows(plan, path).length}`, importRows(plan, path)),
    ...section(
      'Config, in "layers":',
      configLines(plan.config).map(line => printable(line)),
    ),
    ...(plan.accepted.length === 0
      ? []
      : [
          `The config accepts what check reports today: ${plan.accepted
            .map(pair => `${pair.fromLayer} → ${pair.toLayer}`)
            .join(', ')}.`,
        ]),
    ...unseen(plan, rootDir),
  ];
  return `${parts.join('\n\n')}\n`;
}

export function formatPlan(plan: LayerPlan, format: PlanFormat, rootDir: string): string {
  return format === 'json'
    ? `${JSON.stringify(relativePlan(plan, rootDir), null, 2)}\n`
    : formatText(plan, rootDir);
}
