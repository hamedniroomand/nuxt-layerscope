import { resolve } from 'pathe';

import { effectiveConfig } from '#src/config/effective.ts';
import { loadConfigSync } from '#src/config/load.ts';
import { nameLayers } from '#src/nuxt/layers.ts';
import { readRegistry } from '#src/registry/read.ts';
import { realPath } from '#src/utils/fs.ts';

import type { ProjectData } from './project-data.ts';
import { projectData } from './project-data.ts';

export interface Project extends ProjectData {
  rootDir: string;
}

export type ProjectLoad = { ok: true; project: Project } | { ok: false; message: string };

/** Config, layers and symbols of a project, from its registry; Nuxt itself is never loaded. */
export function loadProject(rootDir: string): ProjectLoad {
  const fileConfig = loadConfigSync(rootDir);
  const buildDir = realPath(resolve(rootDir, fileConfig.buildDir ?? '.nuxt'));
  const read = readRegistry(buildDir);
  if (read.kind !== 'ok') {
    return {
      ok: false,
      message: `${read.file} is missing or from another nuxt-layerscope release. Add "nuxt-layerscope" to "modules" in nuxt.config and run "nuxi prepare".`,
    };
  }
  const config = effectiveConfig(fileConfig, read.registry.config);
  const layers = nameLayers(read.registry.layers, rootDir, config);
  return {
    ok: true,
    project: { rootDir, ...projectData(read.registry, config, layers, buildDir) },
  };
}
