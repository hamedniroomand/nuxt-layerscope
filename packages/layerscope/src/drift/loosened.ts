import { entryLayer, isScoped } from '#src/config/allow.ts';
import { DEFAULT_SEVERITY, isRuleName, ruleSeverity } from '#src/config/rules.ts';
import type { AllowEntry, LayerRule, LayerscopeConfig, Severity } from '#src/types.ts';

export type LoosenedValue = string | string[] | AllowEntry | AllowEntry[] | null;

/** One way in which the config is looser than at the base. */
export interface Loosened {
  /**
   * `allow`, `expose`, `overrides`, `overridable`, `rules.<rule>`, `globals`, `ignore` or
   * `typeImports`.
   */
  key: string;
  /** `null` for a key of the whole project. */
  layer: string | null;
  /** The value at the base. `null`: the entry was not there. */
  from: LoosenedValue;
  /** The value now. `null`: the list is gone, so there is no limit. */
  to: LoosenedValue;
}

interface LayerPair {
  layer: string;
  before: LayerRule;
  now: LayerRule;
  /** The layers of the project. */
  layers: Set<string>;
}

/** The entries of `now` that `before` does not have. Order and duplicates do not count. */
function newItems(before: string[], now: string[]): string[] {
  const known = new Set(before);
  return [...new Set(now)].filter(item => !known.has(item));
}

/** A list gives a limit: without it, everything is allowed. */
function lostList(key: string, layer: string, from: AllowEntry[]): Loosened {
  return { key, layer, from, to: null };
}

function findEntry(allow: AllowEntry[], layer: string): AllowEntry | null {
  return allow.find(entry => entryLayer(entry) === layer) ?? null;
}

/** Whether `now` gives more of a layer than `from` gives: not allowed → `only` → allowed. */
function givesMore(from: AllowEntry | null, now: AllowEntry): boolean {
  if (from === null) {
    return true;
  }
  if (!isScoped(from)) {
    return false;
  }
  return !isScoped(now) || newItems(from.only, now.only).length > 0;
}

function allowChanges({ layer, before, now, layers }: LayerPair): Loosened[] {
  const { allow } = before;
  if (allow === undefined) {
    return [];
  }
  if (now.allow === undefined) {
    return [lostList('allow', layer, allow)];
  }
  // One entry for each target: a layer can be listed twice.
  const targets = new Map(now.allow.map(entry => [entryLayer(entry), entry]));
  return [...targets].flatMap(([target, to]) => {
    const from = findEntry(allow, target);
    if (target === layer || !layers.has(target) || !givesMore(from, to)) {
      return [];
    }
    return [{ key: 'allow', layer, from, to }];
  });
}

function exposeChanges({ layer, before, now }: LayerPair): Loosened[] {
  const { expose } = before;
  if (expose === undefined) {
    return [];
  }
  if (now.expose === undefined) {
    return [lostList('expose', layer, expose)];
  }
  return newItems(expose, now.expose).map(to => ({ key: 'expose', layer, from: null, to }));
}

function added(key: string, layer: string, before: string[], now: string[]): Loosened[] {
  return newItems(before, now).map(to => ({ key, layer, from: null, to }));
}

/** Without the key, nothing is accepted by the layer that replaces, so a lost list is stricter. */
function overridesChanges({ layer, before, now }: LayerPair): Loosened[] {
  return added('overrides', layer, before.overrides ?? [], now.overrides ?? []);
}

/**
 * A new entry accepts its files with no `overrides`, also in a new list. Without the key,
 * `overrides` of the other layer decides again, so a lost list is looser too.
 */
function overridableChanges({ layer, before, now }: LayerPair): Loosened[] {
  const { overridable } = before;
  if (overridable !== undefined && now.overridable === undefined) {
    return [lostList('overridable', layer, overridable)];
  }
  return added('overridable', layer, overridable ?? [], now.overridable ?? []);
}

// One function for each list key of a layer.
const LAYER_CHECKS: ((pair: LayerPair) => Loosened[])[] = [
  allowChanges,
  exposeChanges,
  overridesChanges,
  overridableChanges,
];

const STRICTNESS: Record<Severity, number> = { off: 0, warn: 1, error: 2 };

function ruleChanges(before: LayerscopeConfig, now: LayerscopeConfig): Loosened[] {
  return Object.keys(DEFAULT_SEVERITY)
    .filter(rule => isRuleName(rule))
    .flatMap(rule => {
      const from = ruleSeverity(before, rule);
      const to = ruleSeverity(now, rule);
      return STRICTNESS[to] < STRICTNESS[from]
        ? [{ key: `rules.${rule}`, layer: null, from, to }]
        : [];
    });
}

function projectChanges(before: LayerscopeConfig, now: LayerscopeConfig): Loosened[] {
  const lists = (['globals', 'ignore'] as const).flatMap(key =>
    newItems(before[key] ?? [], now[key] ?? []).map(to => ({ key, layer: null, from: null, to })),
  );
  const types =
    (before.typeImports ?? 'check') === 'check' && now.typeImports === 'ignore'
      ? [{ key: 'typeImports', layer: null, from: 'check', to: 'ignore' }]
      : [];
  return [...lists, ...types];
}

/**
 * What `now` allows that `before` did not. Both configs have their preset applied, and `layers`
 * are the layers of the project: another layer is skipped.
 */
export function loosenings(
  before: LayerscopeConfig,
  now: LayerscopeConfig,
  layers: string[],
): Loosened[] {
  const known = new Set(layers);
  const perLayer = LAYER_CHECKS.flatMap(check =>
    layers.flatMap(layer =>
      check({
        layer,
        before: before.layers?.[layer] ?? {},
        now: now.layers?.[layer] ?? {},
        layers: known,
      }),
    ),
  );
  return [...perLayer, ...ruleChanges(before, now), ...projectChanges(before, now)];
}
