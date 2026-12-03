# VASTCR plugin: instructions for Claude

## Writing rules

- **Never use the em dash "—"**: not in UI copy, notices, tooltips, sample content, code comments, docs, readme.txt, commit messages or chat replies. Also don't use " -- " or a spaced en dash " – " as a dash.
  - Use a full stop, comma, colon or parentheses instead, or split the sentence.
  - Example: "Use your VASTCR design everywhere on the site, as a real WordPress block theme." (not "…on the site — as a real…").
  - Not even as an empty-value placeholder: write "Not set", "None" or "n/a" instead.
  - Allowed: an unspaced en dash in number ranges ("2–4 days", "600–1200 ms").
  - Before finishing a change, check: `grep -rnI "—" --exclude-dir={node_modules,dist,build,vendor,.git} . | grep -v CLAUDE.md` should print nothing.
