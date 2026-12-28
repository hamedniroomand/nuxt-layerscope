import type { SymbolTarget } from '#src/nuxt/symbols.ts';
import type { FileScan, ImportRef, Named } from '#src/scan/types.ts';
import type { Context, Edge, Finding, Layer, Reference, ReferenceKind } from '#src/types.ts';
import { lineColumn } from '#src/utils/position.ts';

import type { AnalysisEnv } from './analysis-env.ts';
import { CONTEXTS, contextOf } from './files.ts';
import type { ImportOutcome, ImportTarget } from './import-refs.ts';
import { edgeTarget, isIgnored, locateUse, lookupAutoImports, outcomesOf } from './import-refs.ts';
import { pageNameUses } from './page-names.ts';
import { GLOBALS_HINT, unresolvedName } from './unresolved-messages.ts';
import { urlEdges } from './url-edges.ts';

/** The files whose `h(CartSummary)` and JSX tags Nuxt changes to the component: its loader reads no others. */
const RENDER_FILE = /\.(?:vue|jsx|tsx)$/u;

export type { AnalysisEnv } from './analysis-env.ts';

/** Turns one file's scan into dependency edges and unresolved-reference findings. */
export class FileAnalysis {
  public readonly edges: Edge[] = [];
  /** Uses in a type position: `typeof x`, and `import type` when types are ignored. Not in `edges`. */
  public readonly typeEdges: Edge[] = [];
  public readonly unresolved: Finding[] = [];
  /** Uses of a server route or a page by URL. Not in `edges`: only the URL rules read them. */
  public urlEdges: Edge[] = [];
  /** Renders a component chosen at runtime, so any component may be used. */
  public hasDynamicComponent = false;
  /** Why part of the file is not read; `null` when all of it is. The first reason is kept. */
  public unread: string | null = null;
  private readonly seen = new Set<string>();
  public readonly file: string;
  private readonly source: string;
  private readonly layer: Layer;
  private readonly env: AnalysisEnv;
  private readonly context: Context;
  /** The contexts whose auto-imports a free identifier is looked up in, the file's own first. */
  private readonly contexts: Context[];

  /**
   * With `anyContext`, an identifier is also looked up in the other contexts. It is for the extra
   * files that `unused` reads: a file outside the source dirs can run in any context, and a missed
   * use lists a used symbol as unused.
   */
  public constructor(
    file: string,
    source: string,
    layer: Layer,
    env: AnalysisEnv,
    anyContext = false,
  ) {
    this.file = file;
    this.source = source;
    this.layer = layer;
    this.env = env;
    this.context = contextOf(file, layer);
    this.contexts = anyContext
      ? [this.context, ...CONTEXTS.filter(context => context !== this.context)]
      : [this.context];
  }

  public run(scan: FileScan): this {
    this.unread =
      scan.error === null ? (scan.unread.at(0)?.reason ?? null) : 'Could not parse file';
    if (scan.error !== null) {
      this.addUnresolved(
        '<parse error>',
        scan.error.offset,
        `Could not parse file: ${scan.error.message}`,
      );
      return this;
    }
    for (const part of scan.unread) {
      this.addUnresolved(part.symbol, part.offset, part.message, true);
    }
    this.addIdentifiers(scan);
    this.addComponents(scan);
    for (const use of pageNameUses(scan, this.env.table, this.context)) {
      this.addEdge(use.kind, use.name, use.offset, use.target);
    }
    this.addImports(scan);
    this.urlEdges = urlEdges(scan, this.env, {
      layer: this.layer.name,
      context: this.context,
      reference: (kind, symbol, offset) => this.reference(kind, symbol, offset),
    });
    return this;
  }

  private addAutoImports(
    name: string,
    offset: number,
    targets: SymbolTarget[],
    type = false,
  ): void {
    for (const target of targets) {
      this.addEdge('auto-import', name, offset, edgeTarget(target), undefined, type);
    }
  }

  private addIdentifiers(scan: FileScan): void {
    // Nuxt changes `h(CartSummary)` by its text, so a local or imported `CartSummary` is the
    // component too. Such a free name is then not an auto-import or a warning. The loader of Nuxt
    // is not in the Nitro build, so a server file keeps its names.
    const components = new Set<number>();
    const isRendered = RENDER_FILE.test(this.file) && this.context !== 'server';
    for (const ref of isRendered ? scan.renderArgs : []) {
      if (this.addComponentEdges(ref)) {
        components.add(ref.offset);
      }
    }
    for (const ref of scan.free) {
      if (components.has(ref.offset)) {
        continue;
      }
      const targets = lookupAutoImports(this.env.table, this.contexts, ref.name);
      if (targets.length > 0) {
        this.addAutoImports(ref.name, ref.offset, targets);
      } else if (!this.env.identifiers.has(ref.name)) {
        this.addUnresolved(
          ref.name,
          ref.offset,
          unresolvedName(ref.name, this.context, this.env.table),
        );
      }
    }
    // A `typeof x` in a type is a use for `unused` only: no finding, no edge for the rules.
    for (const ref of scan.typeFree) {
      this.addAutoImports(
        ref.name,
        ref.offset,
        lookupAutoImports(this.env.table, this.contexts, ref.name),
        true,
      );
    }
    // Template identifiers missing from the table are props, data or global properties.
    for (const ref of scan.templateIdents) {
      this.addAutoImports(
        ref.name,
        ref.offset,
        lookupAutoImports(this.env.table, this.contexts, ref.name),
      );
    }
  }

