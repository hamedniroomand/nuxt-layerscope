import { pathToFileURL } from 'node:url';

import { getLayerDirectories, resolveModule, useLogger } from '@nuxt/kit';
import { join, resolve } from 'pathe';
import { glob } from 'tinyglobby';

import { readServerReExports } from '#src/nuxt/server-types.ts';
import { createNuxtIgnore } from '#src/registry/nuxt-ignore.ts';
import type { RegistryImportDir, ShadowedFile } from '#src/registry/schema.ts';

import { loadUnimport } from './import-dirs.ts';
import { NitroImports, activeImports, aliasedFile, shadowedImports } from './imports.ts';
import type { NitroRead } from './imports.ts';
import type { Nitro, Nuxt, Unimport, UnimportImport } from './nuxt.ts';
import { readNuxtIgnore } from './nuxt.ts';

/** The files that Nuxt scans in `server/utils`. */
const SERVER_UTILS = ['utils/*.{mts,cts,ts,mjs,cjs,js}', 'utils/*/index.{mts,cts,ts,mjs,cjs,js}'];

export function noServerImportsWarning(nuxtVersion: string): string {
  return `nuxt-layerscope found no server auto-imports on Nuxt ${nuxtVersion}, but a layer has files in "server/utils". "layerscope check" can report their names as unresolved.`;
}

/** The part of the server build description of Nuxt 5 that the module reads. */
export interface ServerBuild {
  imports?: () => Promise<UnimportImport[]>;
}

export type LoadServerBuild = (nuxt: Nuxt) => Promise<ServerBuild>;

/** `useServerBuild()` of the kit that the Nuxt of the project uses. It is marked `@internal`. */
async function loadServerBuild(nuxt: Nuxt): Promise<ServerBuild> {
  const from = pathToFileURL(join(nuxt.options.rootDir, 'package.json'));
  const nuxtPath = resolveModule('nuxt', { url: from });
  const path = resolveModule('@nuxt/kit/internal', { url: pathToFileURL(nuxtPath) });
  const kit = (await import(pathToFileURL(path).href)) as {
    useServerBuild: (context: Nuxt) => ServerBuild;
  };
  return kit.useServerBuild(nuxt);
}

/** The imports of the server builder, or `null` when this Nuxt cannot give them. */
async function fromBuilder(nuxt: Nuxt, load: LoadServerBuild): Promise<UnimportImport[] | null> {
  try {
    const build = await load(nuxt);
    const imports = await build.imports?.();
    return imports?.filter(entry => entry.type !== true && entry.disabled !== true) ?? null;
  } catch {
    // The function is internal and can change. The generated types are the fallback.
    return null;
  }
}

/**
 * The exports of each file of the server scan. The server builder gives only the auto-imports that
 * it uses, and the files that lose a name come from here.
 */
async function scanFiles(nuxt: Nuxt, dirs: RegistryImportDir[]): Promise<UnimportImport[]> {
  const loaded = await loadUnimport(nuxt.options.rootDir);
  const scan = loaded.kind === 'ok' ? loaded.unimport.scanExports : undefined;
  if (scan === undefined) {
    return [];
  }
  const isIgnored = createNuxtIgnore(readNuxtIgnore(nuxt));
  const files = new Set(dirs.flatMap(dir => dir.files).filter(file => !isIgnored(file)));
  const scanned = await Promise.all(
    [...files].map(async file => {
      const exports = await scan(file, false);
      return exports;
    }),
  );
  return scanned.flat();
}

/** An instance with the slice that `shadowedImports()` reads. */
function contextOf(used: UnimportImport[], all: UnimportImport[]): Unimport {
  return {
    getImports: async (): Promise<UnimportImport[]> => {
      const imports = await Promise.resolve(used);
      return imports;
    },
    getInternalContext: () => ({ dynamicImports: all }),
  };
}

