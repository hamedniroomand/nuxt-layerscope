---
description: Turn one feature of a Nuxt app without layers into a layer. layerscope plan shows what the move breaks before you move a file.
---

# Move a feature into a layer

This guide starts from an app without layers and ends with one layer that `check` guards. You
move the files yourself. [`layerscope plan`](../reference/cli#layerscope-plan) tells you what the
move needs, and writes nothing.

## Before you start

The app needs no `layers/` folder and no layerscope config. Add the module, so that layerscope
reads what Nuxt resolves, and commit your work, so that you can undo the move:

```bash
npx nuxi module add nuxt-layerscope --dev
npx nuxi prepare
```

## Plan the move

Pick a feature and name its files. Folders and globs work too:

```bash
npx layerscope plan cart app/components/cart app/composables/useCart.ts
```

```text
New layer "cart" in layers/cart, 2 files

It uses:
  root  cartTotal (1 use), useUser (1 use)

It is used by:
  root  useCart (2 uses), CartBox (1 use)

Both ways, cut one side first:
  cart → root  cartTotal  app/composables/useCart.ts
  cart → root  useUser    app/composables/useCart.ts
  root → cart  CartBox    app/pages/checkout.vue
  root → cart  useCart    app/composables/useUser.ts
  root → cart  useCart    app/pages/checkout.vue

Take these too, only "cart" uses them:
  app/utils/cartTotal.ts

Imports to update: 1
  app/pages/checkout.vue  ~/composables/useCart → #layers/cart/app/composables/useCart

Config, in "layers":
  cart: { allow: ['root'], expose: ['CartBox', 'useCart'] },

Not counted as uses: test files.
Not seen: uses by runtimeConfig keys, useNuxtApp().$x, CSS and i18n keys, asset paths in templates and styles, and URLs in a custom wrapper, router.push() or <a href>.
```

## Read the plan

- **It uses** and **It is used by** are the dependencies of the new layer.
- **Both ways** lists the uses in both directions between two layers. That the app uses the feature
  is normal. The other direction, here `cart → root`, is the work: move that code into the layer,
  move it to a layer below both, or pass the value in as an argument or a prop.
- **Take these too** lists files that only your files use. Add them to the command and run it again.
- **Move by hand** lists files that layerscope gives no place, with the reason. Put them in the
  layer yourself, so that Nuxt still finds them.
- **Name conflicts** lists names that another layer has too, and which file Nuxt uses after the
  move. Rename one of them unless you want that.
- The last lines say what the plan cannot see. Search for those uses yourself.

## Move the files

Run the command again with every file that moves, and use that plan.

1. Make the new layer. Nuxt finds a folder in `layers/` by itself:

   ```bash
   mkdir -p layers/cart
   echo 'export default defineNuxtConfig({});' > layers/cart/nuxt.config.ts
   ```

2. Change the imports that the plan lists.
3. Move each file to the same path in the new layer, for example `app/composables/useCart.ts` to
   `layers/cart/app/composables/useCart.ts`. A component keeps its name, because Nuxt makes the name
   from the path in `components/`. With Nuxt 3, a layer has no `app/` folder: the file goes to
   `layers/cart/composables/useCart.ts`. `--format json` lists the new path of each file.
4. Put the config block in your `layerscope.config.ts`, or in the `layerscope` key of
   `nuxt.config.ts`. For a layer that is in your config already, change only the keys that the block
   shows and keep the others:

   ```ts
   import { defineConfig } from 'nuxt-layerscope';

   export default defineConfig({
     layers: {
       cart: { allow: ['root'], expose: ['CartBox', 'useCart'] },
     },
   });
   ```

5. Check, and run your tests:

   ```bash
   npx layerscope check --prepare
   ```

## Keep it apart

The config block is the smallest one that passes today. `allow: ['root']` says that the layer may
still use the app. Remove the uses in `cart → root` one by one, and then remove `'root'` from
`allow`. From then on, `check` fails when the layer uses the app again. Run it
[in CI](./ci).
