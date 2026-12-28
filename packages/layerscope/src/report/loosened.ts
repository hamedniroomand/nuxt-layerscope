import { baselineSize } from '#src/baseline/index.ts';
import { entryLayer, isScoped } from '#src/config/allow.ts';
import type { Drift } from '#src/drift/index.ts';
import type { Loosened, LoosenedValue } from '#src/drift/loosened.ts';
import type { AllowEntry } from '#src/types.ts';

import { describeEntry } from './baseline.ts';

const KEY_WIDTH = 10;

/** A value from a config on one line. A line break in a name must not start a new line. */
function oneLine(text: string): string {
  return text.replaceAll(/\p{Cc}|\p{Zl}|\p{Zp}/gu, ' ');
}

function entryText(entry: AllowEntry): string {
  return isScoped(entry) ? `${entry.layer} (only ${entry.only.join(', ')})` : entry;
}

function listText(value: LoosenedValue): string {
  return (value as AllowEntry[]).map(entry => entryText(entry)).join(', ');
}

function allowText({ layer, from, to }: Loosened): string {
  if (to === null) {
    return `${layer}: no "allow" list, was [${listText(from)}]`;
  }
  const entry = to as AllowEntry;
  if (from === null) {
    return `${layer} → ${entryText(entry)}`;
  }
  return `${layer} → ${entryLayer(entry)}: was ${entryText(from as AllowEntry)}, is ${entryText(entry)}`;
}

/** The name of the key in the first column, and what changed. */
function row(item: Loosened): [string, string] {
  const { key, layer, from, to } = item;
  // Outside `allow`, a value that is not a list is a name.
  const [was, is] = [from as string | null, to as string | null];
  if (key === 'allow') {
    return [key, allowText(item)];
  }
  if (key === 'expose' || key === 'overrides' || key === 'overridable') {
    const text =
      to === null ? `${layer}: no "${key}" list, was [${listText(from)}]` : `${layer} → ${is}`;
    return [key, text];
  }
  if (key.startsWith('rules.')) {
    return ['rules', `${key.slice('rules.'.length)}: ${was} → ${is}`];
  }
  return [key, was === null ? `${is}` : `${was} → ${is}`];
}

function title(count: number): string {
  const errors = count === 0 ? 'no errors' : count === 1 ? '1 error' : `${count} errors`;
  return `Config is looser, and hides ${errors}:`;
}

/** A fence that no line of `lines` can close. */
function fenceFor(lines: string[]): string {
  const runs = lines.join('\n').match(/`+/gu) ?? [];
  return '`'.repeat(Math.max(3, ...runs.map(run => run.length + 1)));
}

/**
 * The block about a looser config, or nothing. In markdown it is a code block, so a name from the
 * config is never read as markdown or as a mention.
 */
export function loosenedBlock({ loosened, hidden }: Drift, markdown: boolean): string[] {
  if (loosened.length === 0) {
    return [];
  }
  const changes = loosened.map(item => {
    const [key, text] = row(item);
    return oneLine(`  ${key.padEnd(KEY_WIDTH)} ${text}`);
  });
  const errors = hidden.map(entry => oneLine(`  ${entry.file}  ${describeEntry(entry)}`));
  const lines = [
    title(baselineSize(hidden)),
    ...changes,
    ...(errors.length === 0 ? [] : ['', 'Hidden:', ...errors]),
  ];
  const fence = fenceFor(lines);
  return ['', ...(markdown ? [`${fence}text`, ...lines, fence] : lines)];
}
