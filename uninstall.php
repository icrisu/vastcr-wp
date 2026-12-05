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
delete_metadata( 'user', 0, 'vastcr_onboarding', '', true ); // Old first-run answers.
wp_clear_scheduled_hook( 'vastcr_daily_housekeeping' ); // Legacy (removed in db v2).

// Cloud idempotency receipts are tied to the connection.
global $wpdb;
$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s", $wpdb->esc_like( '_transient_vastcr_rcpt_' ) . '%', $wpdb->esc_like( '_transient_timeout_vastcr_rcpt_' ) . '%' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- bulk transient cleanup on uninstall.

if ( is_array( $vastcr_settings ) && ! empty( $vastcr_settings['delete_on_uninstall'] ) ) {
	$vastcr_ids = get_posts(
		array(
			'post_type'      => array( 'vastcr_project', 'vastcr_page', 'vastcr_submission' ),
			'post_status'    => 'any',
			'posts_per_page' => -1,
			'fields'         => 'ids',
		)
	);
	foreach ( $vastcr_ids as $vastcr_id ) {
		wp_delete_post( $vastcr_id, true );
	}
	foreach ( array( 'vastcr_documents', 'vastcr_revisions', 'vastcr_receipts' /* legacy */, 'vastcr_templates', 'vastcr_stats' ) as $vastcr_table ) {
		$wpdb->query( 'DROP TABLE IF EXISTS ' . esc_sql( $wpdb->prefix . $vastcr_table ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery,WordPress.DB.PreparedSQL.NotPrepared -- table name built from the prefix, no user input.
	}
	delete_option( 'vastcr_settings' );
	delete_option( 'vastcr_db_version' );
	delete_option( 'vastcr_brand' );
	delete_option( 'vastcr_rewrite_base' );
	delete_option( 'vastcr_theme_backup' );
	// Short-lived rate-limit and pairing transients.
	$wpdb->query( $wpdb->prepare( "DELETE FROM {$wpdb->options} WHERE option_name LIKE %s OR option_name LIKE %s", $wpdb->esc_like( '_transient_vastcr_' ) . '%', $wpdb->esc_like( '_transient_timeout_vastcr_' ) . '%' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- bulk transient cleanup on uninstall.
}
