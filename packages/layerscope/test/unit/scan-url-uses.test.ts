import { describe, expect, it } from 'vite-plus/test';

import { scanFile } from '#src/scan/index.ts';
import type { FileScan } from '#src/scan/types.ts';

/** `kind METHOD /path` for each use; a `${}` shows as `*`, and a method that is not fixed as `?`. */
function usesOf(scan: FileScan): string[] {
  return scan.urlUses.map(use => {
    const method = use.kind === 'route' ? `${use.method ?? '?'} ` : '';
    return `${use.kind} ${method}/${use.segments.map(part => part ?? '*').join('/')}`;
  });
}

const script = (code: string): string[] => usesOf(scanFile(code, '/app/x.ts'));
const vue = (source: string): string[] => usesOf(scanFile(source, '/app/x.vue'));

describe('the server routes that a script calls', () => {
  it.each([
    [`$fetch('/api/a')`, 'route GET /api/a'],
    [`$fetch.raw('/api/a')`, 'route GET /api/a'],
    [`useFetch('/api/a')`, 'route GET /api/a'],
    [`useLazyFetch('/api/a/')`, 'route GET /api/a'],
    [`event.$fetch('/api/a')`, 'route GET /api/a'],
    [`useFetch(() => '/api/a')`, 'route GET /api/a'],
    [`useFetch(function () { return '/api/a'; })`, 'route GET /api/a'],
    [`useFetch(() => \`/api/a/\${id}\`)`, 'route GET /api/a/*'],
    [`$fetch(\`/api/a/\${id}/b\`)`, 'route GET /api/a/*/b'],
    [`$fetch('/api/a?x=1#y')`, 'route GET /api/a'],
    [`$fetch(\`/api/a?id=\${id}\`)`, 'route GET /api/a'],
    [`$fetch(('/api/a' as const))`, 'route GET /api/a'],
    [`$fetch('/api/a', { method: 'post' })`, 'route POST /api/a'],
    [`$fetch('/api/a', { method })`, 'route ? /api/a'],
    [`$fetch('/api/a', { method: name })`, 'route ? /api/a'],
    [`$fetch('/api/a', { ...options })`, 'route ? /api/a'],
    [`$fetch('/api/a', options)`, 'route ? /api/a'],
    [`$fetch('/api/a', { query: { id } })`, 'route GET /api/a'],
    [`import { useFetch } from '#imports';\nuseFetch('/api/a')`, 'route GET /api/a'],
    [`navigateTo('/admin')`, 'page /admin'],
    [`navigateTo(\`/admin/\${id}\`)`, 'page /admin/*'],
  ])('reads %s', (code, expected) => {
    expect(script(code)).toEqual([expected]);
  });

  it.each([
    `$fetch('https://example.com/api/a')`,
    `$fetch('//example.com/api/a')`,
    `$fetch('api/a')`,
    `$fetch('/api/a', { baseURL: '/x' })`,
    `useFetch('/api/a', { $fetch: api })`,
    `$fetch(\`/api/\${a}-\${b}\`)`,
    `$fetch(\`/api/a\${suffix}\`)`,
    `$fetch(\`\${base}/api/a\`)`,
    `$fetch('/api/' + id)`,
    `$fetch(url)`,
    `useFetch(() => { const a = 1; return '/api/a'; })`,
    `useFetch(() => ready ? '/api/a' : null)`,
    `const useFetch = createUseFetch();\nuseFetch('/api/a')`,
    `import { useFetch } from './own';\nuseFetch('/api/a')`,
    `function go(navigateTo) { navigateTo('/admin'); }`,
    `api.fetch('/api/a')`,
    `router.push('/admin')`,
    `navigateTo({ path: '/admin' })`,
  ])('skips %s', code => {
    expect(script(code)).toEqual([]);
  });
});

describe('the URLs that a Vue file uses', () => {
  it('reads `to` and `href` of <NuxtLink>, fixed and bound', () => {
    expect(
      vue(`<template>
  <NuxtLink to="/a">a</NuxtLink>
  <nuxt-link href="/b">b</nuxt-link>
  <LazyNuxtLink :to="'/c'">c</LazyNuxtLink>
  <NuxtLink v-bind:to="\`/d/\${id}\`">d</NuxtLink>
  <NuxtLink to="/e" href="/not">e</NuxtLink>
  <NuxtLink :to="target">skip</NuxtLink>
  <NuxtLink :to="{ path: '/skip' }">skip</NuxtLink>
  <NuxtLink to="https://example.com">skip</NuxtLink>
  <a href="/skip">skip</a>
</template>`),
    ).toEqual(['page /a', 'page /b', 'page /c', 'page /d/*', 'page /e']);
  });

  it('reads the calls in template expressions', () => {
    expect(
      vue(`<template>
  <button @click="navigateTo('/a')">a</button>
  <button @click="count++; $fetch('/api/b', { method: 'POST' })">b</button>
</template>`),
    ).toEqual(['page /a', 'route POST /api/b']);
  });

  it('skips a name in the template that the script binds itself', () => {
    expect(
      vue(`<script setup>
function navigateTo() {}
</script>
<template><button @click="navigateTo('/a')">a</button></template>`),
    ).toEqual([]);
  });

  it('reads <NuxtLink> in JSX', () => {
    expect(
      usesOf(
        scanFile(
          `export default () => [<NuxtLink to="/a" />, <NuxtLink to={'/b'} />, <a href="/c" />];`,
          '/app/x.tsx',
        ),
      ),
    ).toEqual(['page /a', 'page /b']);
  });
});
