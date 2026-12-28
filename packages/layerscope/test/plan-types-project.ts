import { rmSync } from 'node:fs';

import { empty, write } from './fix-project.ts';

const roots: string[] = [];

/** Removes the projects of the test. */
export function removeProjects(): void {
  for (const root of roots.splice(0)) {
    rmSync(root, { recursive: true, force: true });
  }
}

/** A project with these files, and auto-imports and components that the generated types name. */
export function project(
  layers: string,
  files: Record<string, string>,
  declared: { imports?: Record<string, string>; components?: Record<string, string> } = {},
): string {
  const root = empty(layers);
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    write(root, path, content);
  }
  const imports = Object.entries(declared.imports ?? {}).map(
    ([name, file]) =>
      `  const ${name}: typeof import('../../${file.replace(/\.ts$/u, '')}').${name}`,
  );
  write(
    root,
    '.nuxt/types/imports.d.ts',
    `export {}\ndeclare global {\n${imports.join('\n')}\n}\n`,
  );
  const components = Object.entries(declared.components ?? {}).map(
    ([name, file]) => `export const ${name}: typeof import("../${file}")['default']`,
  );
  write(root, '.nuxt/components.d.ts', `${components.join('\n')}\n`);
  write(
    root,
    '.nuxt/tsconfig.json',
    JSON.stringify({ compilerOptions: { paths: { '~/*': ['../app/*'] } } }),
  );
  return root;
}

/** A project that the test removes, with only the config. */
export function emptyProject(layers: string): string {
  const root = empty(layers);
  roots.push(root);
  return root;
}

export const ROOT = "root: { path: '.' }";

export const FN = (name: string): string => `export const ${name} = () => 1;\n`;
