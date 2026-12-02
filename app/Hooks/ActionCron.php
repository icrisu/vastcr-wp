<?php
/**
 * Housekeeping cron.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Database\Schema;
use Vastcr\Models\Project;
use Vastcr\Repositories\DocumentRepository;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Daily pruning of idempotency receipts; document cleanup when a project is deleted.
 */
class ActionCron implements IHook {

	public const EVENT = 'vastcr_daily_housekeeping';

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( self::EVENT, array( self::class, 'run' ) );
		add_action( 'init', array( self::class, 'schedule' ) );
		add_action( 'before_delete_post', array( self::class, 'on_delete_post' ), 10, 2 );
	}

	/**
	 * Ensures the daily event is scheduled.
	 */
	public static function schedule(): void {
		if ( ! wp_next_scheduled( self::EVENT ) ) {
			wp_schedule_event( time() + HOUR_IN_SECONDS, 'daily', self::EVENT );
		}
	}

	/**
	 * Removes the scheduled event (deactivation).
	 */
	public static function unschedule(): void {
		wp_clear_scheduled_hook( self::EVENT );
	}

	/**
	 * Prunes receipts older than 7 days.
	 */
	public static function run(): void {
		global $wpdb;
		$table = Schema::table( 'receipts' );
		$wpdb->query( $wpdb->prepare( 'DELETE FROM %i WHERE created_at < %s', $table, gmdate( 'Y-m-d H:i:s', time() - 7 * DAY_IN_SECONDS ) ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
	}

	/**
	 * Deletes document rows with the project.
	 *
	 * @param int      $post_id Post ID.
	 * @param \WP_Post $post    Post.
	 */
	public static function on_delete_post( int $post_id, $post ): void {
		if ( $post instanceof \WP_Post && Project::POST_TYPE === $post->post_type ) {
			DocumentRepository::delete( $post_id );
		}
	}
}
