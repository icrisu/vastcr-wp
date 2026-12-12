<?php
/**
 * Serving projects to other websites (?vastcr_embed=ID, shown in an iframe).
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Services\EmbedService;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * A query argument on the home URL, so no rewrite rules are needed.
 */
class ActionEmbed implements IHook {

	/**
	 * Hooks. Runs before ActionPages (5): a VASTCR front page must not count an A/B visit here.
	 */
	public static function register(): void {
		add_action( 'template_redirect', array( self::class, 'template_redirect' ), 4 );
	}

	/**
	 * Serves the embed, or a 404 that does not say why.
	 */
	public static function template_redirect(): void {
		if ( ! isset( $_GET[ EmbedService::QUERY_VAR ] ) ) { // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- public, read-only.
			return;
		}
		$id           = absint( $_GET[ EmbedService::QUERY_VAR ] ); // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- public, read-only.
		$vastcr_embed = EmbedService::markup( $id );
		header( 'X-Robots-Tag: noindex', true );
		if ( null === $vastcr_embed ) {
			status_header( 404 );
			nocache_headers();
			header( 'Content-Type: text/plain; charset=utf-8' );
			echo esc_html__( 'This content is not available.', 'vastcr' );
			exit;
		}
		status_header( 200 );
		header( 'Content-Type: text/html; charset=utf-8' );
		header_remove( 'X-Frame-Options' ); // Cannot list websites: frame-ancestors replaces it.
		header( 'Content-Security-Policy: ' . EmbedService::frame_ancestors( EmbedService::settings( $id )['domains'] ), false );
		include VASTCR_PATH . 'templates/embed.php';
		exit;
	}
}
