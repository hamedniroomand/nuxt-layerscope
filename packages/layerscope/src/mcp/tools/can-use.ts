import {
  checkLayer,
  checkSymbol,
  findNamedFile,
  findSymbol,
  layerNamed,
  reasonOf,
  resolveFrom,
  STATUSES,
} from '#src/access.ts';
import type { Found, From } from '#src/access.ts';
import type { ProjectSession } from '#src/mcp/session.ts';
import { ToolError } from '#src/mcp/types.ts';
import type { Tool } from '#src/mcp/types.ts';
import { similarNames } from '#src/symbol-list.ts';
import type { AnalyzeResult } from '#src/types.ts';

interface Project {
  result: AnalyzeResult;
  session: ProjectSession;
}

function symbolAnswer(to: string, found: Found, from: From, { result, session }: Project): object {
  const check = checkSymbol(to, found, from, result);
  const { edge, owner, status, allowed } = check;
  return {
    allowed,
    status,
    reason: reasonOf(check, result),
    from: {
      layer: from.layer.name,
      ...(from.file === null ? {} : { file: session.relative(from.file) }),
    },
    to: {
      layer: owner?.name ?? null,
      kind: found.kind,
      symbol: to,
      ...(edge.to === null ? {} : { file: session.relative(edge.to) }),
    },
  };
}

export const canUseTool: Tool = {
  name: 'can_use',
  title: 'May this file or layer use that symbol or layer?',
  description:
    'Whether a layer, or the layer of a file, may use a layer or a symbol (an auto-import, a ' +
    'component, a layout or a named middleware), and why not. It applies the rules of `check`: ' +
    '`allow`, scoped `allow` and `expose`. Ask before you use a symbol from another layer. For ' +
    'an unknown name, the error can give up to 3 names in `similar`.',
  inputSchema: {
    type: 'object',
    additionalProperties: false,
    required: ['from', 'to'],
    properties: {
      from: { type: 'string', description: 'A layer name, or a path of a file in the project.' },
      to: { type: 'string', description: 'A layer name, or a symbol name.' },
    },
  },
  outputSchema: {
    type: 'object',
    required: ['allowed', 'status', 'reason', 'from', 'to'],
    properties: {
      allowed: { type: 'boolean' },
      status: { type: 'string', enum: [...STATUSES] },
      reason: { type: 'string' },
      from: { type: 'object' },
      to: { type: 'object' },
    },
  },
  async run(args, session) {
    const result = await session.result();
    const from = resolveFrom(String(args.from), result, (input, layers) =>
      session.resolveFile(input, layers),
    );
    const to = String(args.to);
    const isLayer = layerNamed(result, to) !== undefined;
    const found = findSymbol(to, from, result) ?? (isLayer ? undefined : findNamedFile(to, result));
    if (found !== undefined) {
      return symbolAnswer(to, found, from, { result, session });
    }
    if (!isLayer) {
      const similar = similarNames(result, to, from);
      throw new ToolError(
        `"${to}" is not a layer or a known symbol.`,
        similar.length === 0 ? undefined : { similar },
      );
    }
    return checkLayer(from, to, result);
  },
};
