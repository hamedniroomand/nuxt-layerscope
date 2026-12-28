import { resolveFrom, SYMBOL_KINDS } from '#src/access.ts';
import type { SymbolKind } from '#src/access.ts';
import { ToolError } from '#src/mcp/types.ts';
import type { Tool } from '#src/mcp/types.ts';
import { MAX_SYMBOL_LIMIT, symbolList } from '#src/symbol-list.ts';

export const symbolsTool: Tool = {
  name: 'symbols',
  title: 'Find what exists and may be used',
  description:
    'The components and auto-imports that the layers of the project have, also layouts and named ' +
    'middleware with the registry. Call it before you write a new component or composable. With ' +
    '`from`, each one has the `status` that `can_use` gives; the ones that may be used come ' +
    'first. A symbol with `allowed: false` exists: do not write a copy of it.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    properties: {
      search: {
        type: 'string',
        description: 'Words that the name or the path must have. Without case, no fuzzy search.',
      },
      from: { type: 'string', description: 'A layer name, or a path of a file in the project.' },
      kind: { type: 'string', enum: [...SYMBOL_KINDS] },
      allowed: { type: 'boolean', description: 'Leave out what `from` may not use.' },
      limit: { type: 'integer', minimum: 1, maximum: MAX_SYMBOL_LIMIT, description: 'Default 50.' },
    },
  },
  outputSchema: {
    type: 'object',
    required: ['from', 'symbols', 'total', 'mayUse', 'omitted'],
    properties: {
      from: { type: ['object', 'null'] },
      symbols: { type: 'array' },
      total: { type: 'integer' },
      mayUse: { type: ['integer', 'null'] },
      omitted: { type: 'integer' },
    },
  },
  async run(args, session) {
    const { search, from, kind, allowed, limit } = args as {
      search?: string;
      from?: string;
      kind?: SymbolKind;
      allowed?: boolean;
      limit?: number;
    };
    if (allowed === true && from === undefined) {
      throw new ToolError('allowed needs from: it says who wants to use the symbols.');
    }
    const result = await session.result();
    const who =
      from === undefined
        ? undefined
        : resolveFrom(from, result, (input, layers) => session.resolveFile(input, layers));
    return { ...symbolList(result, { search, kind, allowed, limit, from: who }) };
  },
};
