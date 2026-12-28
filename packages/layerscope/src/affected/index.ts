import { relative } from 'pathe';

import type { Changes } from '#src/git/changes.ts';
import type { AnalyzeResult } from '#src/types.ts';
import { plural } from '#src/utils/strings.ts';

import { configImports, isLayerscopeFile, reachesAll } from './config-files.ts';
import { usersOf } from './graph.ts';
import { nameEffect } from './name-layers.ts';
import { isInProject, layersOfPath, projectOf } from './project.ts';
import type { Project } from './project.ts';
import { referencesOf } from './references.ts';

export interface AffectedLayer {
  layer: string;
  /**
   * Why: the layer that it uses, `config` (a change that reaches the whole app), `name` (a name
   * that it uses or has can mean another file), `app` (`root`, as the app is built from all
   * layers), or `null` for a changed layer.
   */
  via: string | null;
}

export interface AffectedReport {
  /** The layers that own a changed file. */
  changed: string[];
  affected: AffectedLayer[];
}

export interface Affected {
  report: AffectedReport;
  notes: string[];
}

/** `root` first, then the layers in their priority order. */
function ordered({ result, root }: Project): string[] {
  const names = result.layers.map(layer => layer.name);
  return root === undefined ? names : [root.name, ...names.filter(name => name !== root.name)];
}

/** Adds the users of each layer of `via`, and their users. */
function spread(via: Map<string, string | null>, users: Map<string, Set<string>>): void {
  // A `Map` also visits what is added while it is walked.
  for (const [used] of via) {
    for (const user of users.get(used) ?? []) {
      if (!via.has(user)) {
        via.set(user, used);
      }
    }
  }
}

function reasons(
  project: Project,
  changes: Changes,
  changed: string[],
): Map<string, string | null> {
  const references = referencesOf(project);
  const named = nameEffect(project, changes, references);
  const via = new Map<string, string | null>(changed.map(layer => [layer, null]));
  for (const layer of named.all ? ordered(project) : named.layers) {
    if (!via.has(layer)) {
      via.set(layer, 'name');
    }
  }
  spread(via, usersOf(project, references));
  const root = project.root?.name;
  if (root !== undefined && !via.has(root)) {
    via.set(root, 'app');
  }
  return via;
}

/** Which layers the changes touch. It reads only. */
export function affectedBy(result: AnalyzeResult, { changes, top }: Changes): Affected {
  const project = projectOf(result);
  const imported = configImports(project);
  const app = changes.filter(change => !isLayerscopeFile(project, change.file));
  const wide = app.filter(change => reachesAll(project, change, imported));
  const counted = app.filter(
    change =>
      wide.includes(change) ||
      isInProject(project, change.file) ||
      layersOfPath(project, change.file).length > 0,
  );
  const owners = new Set(
    counted.flatMap(change => layersOfPath(project, change.file).map(layer => layer.name)),
  );
  const order = ordered(project);
  const changed = order.filter(name => owners.has(name));
  let via = new Map<string, string | null>();
  if (wide.length > 0) {
    via = new Map(order.map(name => [name, 'config']));
  } else if (counted.length > 0) {
    via = reasons(project, { changes: counted, top }, changed);
  }
  const affected = order.flatMap(layer =>
    via.has(layer) ? [{ layer, via: via.get(layer) ?? null }] : [],
  );
  const notes: string[] = [];
  if (changes.length > counted.length) {
    const left = changes.length - counted.length;
    notes.push(
      `${plural(left, 'changed file')} not counted: outside the project and its layers, or the config of layerscope.`,
    );
  }
  if (wide.length > 0) {
    const names = wide.map(change => relative(result.rootDir, change.file)).join(', ');
    notes.push(`All layers are affected, because the whole app can depend on: ${names}`);
  }
  if (result.unreadFiles.length > 0 && counted.length > 0) {
    notes.push(
      `${plural(result.unreadFiles.length, 'file')} cannot be read in full, so the layer of each one counts as a user of every layer.`,
    );
  }
  return { report: { changed, affected }, notes };
}
