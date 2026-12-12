# VASTCR plugin: instructions for Claude

## Writing rules

- **Never use the em dash "—"**: not in UI copy, notices, tooltips, sample content, code comments, docs, readme.txt, commit messages or chat replies. Also don't use " -- " or a spaced en dash " – " as a dash.
  - Use a full stop, comma, colon or parentheses instead, or split the sentence.
  - Example: "Use your VASTCR design everywhere on the site, as a real WordPress block theme." (not "…on the site — as a real…").
  - Not even as an empty-value placeholder: write "Not set", "None" or "n/a" instead.
  - Allowed: an unspaced en dash in number ranges ("2–4 days", "600–1200 ms").
  - Before finishing a change, check: `grep -rnI "—" --exclude-dir={node_modules,dist,build,vendor,.git} . | grep -v CLAUDE.md` should print nothing.

## Translation rules

- Every label, notice, tooltip and error the user can see is translatable, in PHP and in JS (text domain `vastcr`). In the Studio use `__`, `_n`, `_x`, `sprintf` from `@wordpress/i18n` with plain string literals. See "Translations" in README.md.
- Never put a translation into raw HTML without escaping it.

## Workflow rules

- **Always build when a feature or fix is complete**: run `npm run build` before reporting the work as done (after `npm run typecheck` and `npm run test`).
  - If the build fails (including the player size check), fix it or report the failure with its output. Never call the work done on a failing build.
  - Tell the user the build ran, so they only need to hard-reload the page (⌘+Shift+R).
  - Skip it only for changes that don't touch built code (PHP-only, docs, readme).
