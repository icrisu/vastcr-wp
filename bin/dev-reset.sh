#!/usr/bin/env bash
# Development only (not shipped: bin/ is in .distignore).
# Wipes every bit of VASTCR data as if the plugin had been deleted, without deleting it:
# runs the plugin's real uninstall.php (with "delete data on uninstall" switched on) through
# `wp plugin uninstall --skip-delete`, then reactivates so you start from a fresh install.
#
# Usage: npm run reset -- [--yes] [--no-activate] [--force]
#   --yes          don't ask for confirmation
#   --no-activate  leave the plugin deactivated afterwards (a fresh install before activation)
#   --force        allow running on a site whose environment type is "production"
# Env: WP_CLI (path to wp-cli, default: wp or /usr/local/bin/wp), WP_PATH (WordPress root).
set -euo pipefail
cd "$(dirname "$0")/.."
PLUGIN_DIR=$(pwd)
SLUG=$(basename "$PLUGIN_DIR")

YES=0
ACTIVATE=1
FORCE=0
for arg in "$@"; do
  case "$arg" in
    --yes|-y) YES=1 ;;
    --no-activate) ACTIVATE=0 ;;
    --force) FORCE=1 ;;
    -h|--help) sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "Unknown option: $arg (see --help)" >&2; exit 2 ;;
  esac
done

# wp-cli: aliases don't work in scripts, so look for a real binary.
WP_BIN=${WP_CLI:-}
if [ -z "$WP_BIN" ]; then
  if command -v wp >/dev/null 2>&1; then WP_BIN=$(command -v wp); elif [ -x /usr/local/bin/wp ]; then WP_BIN=/usr/local/bin/wp; fi
fi
[ -n "$WP_BIN" ] || { echo "wp-cli not found. Install it or set WP_CLI=/path/to/wp." >&2; exit 1; }

# WordPress root: walk up from the plugin folder to wp-config.php (WP_PATH overrides).
ROOT=${WP_PATH:-}
if [ -z "$ROOT" ]; then
  d=$PLUGIN_DIR
  while [ "$d" != "/" ]; do
    if [ -f "$d/wp-config.php" ]; then ROOT=$d; break; fi
    d=$(dirname "$d")
  done
fi
[ -n "$ROOT" ] || { echo "WordPress root not found above $PLUGIN_DIR. Set WP_PATH." >&2; exit 1; }
wp() { "$WP_BIN" --path="$ROOT" "$@"; }

ENV_TYPE=$(wp eval 'echo wp_get_environment_type();' 2>/dev/null || echo unknown)
# WordPress says "production" whenever WP_ENVIRONMENT_TYPE isn't set, so a local host also counts as dev.
SITE_HOST=$(wp eval 'echo wp_parse_url( home_url(), PHP_URL_HOST );' 2>/dev/null || echo "")
case "$SITE_HOST" in
  localhost|127.0.0.1|::1|*.test|*.local|*.localhost) LOCAL_HOST=1 ;;
  *) LOCAL_HOST=0 ;;
esac
if [ "$ENV_TYPE" = "production" ] && [ "$LOCAL_HOST" -ne 1 ] && [ "$FORCE" -ne 1 ]; then
  echo "Refusing: $SITE_HOST looks like a production site (environment type \"production\"). Use --force if you really mean it." >&2
  exit 1
fi

# Counts of VASTCR data, read through $wpdb (no mysql client needed).
COUNTS='global $wpdb; $p = $wpdb->prefix;
$posts = $wpdb->get_results( "SELECT post_type, COUNT(*) n FROM {$p}posts WHERE post_type LIKE \"vastcr%\" GROUP BY post_type" );
$tables = $wpdb->get_col( "SHOW TABLES LIKE \"{$p}vastcr%\"" );
$rows = 0; foreach ( $tables as $t ) { $rows += (int) $wpdb->get_var( "SELECT COUNT(*) FROM $t" ); }
printf( "  posts:     %s\n", $posts ? implode( ", ", array_map( fn( $r ) => "$r->post_type $r->n", $posts ) ) : "0" );
printf( "  tables:    %d (%d rows)\n", count( $tables ), $rows );
printf( "  options:   %d\n", $wpdb->get_var( "SELECT COUNT(*) FROM {$p}options WHERE option_name LIKE \"%vastcr%\"" ) );
printf( "  user meta: %d\n", $wpdb->get_var( "SELECT COUNT(*) FROM {$p}usermeta WHERE meta_key LIKE \"%vastcr%\"" ) );'

echo "Site:    $(wp option get siteurl) ($ENV_TYPE)"
echo "Plugin:  $SLUG ($(wp plugin get "$SLUG" --field=status))"
echo "VASTCR data now:"
wp eval "$COUNTS"

if [ "$YES" -ne 1 ]; then
  read -r -p 'This deletes ALL VASTCR projects, pages, settings and the Cloud connection. Type "reset" to continue: ' answer
  [ "$answer" = "reset" ] || { echo "Aborted, nothing changed."; exit 1; }
fi

# uninstall.php only deletes content when the owner opted in; switch that on first.
wp plugin is-active "$SLUG" || wp plugin activate "$SLUG" >/dev/null
wp eval '$s = get_option( "vastcr_settings", array() ); $s = is_array( $s ) ? $s : array(); $s["delete_on_uninstall"] = true; update_option( "vastcr_settings", $s );'
wp plugin deactivate "$SLUG" >/dev/null
wp plugin uninstall "$SLUG" --skip-delete
wp rewrite flush >/dev/null

echo "VASTCR data after:"
wp eval "$COUNTS"

# Posts that still embed a project now point at nothing (reported, never changed).
wp eval 'global $wpdb; $ids = $wpdb->get_results( "SELECT ID, post_type, post_status, post_title FROM {$wpdb->posts} WHERE post_type NOT IN (\"revision\") AND post_status <> \"trash\" AND ( post_content LIKE \"%wp:vastcr/%\" OR post_content LIKE \"%[vastcr%\" )" );
if ( $ids ) { echo "Note: these still embed a VASTCR project (now empty):\n"; foreach ( $ids as $r ) { echo "  #$r->ID $r->post_type ($r->post_status) $r->post_title\n"; } }'

if [ "$ACTIVATE" -eq 1 ]; then
  wp plugin activate "$SLUG" >/dev/null
  echo "Done. $SLUG is active again with empty tables: Studio opens on an empty Projects page."
else
  echo "Done. $SLUG is deactivated (activate it to start fresh)."
fi
