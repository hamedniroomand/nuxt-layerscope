/** The layers that have a file with a name: with another file, Nuxt can use or drop theirs. */
import { existsSync } from 'node:fs';

import { join } from 'pathe';

import { componentName } from '#src/rules/exposure.ts';
import { exportedNames, SCANNED } from '#src/suggest/names.ts';

import { pathName } from './names.ts';
import type { Name } from './names.ts';
import type { Project } from './project.ts';

function key({ kind, name }: Pick<Name, 'kind' | 'name'>): string {
  return `${kind}\0${name}`;
}

/** The names that the registry or the types give a file, also with a prefix of the config. */
function registered({ result, ownerOf }: Project): [string, string][] {
  const { symbols, scanned } = result;
  const components = [
    ...[...symbols.components].flatMap(([name, targets]) =>
      targets.map(({ file }) => ({ name, file })),
    ),
    ...(scanned?.components ?? []),
  ];
  const imports = Object.values(symbols.imports).flatMap(map =>
    [...map].map(([name, { file }]) => ({ name, file })),
  );
  return [
    ...components.map(({ name, file }) => ({ kind: 'component' as const, name, file })),
    ...imports.map(({ name, file }) => ({ kind: 'import' as const, name, file })),
  ].flatMap(({ kind, name, file }) => {
    const layer = file === null ? null : ownerOf(file);
    const known = kind === 'component' ? componentName(name) : name;
    return layer === null || file === null || !existsSync(file)
      ? []
      : [[key({ kind, name: known }), layer.name]];
  });
}

/** Whether Nuxt reads auto-imports from the file, by its folder or by the dirs of the registry. */
function isImportFile(file: string, scanned: Set<string>): boolean {
  return SCANNED.test(file) && (scanned.has(file) || /\/(?:composables|utils|types)\//u.test(file));
}

/** For each name of `names`, the layers that have it. */
export function holdersOf(project: Project, names: Name[]): Set<string> {
  const { result, ownerOf } = project;
  const wanted = new Set(names.map(name => key(name)));
  const holders = new Set(
    registered(project)
      .filter(([name]) => wanted.has(name))
      .map(([, layer]) => layer),
  );
  const scanned = new Set(result.scanned?.importDirs.flatMap(entry => entry.files));
  for (const file of result.files) {
    const layer = ownerOf(file);
    if (layer === null) {
      continue;
    }
    const named = pathName(file, layer);
    const exported = isImportFile(file, scanned) ? exportedNames(file).names : [];
    const own = [
      ...(named === null ? [] : [named]),
      ...exported.map(name => ({ kind: 'import' as const, name })),
    ];
    if (own.some(name => wanted.has(key(name)))) {
      holders.add(layer.name);
    }
  }
  for (const { kind, name } of names) {
    for (const layer of kind === 'public' ? result.layers : []) {
      if (existsSync(join(layer.publicDir, name))) {
        holders.add(layer.name);
      }
    }
  }
  return holders;
}
