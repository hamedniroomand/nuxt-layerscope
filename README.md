<p align="center">
  <img src="./packages/docs/public/logo.svg" width="96" height="96" alt="layerscope logo">
</p>

<h1 align="center">layerscope</h1>

<p align="center">
  A linter for Nuxt layer boundaries, auto-imports included.
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/nuxt-layerscope"><img src="https://img.shields.io/npm/v/nuxt-layerscope?color=6c61ff&label=npm" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/nuxt-layerscope"><img src="https://img.shields.io/npm/dm/nuxt-layerscope?color=6c61ff&label=downloads" alt="npm downloads"></a>
  <a href="https://www.npmjs.com/package/nuxt-layerscope"><img src="https://img.shields.io/node/v/nuxt-layerscope?color=6c61ff&label=node" alt="Node version"></a>
  <a href="https://www.npmjs.com/package/nuxt-layerscope"><img src="https://img.shields.io/npm/types/nuxt-layerscope?color=6c61ff&label=types" alt="TypeScript types"></a>
  <a href="https://layerscope.kitdev.space/guide/nuxt-module"><img src="https://img.shields.io/badge/Nuxt-module-00dc82" alt="Nuxt module"></a>
  <a href="https://github.com/hamedniroomand/nuxt-layerscope/actions/workflows/ci.yml"><img src="https://github.com/hamedniroomand/nuxt-layerscope/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://codecov.io/gh/hamedniroomand/nuxt-layerscope"><img src="https://codecov.io/gh/hamedniroomand/nuxt-layerscope/graph/badge.svg" alt="coverage"></a>
  <a href="https://scorecard.dev/viewer/?uri=github.com/hamedniroomand/nuxt-layerscope"><img src="https://api.securityscorecards.dev/projects/github.com/hamedniroomand/nuxt-layerscope/badge" alt="OpenSSF Scorecard"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/github/license/hamedniroomand/nuxt-layerscope?color=2fd4c0" alt="MIT license"></a>
  <a href="https://layerscope.kitdev.space/"><img src="https://img.shields.io/badge/docs-layerscope-6c61ff" alt="Documentation"></a>
</p>

<p align="center">
  <a href="https://layerscope.kitdev.space/guide/devtools">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./packages/docs/public/devtools/hero-dark.webp">
      <img src="./packages/docs/public/devtools/hero-light.webp" width="1600" height="350" alt="The Layerscope tab in Nuxt DevTools: the layer graph of five layers with three violations, the ui to shop edge selected, with useCart in the side panel">
    </picture>
  </a>
  <br>
  <sub>The Layerscope tab in Nuxt DevTools shows every finding, the layer graph and where each symbol is used.<br>It updates when you save a file.<br>
  <a href="https://layerscope.netlify.app/__layerscope/">Open the live demo</a>.</sub>
</p>

---

A component in `admin` that calls an auto-imported composable from `web` has no `import`
statement, so import-based boundary tools never see it. layerscope resolves auto-imports,
components, Nitro server utils and regular imports the same way Nuxt does, and fails CI when a
layer uses something it isn't allowed to.

<p align="center">
  <img src="./packages/docs/public/promo/layerscope-demo.webp" width="960" height="540" alt="A loop of the example shop project. useCartBadge in the shared layer calls useCart from the shop layer with no import. layerscope check reports a layer-boundary error.">
</p>

- Works with Nuxt 3 and 4, local, npm and remote layers
- Checks the app, `server/` and `shared/`
- `init` writes a starter config, and each finding comes with a suggested fix
- Cycle detection, presets and a drift report that shows what a pull request adds and fixes, and whether it made the config looser
- Baselines for existing projects and a GitHub Action for CI
- `layers`, `symbols`, `why`, `graph` and `unused` commands, an ESLint plugin and a DevTools tab
- `affected` lists the layers that a change touches, so CI can test only those
- `plan` shows what breaks when files become a new layer: see
  [Move a feature into a layer](https://layerscope.kitdev.space/guide/move-a-feature)

## Quick start

```bash
npx nuxi module add nuxt-layerscope --dev
```

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['nuxt-layerscope'],
  layerscope: {
    layers: {
      shared: { allow: [] },
      shop: { allow: ['shared'] },
      admin: { allow: ['shared'] },
    },
  },
});
```

```bash
npx layerscope check --prepare
```

Read the [getting started guide](https://layerscope.kitdev.space/guide/getting-started)
for the full setup. To see a working project first, try the [example project](https://github.com/hamedniroomand/nuxt-layerscope/tree/main/examples/shop) ([open it in StackBlitz](https://stackblitz.com/github/hamedniroomand/nuxt-layerscope/tree/main/examples/shop)).

## Documentation

Everything else lives at **[layerscope.kitdev.space](https://layerscope.kitdev.space/)**:
[CLI](https://layerscope.kitdev.space/reference/cli),
[config](https://layerscope.kitdev.space/reference/config),
[rules](https://layerscope.kitdev.space/reference/rules),
[CI](https://layerscope.kitdev.space/guide/ci) and
[troubleshooting](https://layerscope.kitdev.space/guide/troubleshooting).

Using a coding assistant? The package ships an agent skill. Install it with `npx skills sync`, or
with `npx skills add hamedniroomand/nuxt-layerscope` when layerscope is not installed. See
[Coding assistants](https://layerscope.kitdev.space/guide/coding-tools) and
[`llms.txt`](https://layerscope.kitdev.space/llms.txt).

## Contributing

Bug reports and pull requests are welcome. See [CONTRIBUTING.md](./CONTRIBUTING.md) to get set up.

## License

[MIT](./LICENSE) © Hamed Niroomand
