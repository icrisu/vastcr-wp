# VASTCR Studio: WordPress plugin

Developer notes for working on the plugin. The user-facing readme for WordPress.org is
[`readme.txt`](readme.txt). This file is not shipped in the release zip.

## Requirements

- WordPress 6.5+ and PHP 8.1+
- Node 20+ and npm
- [WP-CLI](https://wp-cli.org) (only for `npm run reset`)

## Setup

```sh
npm install
php composer.phar install   # dev tools: PHP_CodeSniffer + WordPress Coding Standards
npm run build
```

Then activate **VASTCR** in WordPress (Plugins screen or `wp plugin activate vastcr`) and open **VASTCR** in the admin menu.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Rebuilds Studio on every change (development mode). |
| `npm run build` | Production bundles (Studio, the website player and the embed script) plus the size-budget check and the translation check. |
| `npm run pot` | Collects every translatable string (PHP, blocks, built Studio) into `languages/vastcr.pot`. Run it after a build (needs WP-CLI). |
| `npm run test` | Engine tests (Vitest). |
| `npm run typecheck` | TypeScript check, no output files. |
| `npm run schema` | Regenerates `app/Schema/document.schema.json` from the engine's schema. Run it after changing `packages/engine/src/schema/document.ts`: PHP validates every saved document against this file. |
| `npm run parity` | Checks that the PHP and TypeScript page renderers produce identical HTML and CSS (needs WP-CLI). |
| `npm run zip` | Builds the WordPress.org release into `dist/vastcr-<version>.zip`. |
| `npm run reset` | **Deletes all plugin data** for a fresh start (see below). |
| `php composer.phar lint` | PHP coding standards (`lint:fix` fixes what it can). |

## Embedding on other websites

`?vastcr_embed=ID` (`app/Hooks/ActionEmbed.php`, `templates/embed.php`) serves one published project for an iframe. It is off until the project's owner allows it (`EmbedService`, post meta `_vastcr_embed`).

- `src/embed/index.ts` is the script on the other website. It sets the iframe's height and sends the window's scroll position. `src/player/frame.ts` is its counterpart inside the iframe, and `src/embed/protocol.ts` defines their messages.
- Its address has no version, so websites can run an older cached copy: only add optional fields to the messages.
- The iframe is as tall as its content and never scrolls. In the player, read the visible area from `Viewport` (`src/player/viewport.ts`), never from `innerHeight` or the scroll position. In CSS use `var(--vx-screen, 100svh)`, never a plain `vh` unit.
- Test with a host page on another host name, such as `127.0.0.1` against `localhost`: browsers treat those as different websites.

## Translations

- Studio and block labels use WordPress's `wp.i18n`: `__( "Label", "vastcr" )`, `_n`, `_x` and `sprintf`, imported from `@wordpress/i18n` in `src/studio` and from `../i18n` in `packages/engine` (a pass-through outside the Studio).
- WordPress reads the strings from the built `assets/build/studio.js`, so pass plain string literals only: no variables, no wrapper functions. Minifying drops `translators:` comments, so use `_x` when a string needs context.
- Write whole sentences with placeholders, never glued pieces. For bold text or icons inside a sentence use `createInterpolateElement`.
- The website player has no `wp.i18n`: PHP adds its labels to the payload (`app/Services/Renderer.php`).
- `bin/check-i18n.mjs` fails the build on an untranslated Studio label.

## Resetting plugin data (development only)

`npm run reset` puts the site back to a fresh install of the plugin, as if it had been deleted
and installed again, **without deleting the plugin's files**.

It switches on "Delete data on uninstall", runs the plugin's real `uninstall.php` (through
`wp plugin uninstall vastcr --skip-delete`), flushes rewrite rules and activates the plugin again.
Each reset therefore also tests the uninstall that real sites get.

It removes **every** project, page, form submission and template, the plugin's database tables,
its settings and brand, the VASTCR Cloud connection and saved first-run answers.
This cannot be undone. The script prints what it is about to delete and asks you to type `reset`.

```sh
npm run reset                         # show what's there, then confirm
npm run reset -- --yes                # no confirmation
npm run reset -- --yes --no-activate  # leave the plugin deactivated afterwards
npm run reset -- --help
```

- Posts that embed a VASTCR project are listed afterwards but never changed.
- It refuses sites that look like production unless you pass `--force`. Local hosts (`localhost`, `127.0.0.1`, `*.test`, `*.local`) are allowed even though WordPress calls every site "production" when `WP_ENVIRONMENT_TYPE` is not set.
- Environment variables: `WP_CLI` (path to wp-cli if it is not on your `PATH`, e.g. when `wp` is a shell alias) and `WP_PATH` (WordPress root, found automatically by walking up to `wp-config.php`).

## Before committing

- `npm run typecheck` and `npm run test`
- `npm run schema` if you changed the document schema
- `npm run parity` if you changed page (flow) rendering in `packages/engine/src/render/flow.ts` or `app/Services/FlowRenderer.php` (change both together)
- `php composer.phar lint`
- `npm run build`
