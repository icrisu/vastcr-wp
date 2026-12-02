<?php
/**
 * Post type registration.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Models\Project;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Registers the vastcr_project post type.
 */
class ActionCpt implements IHook {
	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( 'init', array( Project::class, 'register_post_type' ) );
	}
}
