import { createCli } from '#src/cli.ts';
import { TOOLS } from '#src/mcp/tools/index.ts';

/**
 * Code spans of the skill that are not a command or a tool: keys of the config, fields and actions
 * of a finding, files and exit codes. A span that is not here must be a command or a tool, so a
 * renamed one cannot stay in the skill.
 */
const TERMS = new Set([
  ...'allow expose overrides overridable shadowed-* rules globals ignore layerscope import error'.split(
    ' ',
  ),
  ...'rule file symbol fromLayer toLayer suggestion message'.split(' '),
  ...'status allowed not-allowed not-exposed move leave shared check 0 1 2 layerscope.config.ts nuxt.config'.split(
    ' ',
  ),
  'npx nuxi prepare',
]);

const PREFIX = 'npx nuxt-layerscope ';

/** `--flag` names that a command takes, as the CLI defines them. */
function flagsOf(name: string): string[] | null {
  const cli = createCli();
  const command = cli.commands.find(candidate => candidate.name === name);
  if (command === undefined) {
    return null;
  }
  const options = [...cli.globalCommand.options, ...command.options];
  return options.flatMap(option => option.rawName.match(/--[\w-]+/gu) ?? []);
}

function commandProblems(span: string): string[] {
  const [name, ...rest] = span.slice(PREFIX.length).split(/\s+/u);
  const flags = flagsOf(name);
  if (flags === null) {
    return [`no command "${name}": ${span}`];
  }
  return rest
    .filter(word => word.startsWith('-') && !flags.includes(word.split('=')[0]))
    .map(word => `"${name}" has no flag "${word}": ${span}`);
}

/** A tool is written with its inputs, such as `can_use(from, to)`. */
function toolProblems(name: string, inputs: string, span: string): string[] {
  const tool = TOOLS.find(candidate => candidate.name === name);
  if (tool === undefined) {
    return [`no MCP tool "${name}": ${span}`];
  }
  const known = Object.keys((tool.inputSchema as { properties: object }).properties);
  return inputs
    .split(',')
    .map(input => input.trim())
    .filter(input => input !== '' && !known.includes(input))
    .map(input => `the tool "${name}" has no input "${input}": ${span}`);
}

function spanProblems(span: string): string[] {
  if (span.startsWith(PREFIX)) {
    return commandProblems(span);
  }
  const call = /^(?<name>\w+)\((?<inputs>[^)]*)\)$/u.exec(span)?.groups;
  if (call !== undefined) {
    return toolProblems(call.name, call.inputs, span);
  }
  return TERMS.has(span) ? [] : [`not a command, a tool or a known term: ${span}`];
}

/** What a Markdown text names that the CLI or the MCP server does not have. */
export function skillProblems(markdown: string): string[] {
  const blocks: string[] = [];
  const spans: string[] = [];
  const prose = markdown
    .replaceAll(/^```\w*\n(?<code>.*?)^```$/gmsu, (_, code: string) => {
      blocks.push(...code.split('\n').filter(line => line.trim() !== ''));
      return '';
    })
    .replaceAll(/`(?<span>[^`]+)`/gu, (_, span: string) => {
      spans.push(span.replaceAll(/\s+/gu, ' '));
      return '';
    });
  // Outside code, nothing checks a name, so a command or a flag must not be there.
  const loose = prose.match(
    /(?<=\s)--[a-z][\w-]*|\blayerscope (?:layers|symbols|plan|check|fix|why|graph|mcp)\b/gu,
  );
  return [
    ...(loose ?? []).map(text => `outside code: ${text}`),
    ...[...blocks, ...spans].flatMap(span => spanProblems(span)),
  ];
}
