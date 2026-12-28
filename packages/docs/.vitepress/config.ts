import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';

import { defineConfig } from 'vitepress';
import llmstxt from 'vitepress-plugin-llms';

import { icon } from './icons.ts';

const { version } = JSON.parse(
  readFileSync(new URL('../../layerscope/package.json', import.meta.url), 'utf8'),
) as { version: string };
const REPOSITORY = 'https://github.com/hamedniroomand/nuxt-layerscope';
const SITE = 'https://layerscope.kitdev.space/';
const BASE = '/';
const TITLE = 'layerscope';
const DESCRIPTION =
  'A linter for Nuxt layer boundaries, for Nuxt 3 and 4. layerscope resolves auto-imports, components and server utils the way Nuxt does, and fails CI when a layer uses one it is not allowed to.';

function link(name: string, text: string, path: string): { text: string; link: string } {
  return { text: icon(name) + text, link: path };
}

export default defineConfig({
  title: TITLE,
  titleTemplate: ':title · layerscope',
  description: DESCRIPTION,
  lang: 'en-US',
  base: BASE,
  cleanUrls: true,
  lastUpdated: true,
  srcExclude: ['scripts/**'],
  sitemap: { hostname: SITE },

  transformPageData(pageData) {
    if (pageData.isNotFound === true) {
      return;
    }
    // Same URL form as the sitemap: no `.html`, folder index pages end with a slash.
    const path = pageData.relativePath.replace(/(?:^|\/)index\.md$/u, '/').replace(/\.md$/u, '');
    const url = new URL(path.replace(/^\//u, ''), SITE).href;
    pageData.frontmatter.head ??= [];
    (pageData.frontmatter.head as unknown[]).push(
      ['link', { rel: 'canonical', href: url }],
      ['meta', { property: 'og:url', content: url }],
    );
    // Google reads the site name in search results mainly from WebSite data on the home page.
    if (pageData.relativePath === 'index.md') {
      (pageData.frontmatter.head as unknown[]).push([
        'script',
        { type: 'application/ld+json' },
        JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: TITLE,
          url: SITE,
        }),
      ]);
    }
  },

  buildEnd({ outDir }) {
    const schema = new URL('../../layerscope/schema/report-1.json', import.meta.url);
    mkdirSync(`${outDir}/schema`, { recursive: true });
    copyFileSync(schema, `${outDir}/schema/report-1.json`);
  },

  vite: {
    // The plugin is typed against a different copy of Vite than VitePress uses.
    plugins: [
      llmstxt({
        domain: SITE.replace(/\/$/u, ''),
        title: TITLE,
        description: DESCRIPTION,
      }) as never,
    ],
  },

  head: [
    ['link', { rel: 'preconnect', href: 'https://fonts.googleapis.com' }],
    ['link', { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' }],
    [
      'link',
      {
        rel: 'stylesheet',
        href: 'https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Geist:wght@400..700&family=Geist+Mono:wght@400..600&display=swap',
      },
    ],
    ['link', { rel: 'icon', type: 'image/svg+xml', href: `${BASE}logo.svg` }],
    ['meta', { name: 'theme-color', content: '#5b50f0' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: TITLE }],
    ['meta', { property: 'og:title', content: 'layerscope · Linter for Nuxt layer boundaries' }],
    ['meta', { property: 'og:description', content: DESCRIPTION }],
    ['meta', { property: 'og:image', content: `${SITE}og-image.png` }],
    ['meta', { property: 'og:image:width', content: '1200' }],
    ['meta', { property: 'og:image:height', content: '630' }],
    [
      'meta',
      { property: 'og:image:alt', content: 'layerscope: a linter for Nuxt layer boundaries' },
    ],
    ['meta', { name: 'twitter:card', content: 'summary_large_image' }],
    ['meta', { name: 'twitter:title', content: 'layerscope · Linter for Nuxt layer boundaries' }],
    ['meta', { name: 'twitter:description', content: DESCRIPTION }],
    ['meta', { name: 'twitter:image', content: `${SITE}og-image.png` }],
    [
      'script',
      {
        defer: '',
        src: 'https://umami.niroomand.dev/script.js',
        'data-website-id': '70cf5b0a-7367-42aa-9855-302f736063ce',
        'data-domains': new URL(SITE).hostname,
      },
    ],
  ],

  markdown: {
    theme: { light: 'github-light', dark: 'github-dark' },
    config(md) {
      const fence = md.renderer.rules.fence;
      if (fence === undefined) {
        return;
      }
      // VitePress strips `[title]` from a fence's info before rendering, so keep it at parse time.
      md.core.ruler.push('ls-fence-title', state => {
        for (const token of state.tokens) {
          const title = token.type === 'fence' ? /\[(.+?)\]/u.exec(token.info)?.[1] : undefined;
          if (title !== undefined) {
            token.meta = { ...(token.meta as object | null), title };
          }
        }
      });
      // A ```mermaid block becomes a diagram. A ```ts [nuxt.config.ts] block shows the file
      // name where VitePress would show the language. The theme shows that name as a title bar.
      md.renderer.rules.fence = (tokens, index, options, env, self): string => {
        const token = tokens[index];
        if (token.info.trim() === 'mermaid') {
          return `<Mermaid code="${encodeURIComponent(token.content)}" />`;
        }
        const html = fence(tokens, index, options, env, self);
        const title = (token.meta as { title?: string } | null)?.title;
        if (title === undefined) {
          return html;
        }
        // A file in a sample layer takes the color of that layer.
        const layer = /layers\/(shared|auth|shop|admin)\//u.exec(title)?.[1];
        const attribute = layer === undefined ? '' : ` data-layer="${layer}"`;
        return (
          html
            .replace(/^<div class="language-/u, `<div${attribute} class="ls-titled language-`)
            // Escape the title, and v-pre stops Vue from reading `{{ }}` in it as a template.
            .replace(
              /<span class="lang">.*?<\/span>/u,
              () => `<span class="lang" v-pre>${md.utils.escapeHtml(title)}</span>`,
            )
        );
      };
    },
  },

  themeConfig: {
    logo: '/logo.svg',
    siteTitle: TITLE,

    nav: [
      { text: 'Guide', link: '/guide/what-is-layerscope', activeMatch: '/guide/' },
      { text: 'Reference', link: '/reference/cli', activeMatch: '/reference/' },
      { text: 'Contributing', link: '/contributing/development', activeMatch: '/contributing/' },
      {
        text: `v${version}`,
        items: [
          { text: 'Changelog', link: `${REPOSITORY}/blob/main/packages/layerscope/CHANGELOG.md` },
          { text: 'Releases', link: `${REPOSITORY}/releases` },
          { text: 'npm', link: 'https://www.npmjs.com/package/nuxt-layerscope' },
        ],
      },
    ],

    sidebar: {
      '/guide/': [
        {
          text: 'Introduction',
          items: [
            link('compass', 'What is layerscope?', '/guide/what-is-layerscope'),
            link('rocket', 'Getting started', '/guide/getting-started'),
          ],
        },
        {
          text: 'Essentials',
          items: [
            link('layers', 'Nuxt layers', '/guide/layers'),
            link('package', 'Nuxt module', '/guide/nuxt-module'),
            link('archive', 'Baseline', '/guide/baseline'),
            link('arrow-right', 'Move a feature into a layer', '/guide/move-a-feature'),
            link('git-pull-request', 'Check layer boundaries in CI', '/guide/ci'),
          ],
        },
        {
          text: 'Tools',
          items: [
            link('search', 'Explore dependencies', '/guide/explore'),
            link('code', 'Editor feedback', '/guide/editor'),
            link('app-window', 'DevTools', '/guide/devtools'),
          ],
        },
        {
          text: 'In depth',
          items: [
            link('workflow', 'How it works', '/guide/how-it-works'),
            link('gauge', 'Performance', '/guide/performance'),
            link('life-buoy', 'Troubleshooting', '/guide/troubleshooting'),
            link('scale', 'Nuxt layer lint tools compared', '/guide/comparison'),
            link(
              'arrow-right',
              'Migrate from eslint-plugin-nuxt-layers',
              '/guide/migrate-from-eslint-plugin-nuxt-layers',
            ),
            link('terminal', 'Coding assistants', '/guide/coding-tools'),
          ],
        },
      ],
      '/reference/': [
        {
          text: 'Reference',
          items: [
            link('terminal', 'CLI', '/reference/cli'),
            link('settings', 'Config', '/reference/config'),
            link('shield-check', 'Rules', '/reference/rules'),
            link('file-json', 'Output formats', '/reference/output'),
            link('zap', 'GitHub Action', '/reference/github-action'),
            link('braces', 'JavaScript API', '/reference/api'),
            link('database', 'Registry file', '/reference/registry'),
          ],
        },
      ],
      '/contributing/': [
        {
          text: 'Contributing',
          items: [
            link('hammer', 'Development', '/contributing/development'),
            link('tag', 'Releasing', '/contributing/releasing'),
          ],
        },
      ],
    },

    outline: { level: [2, 3], label: 'On this page' },
    search: { provider: 'local' },
    socialLinks: [
      { icon: 'github', link: REPOSITORY },
      { icon: 'npm', link: 'https://www.npmjs.com/package/nuxt-layerscope' },
    ],
    editLink: {
      pattern: `${REPOSITORY}/edit/main/packages/docs/:path`,
      text: 'Edit this page on GitHub',
    },
    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2026-present Hamed Niroomand',
    },
  },
});
