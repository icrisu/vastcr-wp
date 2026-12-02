<?php
/**
 * Custom tables (versioned with dbDelta).
 *
 * @package Vastcr
 */

namespace Vastcr\Database;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Project metadata lives in the vastcr_project post type (capabilities, status, trash).
 * Structured documents, revisions and local templates live in dedicated tables: they are large JSON blobs that do not belong in post_content.
 */
class Schema {

	public const VERSION        = '3';
	public const VERSION_OPTION = 'vastcr_db_version';

	/**
	 * Table names.
	 *
	 * @return array<string,string>
	 */
	public static function tables(): array {
		global $wpdb;
		return array(
			'documents' => $wpdb->prefix . 'vastcr_documents',
			'revisions' => $wpdb->prefix . 'vastcr_revisions',
			'templates' => $wpdb->prefix . 'vastcr_templates',
			'stats'     => $wpdb->prefix . 'vastcr_stats',
		);
	}

	/**
	 * Single table name.
	 *
	 * @param string $key Table key.
	 */
	public static function table( string $key ): string {
		return self::tables()[ $key ];
	}

	/**
	 * Creates or upgrades tables when the stored version differs.
	 */
	public static function maybe_upgrade(): void {
		if ( get_option( self::VERSION_OPTION ) !== self::VERSION ) {
			self::install();
		}
	}

	/**
	 * Runs dbDelta for every table.
	 */
	public static function install(): void {
		global $wpdb;
		require_once ABSPATH . 'wp-admin/includes/upgrade.php';
		$charset = $wpdb->get_charset_collate();
		$t       = self::tables();

		dbDelta(
			"CREATE TABLE {$t['documents']} (
			project_id bigint(20) unsigned NOT NULL,
			revision int(10) unsigned NOT NULL DEFAULT 1,
			schema_version varchar(32) NOT NULL,
			doc longtext NOT NULL,
			published_revision int(10) unsigned DEFAULT NULL,
			published_doc longtext DEFAULT NULL,
			published_at datetime DEFAULT NULL,
			updated_by bigint(20) unsigned NOT NULL DEFAULT 0,
			updated_at datetime NOT NULL,
			PRIMARY KEY  (project_id)
			) $charset;"
		);
		dbDelta(
			"CREATE TABLE {$t['revisions']} (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			project_id bigint(20) unsigned NOT NULL,
			revision int(10) unsigned NOT NULL,
			doc longtext NOT NULL,
			source varchar(20) NOT NULL DEFAULT 'studio',
			created_by bigint(20) unsigned NOT NULL DEFAULT 0,
			created_at datetime NOT NULL,
			PRIMARY KEY  (id),
			KEY project_revision (project_id,revision)
			) $charset;"
		);
		dbDelta(
			"CREATE TABLE {$t['templates']} (
			id bigint(20) unsigned NOT NULL AUTO_INCREMENT,
			slug varchar(120) NOT NULL,
			name varchar(200) NOT NULL,
			type varchar(32) NOT NULL,
			source varchar(20) NOT NULL DEFAULT 'user',
			version varchar(32) NOT NULL DEFAULT '1.0.0',
			manifest longtext NOT NULL,
			doc longtext NOT NULL,
			preview_url varchar(2000) DEFAULT NULL,
			created_by bigint(20) unsigned NOT NULL DEFAULT 0,
			created_at datetime NOT NULL,
			PRIMARY KEY  (id),
			UNIQUE KEY slug (slug)
			) $charset;"
		);
		// v3: A/B test counters, aggregated per day (no per-visitor rows).
		dbDelta(
			"CREATE TABLE {$t['stats']} (
			exp_id varchar(40) NOT NULL,
			variant varchar(8) NOT NULL,
			day date NOT NULL,
			metric varchar(60) NOT NULL,
			count bigint(20) unsigned NOT NULL DEFAULT 0,
			PRIMARY KEY  (exp_id,variant,day,metric)
			) $charset;"
		);
		// v2: idempotency receipts moved to transients; drop the old table and its pruning cron.
		$wpdb->query( 'DROP TABLE IF EXISTS ' . esc_sql( $wpdb->prefix . 'vastcr_receipts' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.NotPrepared,WordPress.DB.DirectDatabaseQuery.SchemaChange -- table name built from the prefix, no user input.
		wp_clear_scheduled_hook( 'vastcr_daily_housekeeping' );

		update_option( self::VERSION_OPTION, self::VERSION, false );
	}
}
