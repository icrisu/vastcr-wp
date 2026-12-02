<?php
/**
 * [vastcr id="123"] shortcode.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Models\Project;
use Vastcr\Services\Assets;
use Vastcr\Services\Renderer;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Embeds a published project. Stage CSS is enqueued early on singular views that
 * contain the shortcode/block so content is styled on first paint.
 */
class ActionShortcode implements IHook {

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_shortcode( 'vastcr', array( self::class, 'render' ) );
		add_action( 'wp_enqueue_scripts', array( self::class, 'early_enqueue' ) );
	}

	/**
	 * Shortcode callback.
	 *
	 * @param array<string,string>|string $atts Attributes.
	 */
	public static function render( $atts ): string {
		$atts = shortcode_atts( array( 'id' => 0 ), (array) $atts, 'vastcr' );
		$id   = absint( $atts['id'] );
		if ( ! $id || ! Project::is_document_post( $id ) ) { // Projects, and pages used as synced sections (theme header/footer).
			return '';
		}
		$preview = isset( $_GET['vastcr_preview'] ) && current_user_can( 'edit_post', $id ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- read-only preview flag, capability checked.
		return Renderer::render_project( $id, $preview );
	}

	/**
	 * Enqueues the stage stylesheet in <head> when the current post embeds a project.
	 */
	public static function early_enqueue(): void {
		if ( ! is_singular() ) {
			return;
		}
		$post = get_post();
		if ( $post && ( has_shortcode( $post->post_content, 'vastcr' ) || has_block( 'vastcr/project', $post ) ) ) {
			Assets::register();
			wp_enqueue_style( 'vastcr-stage' );
		}
	}
}
