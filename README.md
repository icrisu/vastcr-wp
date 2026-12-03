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
| `npm run build` | Production bundles (Studio and the website player) plus the player size-budget check. |
| `npm run test` | Engine tests (Vitest). |
| `npm run typecheck` | TypeScript check, no output files. |
| `npm run schema` | Regenerates `app/Schema/document.schema.json` from the engine's schema. Run it after changing `packages/engine/src/schema/document.ts`: PHP validates every saved document against this file. |
| `npm run parity` | Checks that the PHP and TypeScript page renderers produce identical HTML and CSS (needs WP-CLI). |
| `npm run zip` | Builds the WordPress.org release into `dist/vastcr-<version>.zip`. |
| `npm run reset` | **Deletes all plugin data** for a fresh start (see below). |
| `php composer.phar lint` | PHP coding standards (`lint:fix` fixes what it can). |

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