async function hasServerUtils(nuxt: Nuxt): Promise<boolean> {
  const found = await Promise.all(
    getLayerDirectories(nuxt).map(async dirs => {
      const files = await glob(SERVER_UTILS, { cwd: dirs.server, ignore: ['**/*.d.*'] });
      return files;
    }),
  );
  return found.some(files => files.length > 0);
}

/**
 * The server auto-imports. Nitro 2 has them in its own unimport (Nuxt 3 and 4). Without it, the
 * server builder of Nuxt has them (Nuxt 5), and `types/server-imports.d.ts` is the fallback. The
 * module picks by what is there and not by the version of Nuxt.
 */
export class ServerImports {
  private readonly nuxt: Nuxt;
  private readonly load: LoadServerBuild;
  private readonly nitroImports = new NitroImports();
  private warned = false;
  /** The last read needed the types file, and Nuxt did not write it yet. */
  public awaitsTypes = false;

  public constructor(nuxt: Nuxt, load: LoadServerBuild = loadServerBuild) {
    this.nuxt = nuxt;
    this.load = load;
  }

  /** See `NitroImports.start`. */
  public async start(nitro: Nitro): Promise<void> {
    await this.nitroImports.start(nitro.unimport);
  }

  /** `dirs` are the dirs of the server scan, from the same collect. */
  public async read(nitro: Nitro | null, dirs: RegistryImportDir[]): Promise<NitroRead> {
    const read = await this.readFrom(nitro, dirs);
    await this.report(nitro, read.imports);
    return read;
  }

  private async readFrom(nitro: Nitro | null, dirs: RegistryImportDir[]): Promise<NitroRead> {
    this.awaitsTypes = false;
    // `false` means that the user turned the server auto-imports off.
    if (nitro === null || nitro.unimport !== undefined || nitro.options.imports === false) {
      const read = await this.nitroImports.read(nitro?.unimport, this.nuxt.options.rootDir);
      return read;
    }
    const imports = (await fromBuilder(this.nuxt, this.load)) ?? (await this.fromTypes());
    const scanned = await scanFiles(this.nuxt, dirs);
    const known = nitro.options.imports?.imports ?? [];
    return { imports, context: contextOf(imports, [...known, ...scanned]) };
  }

  private async fromTypes(): Promise<UnimportImport[]> {
    const entries = readServerReExports(this.nuxt.options.buildDir);
    this.awaitsTypes = entries === null;
    const imports = await activeImports(contextOf(entries ?? [], []));
    return imports;
  }

  /** Says so when there is no result, so that the errors of `check` have a cause. */
  private async report(nitro: Nitro | null, imports: UnimportImport[]): Promise<void> {
    // While the types are missing, a later write reads them. Nuxt 5 without the `nitro` package
    // has no Nitro at all, and then the note is printed too.
    const off = nitro?.options.imports === false || this.awaitsTypes;
    if (this.warned || off || imports.length > 0 || !(await hasServerUtils(this.nuxt))) {
      return;
    }
    this.warned = true;
    useLogger('nuxt-layerscope').warn(noServerImportsWarning(this.nuxt._version));
  }

  /** Reports the missing types after the last try. */
  public async reportMissingTypes(): Promise<void> {
    if (this.awaitsTypes) {
      this.awaitsTypes = false;
      await this.report(null, []);
    }
  }
}

/**
 * The server auto-imports that Nitro or the server builder does not use. Only a file in a server
 * dir is kept: the scan also has `shared/utils`, where the app can use another file.
 */
export async function shadowedServerImports(
  nitro: Nitro | null,
  context: Unimport | undefined,
  aliases: Record<string, string>,
): Promise<ShadowedFile[]> {
  const dirs = (nitro?.options.scanDirs ?? []).map(dir => `${resolve(dir)}/`);
  const shadowed = await shadowedImports(context ?? null, path => aliasedFile(path, aliases));
  return shadowed.filter(entry => dirs.some(dir => entry.file.startsWith(dir)));
}