  private addComponents(scan: FileScan): void {
    // Vue's JSX plugin compiles a JSX tag to `resolveComponent()`; Nuxt resolves it outside Nitro.
    const jsxTags = RENDER_FILE.test(this.file) && this.context !== 'server' ? scan.jsxTags : [];
    for (const ref of [...scan.components, ...jsxTags]) {
      if (!this.addComponentEdges(ref) && !this.env.components.has(ref.name)) {
        this.addUnresolved(
          ref.name,
          ref.offset,
          `Nuxt has no component <${ref.name}>; ${GLOBALS_HINT}`,
        );
      }
    }
    for (const ref of scan.islands) {
      this.addComponentEdges(ref);
    }
    this.hasDynamicComponent =
      scan.dynamicComponents.length > 0 || scan.quietDynamicComponents.length > 0;
    for (const offset of scan.dynamicComponents) {
      this.addUnresolved(
        '<component :is>',
        offset,
        'Dynamic component bound to a runtime value cannot be resolved statically',
      );
    }
  }

  /** An edge to each file of a component name; `false` when the name is not a component. */
  private addComponentEdges({ name, offset }: Named): boolean {
    const targets = this.env.table.components.get(name) ?? [];
    // Each file of the name is a dependency: Nuxt can use one in the browser and one on the server.
    for (const { file, module } of targets) {
      this.addEdge('component', name, offset, { to: file, external: module });
    }
    return targets.length > 0;
  }

  private addImports(scan: FileScan): void {
    const ignoreTypes = this.env.typeImports === 'ignore';
    for (const ref of scan.imports) {
      // An unresolved path is reported even when the import is type-only.
      for (const outcome of outcomesOf(ref, this.file, this.contexts, this.env)) {
        if (!outcome.resolved) {
          this.addUnresolved(ref.specifier, ref.offset, outcome.message);
        } else if (ignoreTypes) {
          this.addIgnoringTypes(ref, outcome);
        } else {
          this.addEdge('import', outcome.symbol, ref.offset, outcome.target, outcome.names);
        }
      }
    }
  }

  /**
   * With `typeImports: 'ignore'`, the type-only part of an import makes no edge for the rules. It
   * is still a use for `unused`, so it goes to `typeEdges`.
   */
  private addIgnoringTypes(
    ref: ImportRef,
    outcome: Extract<ImportOutcome, { resolved: true }>,
  ): void {
    const { symbol, target } = outcome;
    if (isIgnored(ref, symbol)) {
      this.addEdge('import', symbol, ref.offset, target, outcome.names, true);
      return;
    }
    const names = outcome.names?.filter(name => !ref.typeNames.includes(name));
    this.addEdge('import', symbol, ref.offset, target, names);
  }

  private reference(kind: ReferenceKind, symbol: string, offset: number): Reference {
    return { file: this.file, ...lineColumn(this.source, offset), kind, symbol };
  }

  /** Only the first use of a symbol per file is recorded. */
  private firstSeen(key: string): boolean {
    if (this.seen.has(key)) {
      return false;
    }
    this.seen.add(key);
    return true;
  }

  private addEdge(
    kind: ReferenceKind,
    symbol: string,
    offset: number,
    target: ImportTarget,
    names?: string[],
    type = false,
  ): void {
    const edges = type ? this.typeEdges : this.edges;
    const use = { kind, symbol, fromLayer: this.layer.name };
    const used = locateUse(this.env, use, target);
    const { to, external, winner } = used;
    // A name can be two symbols (in two contexts); each target has its own edge.
    const key = `${kind}\0${symbol}\0${to ?? external}\0${winner ?? ''}`;
    if (!this.firstSeen(`${type ? 'type\0' : ''}${key}`)) {
      // A second import of the same file adds its names to the edge that stands for both.
      const known = edges.find(
        edge =>
          edge.kind === kind &&
          edge.symbol === symbol &&
          edge.to === to &&
          edge.winner === winner &&
          edge.external === external,
      );
      if (known?.names !== undefined && names !== undefined) {
        known.names = [...new Set([...known.names, ...names])];
      }
      if (known !== undefined && kind === 'import') {
        const { line, column } = this.reference(kind, symbol, offset);
        known.sites = [...(known.sites ?? []), { line, column }];
      }
      return;
    }
    edges.push({
      ...this.reference(kind, symbol, offset),
      fromLayer: this.layer.name,
      ...used,
      ...(names === undefined ? {} : { names }),
    });
  }

  private addUnresolved(symbol: string, offset: number, message: string, each = false): void {
    // Each unread part is its own finding, so the key has the offset. Only unread parts set `each`.
    const key = each ? `unresolved\0${symbol}\0${offset}` : `unresolved\0${symbol}`;
    if (this.env.unresolvedSeverity === 'off' || !this.firstSeen(key)) {
      return;
    }
    this.unresolved.push({
      rule: 'unresolved-reference',
      severity: this.env.unresolvedSeverity,
      file: this.file,
      ...lineColumn(this.source, offset),
      symbol,
      fromLayer: this.layer.name,
      toLayer: null,
      target: null,
      ...(each ? { unread: true as const } : {}),
      message,
    });
  }
}
