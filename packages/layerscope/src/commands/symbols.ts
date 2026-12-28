import { resolve } from 'pathe';

import { resolveFrom, SYMBOL_KINDS } from '#src/access.ts';
import type { SymbolKind } from '#src/access.ts';
import { analyze } from '#src/analyze/index.ts';
import { LayerscopeError } from '#src/errors.ts';
import { formatSymbols, isSymbolsFormat, SYMBOLS_FORMATS } from '#src/report/symbols.ts';
import { DEFAULT_SYMBOL_LIMIT, MAX_SYMBOL_LIMIT, symbolList } from '#src/symbol-list.ts';
import { currentDir, projectRoot, realPath } from '#src/utils/fs.ts';

import type { Cli, CommonFlags } from './shared.ts';
import { EXIT_CLEAN, textOption, toSource, withCommonOptions, writeNotes } from './shared.ts';

export interface SymbolsFlags extends CommonFlags {
  search?: unknown;
  from?: unknown;
  kind?: unknown;
  allowed?: unknown;
  limit?: unknown;
}

function toKind(value: string | undefined): SymbolKind | undefined {
  const kind = SYMBOL_KINDS.find(option => option === value);
  if (value !== undefined && kind === undefined) {
    throw new LayerscopeError(`Unknown kind "${value}". Use ${SYMBOL_KINDS.join(', ')}.`);
  }
  return kind;
}

function toLimit(value: unknown): number {
  const limit = value ?? DEFAULT_SYMBOL_LIMIT;
  const whole = typeof limit === 'number' && Number.isInteger(limit);
  if (!whole || limit < 1 || limit > MAX_SYMBOL_LIMIT) {
    throw new LayerscopeError(`--limit needs a whole number from 1 to ${MAX_SYMBOL_LIMIT}.`);
  }
  return limit;
}

/** The query of the flags; `--from` is read after the analysis, which knows the layers. */
function toQuery(
  flags: SymbolsFlags,
  rawArgs: string[],
): {
  search: string | undefined;
  from: string | undefined;
  kind: SymbolKind | undefined;
  limit: number;
  allowed: boolean;
} {
  const from = textOption('--from', flags.from, rawArgs);
  const allowed = Boolean(flags.allowed);
  if (allowed && from === undefined) {
    throw new LayerscopeError('--allowed needs --from: it says who wants to use the symbols.');
  }
  return {
    search: textOption('--search', flags.search, rawArgs),
    from,
    kind: toKind(textOption('--kind', flags.kind, rawArgs)),
    limit: toLimit(flags.limit),
    allowed,
  };
}

export async function symbols(
  root: string | undefined,
  flags: SymbolsFlags,
  rawArgs: string[],
): Promise<number> {
  const { format } = flags;
  if (!isSymbolsFormat(format)) {
    throw new LayerscopeError(`Unknown format "${format}". Use ${SYMBOLS_FORMATS.join(', ')}.`);
  }
  const { from, ...query } = toQuery(flags, rawArgs);
  const result = await analyze({
    rootDir: projectRoot(root),
    configFile: flags.config,
    prepare: flags.prepare,
    source: toSource(flags.source),
  });
  const list = symbolList(result, {
    ...query,
    // A path is from the current dir, as the file arguments of `check` are.
    from:
      from === undefined
        ? undefined
        : resolveFrom(from, result, input => realPath(resolve(currentDir(), input))),
  });
  process.stdout.write(formatSymbols(list, format, query.allowed));
  writeNotes(result, flags.verbose === true);
  return EXIT_CLEAN;
}

export function registerSymbols(cli: Cli): void {
  withCommonOptions(
    cli
      .command('symbols [root]', 'Find the components and auto-imports of the layers')
      .option('--search <text>', 'Words that the name or the path must have')
      .option('--from <from>', 'A layer or a file that wants to use them: adds a status')
      .option('--kind <kind>', `Only one kind: ${SYMBOL_KINDS.join(', ')}`)
      .option('--allowed', 'Leave out what --from may not use')
      .option('--limit <n>', `Most symbols to list, up to ${MAX_SYMBOL_LIMIT} (default: 50)`)
      .option('--format <format>', `Output format: ${SYMBOLS_FORMATS.join(', ')}`, {
        default: 'text',
      }),
  ).action(async (root: string | undefined, flags: SymbolsFlags) => {
    const code = await symbols(root, flags, cli.rawArgs);
    return code;
  });
}
