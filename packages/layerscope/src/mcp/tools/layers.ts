import { layerList } from '#src/layer-list.ts';
import type { Tool } from '#src/mcp/types.ts';

export const layersTool: Tool = {
  name: 'layers',
  title: 'List the layers',
  description:
    'The layers of the project, highest priority first (`priority` 1 wins when two layers define ' +
    'the same name): where each one comes from (`from`), what it may use (`allow`: null means ' +
    'unrestricted), what it makes public (`expose`: null means all of it), and how many files of ' +
    'other layers it overrides (`replaces`: null without the registry). Also the rule ' +
    'severities, and the preset (null without one) with the base layers that it picked.',
  inputSchema: { type: 'object', additionalProperties: false, properties: {} },
  outputSchema: {
    type: 'object',
    required: ['layers', 'rules'],
    properties: {
      layers: { type: 'array' },
      rules: { type: 'object' },
      preset: {
        type: ['object', 'null'],
        description: 'The preset as { name, base }, or null without one.',
        properties: {
          name: { type: 'string' },
          base: { type: 'array', items: { type: 'string' } },
        },
      },
    },
  },
  async run(_args, session) {
    return { ...layerList(await session.result()) };
  },
};
