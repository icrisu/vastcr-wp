<?php
/**
 * Studio support endpoints (catalog).
 *
 * @package Vastcr
 */

namespace Vastcr\Controllers\Rest;

use Vastcr\Services\BrandVault;
use Vastcr\Services\ContentCatalog;
use Vastcr\Services\WooCatalog;
use WP_REST_Request;
use WP_REST_Server;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Product and content search for the Studio panels and the New project wizard.
 */
class StudioController extends BaseRestController {

	/**
	 * Registers routes.
	 */
	public static function register_routes(): void {
		$can_edit = static fn() => current_user_can( 'edit_posts' ) ? true : self::forbidden( 'edit_posts' );

		register_rest_route(
			self::NS,
			'/products',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => $can_edit,
				'callback'            => static fn( WP_REST_Request $r ) => self::ok(
					array( 'available' => WooCatalog::available() ) + WooCatalog::search_page(
						array(
							'search'   => $r->get_param( 'search' ),
							'category' => $r->get_param( 'category' ),
							'limit'    => $r->get_param( 'limit' ) ?? 24,
							'page'     => $r->get_param( 'page' ) ?? 1,
						)
					)
				),
				'args'                => array(
					'search'   => array(
						'type'              => 'string',
						'sanitize_callback' => 'sanitize_text_field',
					),
					'category' => array(
						'type'              => 'string',
						'sanitize_callback' => 'sanitize_title',
					),
					'limit'    => array(
						'type'              => 'integer',
						'sanitize_callback' => 'absint',
					),
					'page'     => array(
						'type'              => 'integer',
						'sanitize_callback' => 'absint',
					),
				),
			)
		);

		register_rest_route(
			self::NS,
			'/brand',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'permission_callback' => $can_edit,
					'callback'            => static fn() => self::ok(
						array(
							'brand'     => BrandVault::get(),
							'suggested' => BrandVault::analyze(),
						)
					),
				),
				array(
					'methods'             => WP_REST_Server::EDITABLE,
					'permission_callback' => static fn() => current_user_can( 'manage_options' ) ? true : self::forbidden( 'manage_options' ),
					'callback'            => static fn( WP_REST_Request $r ) => self::ok( BrandVault::set( (array) ( $r->get_json_params()['brand'] ?? array() ) ) ),
				),
			)
		);

		register_rest_route(
			self::NS,
			'/products/categories',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => $can_edit,
				'callback'            => static fn() => self::ok( WooCatalog::categories() ),
			)
		);

		register_rest_route(
			self::NS,
			'/content/types',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => $can_edit,
				'callback'            => static fn() => self::ok( ContentCatalog::types() ),
			)
		);

		register_rest_route(
			self::NS,
			'/content/entries',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => $can_edit,
				'callback'            => static function ( WP_REST_Request $r ) {
					$type = (string) $r->get_param( 'type' );
					if ( ! ContentCatalog::allowed( $type ) ) {
						return new \WP_Error( 'vastcr_bad_type', __( 'This post type cannot be used as content.', 'vastcr' ), array( 'status' => 400 ) );
					}
					return self::ok(
						ContentCatalog::search(
							array(
								'type'   => $type,
								'search' => $r->get_param( 'search' ),
								'limit'  => $r->get_param( 'limit' ) ?? 12,
								'page'   => $r->get_param( 'page' ) ?? 1,
							)
						)
					);
				},
				'args'                => array(
					'type'   => array(
						'type'              => 'string',
						'required'          => true,
						'sanitize_callback' => 'sanitize_key',
					),
					'search' => array(
						'type'              => 'string',
						'sanitize_callback' => 'sanitize_text_field',
					),
					'limit'  => array(
						'type'              => 'integer',
						'sanitize_callback' => 'absint',
					),
					'page'   => array(
						'type'              => 'integer',
						'sanitize_callback' => 'absint',
					),
				),
			)
		);
	}
}
