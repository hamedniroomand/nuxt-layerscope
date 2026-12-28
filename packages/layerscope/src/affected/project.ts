import type { OwnerLookup } from '#src/nuxt/owner.ts';
import { createOwnerLookup } from '#src/nuxt/owner.ts';
import type { AnalyzeResult, Layer } from '#src/types.ts';
import { isDirectory } from '#src/utils/fs.ts';

/** The layers of one result, with the lookup of the layer of a path. */
export interface Project {
  result: AnalyzeResult;
  root: Layer | undefined;
  ownerOf: OwnerLookup;
}

export function projectOf(result: AnalyzeResult): Project {
  return {
    result,
    root: result.layers.find(layer => layer.root === result.rootDir),
    ownerOf: createOwnerLookup(result.layers),
  };
}

export function isInProject({ result }: Project, file: string): boolean {
  return file.startsWith(`${result.rootDir}/`);
}

/**
 * The layers that own a changed path. A file of the project that no layer owns counts for `root`.
 * Git lists a submodule as one path, which is a dir: then each layer in it changed.
 */
export function layersOfPath(project: Project, file: string): Layer[] {
  const { result, ownerOf, root } = project;
  const dir = isDirectory(file);
  const owner =
    ownerOf(dir ? `${file}/.` : file) ?? (isInProject(project, file) ? root : undefined);
  const inside = dir ? result.layers.filter(layer => layer.root.startsWith(`${file}/`)) : [];
  return owner === undefined ? inside : [owner, ...inside];
}
