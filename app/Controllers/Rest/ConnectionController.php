<?php
/**
 * Studio endpoints for the VASTCR Cloud connection (administrators only).
 *
 * @package Vastcr
 */

namespace Vastcr\Controllers\Rest;

use Vastcr\Services\CloudConnection;
use Vastcr\Utils\OptionUtils;
use WP_REST_Request;
use WP_REST_Server;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Connect / complete / disconnect. Requires manage_options + the REST nonce.
 */
class ConnectionController extends BaseRestController {

	/**
	 * Registers routes.
	 */
	public static function register_routes(): void {
		$admin = static fn() => current_user_can( 'manage_options' ) ? true : self::forbidden( 'manage_options' );

		register_rest_route(
			self::NS,
			'/connection',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => static fn() => current_user_can( 'edit_posts' ) ? true : self::forbidden( 'edit_posts' ),
				'callback'            => static fn() => self::ok( CloudConnection::public_status() ),
			)
		);
		register_rest_route(
			self::NS,
			'/connection/start',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $admin,
				'callback'            => static function () {
					$res = CloudConnection::start();
					return is_wp_error( $res ) ? $res : self::ok( $res );
				},
			)
		);
		register_rest_route(
			self::NS,
			'/connection/complete',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $admin,
				'callback'            => static function ( WP_REST_Request $r ) {
					$res = CloudConnection::complete( (string) $r->get_param( 'code' ), (string) $r->get_param( 'state' ) );
					return is_wp_error( $res ) ? $res : self::ok( $res );
				},
				'args'                => array(
					'code'  => array(
						'type'              => 'string',
						'required'          => true,
						'sanitize_callback' => 'sanitize_text_field',
					),
					'state' => array(
						'type'              => 'string',
						'required'          => true,
						'sanitize_callback' => 'sanitize_text_field',
					),
				),
			)
		);
		register_rest_route(
			self::NS,
			'/settings',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'permission_callback' => $admin,
					'callback'            => static fn() => self::ok( array( 'deleteOnUninstall' => (bool) OptionUtils::get( 'delete_on_uninstall' ) ) ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'permission_callback' => $admin,
					'callback'            => static function ( WP_REST_Request $r ) {
						OptionUtils::update( array( 'delete_on_uninstall' => rest_sanitize_boolean( $r->get_param( 'deleteOnUninstall' ) ) ) );
						return self::ok( array( 'deleteOnUninstall' => (bool) OptionUtils::get( 'delete_on_uninstall' ) ) );
					},
					'args'                => array(
						'deleteOnUninstall' => array(
							'type'     => 'boolean',
							'required' => true,
						),
					),
				),
			)
		);
		register_rest_route(
			self::NS,
			'/connection/disconnect',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $admin,
				'callback'            => static function () {
					CloudConnection::disconnect();
					return self::ok( array( 'disconnected' => true ) );
				},
			)
		);
	}
}
