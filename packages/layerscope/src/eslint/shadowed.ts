import { existsSync } from 'node:fs';

import { isAbsolute } from 'pathe';

import type { OwnerLookup } from '#src/nuxt/owner.ts';
import type { Registry } from '#src/registry/schema.ts';
import { shadowedFileFindings, shadowedFindings } from '#src/rules/shadowed.ts';
import type { Finding, LayerscopeConfig } from '#src/types.ts';

/** The shadowed findings of a project, by the file that loses. */
export type ShadowedByFile = Map<string, Finding[]>;

/** Made once for each loaded project, so linting a file is only a lookup. */
export function shadowedByFile(
  registry: Registry,
  ownerOf: OwnerLookup,
  config: LayerscopeConfig,
): ShadowedByFile {
  const byFile: ShadowedByFile = new Map();
  for (const finding of [
    ...shadowedFindings(registry, ownerOf, config),
    ...shadowedFileFindings(registry, ownerOf, config),
  ]) {
    byFile.set(finding.file, [...(byFile.get(finding.file) ?? []), finding]);
  }
  return byFile;
}

/**
 * Whether both files are still there. A file can be removed while the editor runs and the registry
 * stays the same. A winner that is not a path, such as `vue`, is not looked up.
 */
export function isCurrent({ file, target }: Finding): boolean {
  return existsSync(file) && (target === null || !isAbsolute(target) || existsSync(target));
}
