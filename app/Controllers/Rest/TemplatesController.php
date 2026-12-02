<?php
/**
 * Studio endpoints for local templates.
 *
 * @package Vastcr
 */

namespace Vastcr\Controllers\Rest;

use Vastcr\Services\TemplateService;
use WP_REST_Request;
use WP_REST_Server;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * List / save-as / use / delete templates.
 */
class TemplatesController extends BaseRestController {

	/**
	 * Registers routes.
	 */
	public static function register_routes(): void {
		$can_edit = static fn() => current_user_can( 'edit_posts' ) ? true : self::forbidden( 'edit_posts' );
		register_rest_route(
			self::NS,
			'/templates',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'permission_callback' => $can_edit,
					'callback'            => static fn() => self::ok( TemplateService::list() ),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'permission_callback' => $can_edit,
					'callback'            => static function ( WP_REST_Request $r ) {
						$res = TemplateService::save_from_project( (int) $r->get_param( 'projectId' ), (string) $r->get_param( 'name' ), (string) $r->get_param( 'description' ) );
						return is_wp_error( $res ) ? $res : self::ok( $res, 201 );
					},
					'args'                => array(
						'projectId'   => array(
							'type'              => 'integer',
							'required'          => true,
							'sanitize_callback' => 'absint',
						),
						'name'        => array(
							'type'              => 'string',
							'sanitize_callback' => 'sanitize_text_field',
						),
						'description' => array(
							'type'              => 'string',
							'sanitize_callback' => 'sanitize_text_field',
						),
					),
				),
			)
		);
		register_rest_route(
			self::NS,
			'/templates/(?P<id>\d+)/use',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $can_edit,
				'callback'            => static function ( WP_REST_Request $r ) {
					$res = TemplateService::create_project( (int) $r['id'], (string) $r->get_param( 'title' ) );
					return is_wp_error( $res ) ? $res : self::ok( $res, 201 );
				},
				'args'                => array(
					'id'    => array(
						'type'              => 'integer',
						'sanitize_callback' => 'absint',
					),
					'title' => array(
						'type'              => 'string',
						'sanitize_callback' => 'sanitize_text_field',
					),
				),
			)
		);
		register_rest_route(
			self::NS,
			'/templates/(?P<id>\d+)',
			array(
				'methods'             => WP_REST_Server::DELETABLE,
				'permission_callback' => static fn() => current_user_can( 'delete_posts' ) ? true : self::forbidden( 'delete_posts' ),
				'callback'            => static fn( WP_REST_Request $r ) => self::ok( array( 'deleted' => TemplateService::delete( (int) $r['id'] ) ) ),
				'args'                => array(
					'id' => array(
						'type'              => 'integer',
						'sanitize_callback' => 'absint',
					),
				),
			)
		);
	}
}
