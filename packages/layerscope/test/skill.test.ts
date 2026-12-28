import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vite-plus/test';

import { TOOLS } from '#src/mcp/tools/index.ts';

import { skillProblems } from './skill-names.ts';

const skill = readFileSync(new URL('../skills/nuxt-layerscope/SKILL.md', import.meta.url), 'utf8');

describe('the agent skill', () => {
  it('has a name, a description and at most 150 lines', () => {
    const frontmatter = /^---\n(?<body>.*?)\n---\n/su.exec(skill)?.groups?.body ?? '';
    expect(frontmatter).toMatch(/^name: nuxt-layerscope$/mu);
    expect(frontmatter).toMatch(/^description: .*Use it .*(?:before|after).+$/mu);
    expect(skill.trimEnd().split('\n').length).toBeLessThanOrEqual(150);
  });

  it('names only commands, flags and MCP tools that exist', () => {
    expect(skillProblems(skill)).toEqual([]);
  });

  it('names every MCP tool', () => {
    for (const tool of TOOLS) {
      expect(skill).toContain(`\`${tool.name}(`);
    }
  });
});

describe('the check of the names', () => {
  it.each([
    ['a command that does not exist', 'Run `npx nuxt-layerscope symbols`.'],
    ['a command without its prefix', 'Run `symbols`.'],
    ['a flag that does not exist', 'Run `npx nuxt-layerscope check --fast`.'],
    ['a flag of another command', 'Run `npx nuxt-layerscope check --allow-dirty`.'],
    ['a flag without a command', 'Never use `--allow-dirty`.'],
    ['a flag in prose', 'Never use --allow-dirty here.'],
    ['a flag in a code block', '```bash\nnpx nuxt-layerscope graph --apply\n```'],
    ['an MCP tool that does not exist', 'Call `affected(file)`.'],
    ['an input that a tool does not have', 'Call `can_use(from, symbol)`.'],
    ['a bare command with another prefix', 'Run `layerscope chek`.'],
  ])('finds %s', (_, text) => {
    expect(skillProblems(text)).not.toEqual([]);
  });
});
