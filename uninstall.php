<?php
/**
 * Uninstall: revoke the Cloud connection; delete data only when the site owner opted in.
 *
 * @package Vastcr
 */

if ( ! defined( 'WP_UNINSTALL_PLUGIN' ) ) {
	exit;
}

$vastcr_settings = get_option( 'vastcr_settings', array() );

// Forget the VASTCR Cloud connection secret in all cases.
delete_option( 'vastcr_connection' );
delete_transient( 'vastcr_pairing' );
wp_clear_scheduled_hook( 'vastcr_daily_housekeeping' );

if ( is_array( $vastcr_settings ) && ! empty( $vastcr_settings['delete_on_uninstall'] ) ) {
	global $wpdb;
	$vastcr_ids = get_posts(
		array(
			'post_type'      => 'vastcr_project',
			'post_status'    => 'any',
			'posts_per_page' => -1,
			'fields'         => 'ids',
		)
	);
	foreach ( $vastcr_ids as $vastcr_id ) {
		wp_delete_post( $vastcr_id, true );
	}
	foreach ( array( 'vastcr_documents', 'vastcr_revisions', 'vastcr_receipts', 'vastcr_templates' ) as $vastcr_table ) {
		$wpdb->query( 'DROP TABLE IF EXISTS ' . esc_sql( $wpdb->prefix . $vastcr_table ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.NotPrepared -- table name built from the prefix, no user input.
	}
	delete_option( 'vastcr_settings' );
	delete_option( 'vastcr_db_version' );
	delete_option( 'vastcr_brand' );
}
