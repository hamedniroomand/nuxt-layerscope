/**
 * The names that the code of each layer uses, also the ones that resolve to nothing. It reads the
 * files again, so it does not depend on what a registry from before or after the change knows.
 */
import { existsSync, readFileSync } from 'node:fs';

import { componentName, edgeName } from '#src/rules/exposure.ts';
import { scanFile } from '#src/scan/index.ts';
import type { FileScan, Named, UrlUse } from '#src/scan/types.ts';

import type { NameKind } from './names.ts';
import type { Project } from './project.ts';
import { usesOf } from './uses.ts';

export interface References {
  /** `component`, `layout` and `middleware` names are in PascalCase. */
  names: Record<Exclude<NameKind, 'page' | 'route' | 'public'>, Set<string>>;
  /** Import specifiers, with the file that has each one. */
  imports: { file: string; specifier: string }[];
  /** The URLs of calls and links to server routes and pages. */
  urls: UrlUse[];
  /** `<NuxtLayout :name>`: any layout can be rendered. */
  anyLayout: boolean;
}

const LAYOUT_TAG = /<(?:NuxtLayout|nuxt-layout)\b[^>]*?\s((?::|v-bind:)?)name=(["'])(.*?)\2/gu;

function emptyReferences(): References {
  const names = {
    component: new Set<string>(),
    import: new Set<string>(),
    layout: new Set<string>(),
    middleware: new Set<string>(),
  };
  return { names, imports: [], urls: [], anyLayout: false };
}

function addScan(into: References, file: string, scan: FileScan): void {
  const add = (set: Set<string>, list: Named[], as = (name: string): string => name): void => {
    for (const { name } of list) {
      set.add(as(name));
    }
  };
  const { names } = into;
  into.urls.push(...scan.urlUses);
  add(names.import, [...scan.free, ...scan.typeFree, ...scan.templateIdents]);
  const tags = [...scan.components, ...scan.renderArgs, ...scan.jsxTags, ...scan.islands];
  add(names.component, tags, componentName);
  add(names.layout, scan.layouts, componentName);
  add(names.middleware, scan.middleware, componentName);
  for (const { specifier, names: imported } of scan.imports) {
    into.imports.push({ file, specifier });
    for (const name of imported) {
      names.import.add(name);
      names.component.add(componentName(name));
    }
  }
}

function addFile(into: References, file: string): void {
  if (!existsSync(file)) {
    return;
  }
  const source = readFileSync(file, 'utf8');
  addScan(into, file, scanFile(source, file));
  for (const [, bound, , name] of source.matchAll(LAYOUT_TAG)) {
    if (bound === '') {
      into.names.layout.add(componentName(name));
    } else {
      into.anyLayout = true;
    }
  }
}

/** The references of each layer, by layer name. */
export function referencesOf({ result, ownerOf }: Project): Map<string, References> {
  const layers = new Map(result.layers.map(layer => [layer.name, emptyReferences()]));
  const uses = usesOf(result);
  for (const file of new Set([...result.files, ...uses.map(edge => edge.file)])) {
    const references = layers.get(ownerOf(file)?.name ?? '');
    if (references !== undefined) {
      addFile(references, file);
    }
  }
  for (const edge of uses) {
    const names = layers.get(edge.fromLayer)?.names;
    names?.import.add(edgeName(edge));
    names?.component.add(componentName(edgeName(edge)));
  }
  return layers;
}
