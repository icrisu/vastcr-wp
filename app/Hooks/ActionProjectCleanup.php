<?php
/**
 * Project cleanup.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Models\Project;
use Vastcr\Repositories\DocumentRepository;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Deletes a project's document and revisions when the project post is deleted.
 */
class ActionProjectCleanup implements IHook {

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( 'before_delete_post', array( self::class, 'on_delete_post' ), 10, 2 );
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
