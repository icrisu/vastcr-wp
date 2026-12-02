<?php
/**
 * Studio REST API: block theme builder.
 *
 * @package Vastcr
 */

namespace Vastcr\Controllers\Rest;

use Vastcr\Services\ThemeExporter;
use WP_REST_Request;
use WP_REST_Server;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Theme status, zip download (built in memory) and database install/revert.
 */
class ThemeController extends BaseRestController {

	/**
	 * Registers routes.
	 */
	public static function register_routes(): void {
		$can  = static fn() => current_user_can( 'edit_theme_options' ) ? true : self::forbidden( 'edit_theme_options' );
		$opts = static fn( WP_REST_Request $r ) => array(
			'name'        => (string) $r->get_param( 'name' ),
			'slug'        => (string) $r->get_param( 'slug' ),
			'description' => (string) $r->get_param( 'description' ),
			'headerId'    => absint( $r->get_param( 'headerId' ) ),
			'footerId'    => absint( $r->get_param( 'footerId' ) ),
			'tokensFrom'  => absint( $r->get_param( 'tokensFrom' ) ),
		);
		$wrap = static fn( $res ) => is_wp_error( $res ) ? $res : self::ok( $res );
		register_rest_route(
			self::NS,
			'/theme',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => $can,
				'callback'            => static fn() => self::ok( ThemeExporter::status() ),
			)
		);
		register_rest_route(
			self::NS,
			'/theme/zip',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $can,
				'callback'            => static fn( WP_REST_Request $r ) => $wrap( ThemeExporter::zip( $opts( $r ) ) ),
			)
		);
		register_rest_route(
			self::NS,
			'/theme/install',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $can,
				'callback'            => static fn( WP_REST_Request $r ) => $wrap( ThemeExporter::install( $opts( $r ) ) ),
			)
		);
		register_rest_route(
			self::NS,
			'/theme/revert',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $can,
				'callback'            => static fn() => $wrap( ThemeExporter::revert() ),
			)
		);
	}
}
