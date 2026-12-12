<?php
/**
 * Studio REST API: projects.
 *
 * @package Vastcr
 */

namespace Vastcr\Controllers\Rest;

use Vastcr\Repositories\DocumentRepository;
use Vastcr\Services\EmbedService;
use Vastcr\Services\ProjectService;
use WP_REST_Request;
use WP_REST_Server;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Cookie-authenticated (X-WP-Nonce) endpoints used by VASTCR Studio.
 * Every route has a real permission_callback; handlers re-check per-object caps.
 */
class ProjectsController extends BaseRestController {

	/**
	 * Registers routes.
	 */
	public static function register_routes(): void {
		$can_edit = static fn() => current_user_can( 'edit_posts' ) ? true : self::forbidden( 'edit_posts' );
		$id_arg   = array(
			'id' => array(
				'type'              => 'integer',
				'required'          => true,
				'sanitize_callback' => 'absint',
			),
		);

		register_rest_route(
			self::NS,
			'/projects',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'permission_callback' => $can_edit,
					'callback'            => static fn( WP_REST_Request $r ) => self::ok(
						ProjectService::list(
							array(
								'search'   => $r->get_param( 'search' ),
								'type'     => $r->get_param( 'type' ),
								'page'     => $r->get_param( 'page' ),
								'per_page' => $r->get_param( 'per_page' ),
							)
						)
					),
					'args'                => array(
						'search'   => array(
							'type'              => 'string',
							'sanitize_callback' => 'sanitize_text_field',
						),
						'type'     => array(
							'type'              => 'string',
							'sanitize_callback' => 'sanitize_key',
						),
						'page'     => array(
							'type'              => 'integer',
							'sanitize_callback' => 'absint',
						),
						'per_page' => array(
							'type'              => 'integer',
							'sanitize_callback' => 'absint',
						),
					),
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'permission_callback' => $can_edit,
					'callback'            => static function ( WP_REST_Request $r ) {
						$res = ProjectService::create( $r->get_param( 'doc' ), 'studio' );
						return is_wp_error( $res ) ? $res : self::ok( $res, 201 );
					},
					'args'                => array(
						'doc' => array(
							'type'     => 'object',
							'required' => true,
						),
					),
				),
			)
		);

		register_rest_route(
			self::NS,
			'/projects/(?P<id>\d+)',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'permission_callback' => $can_edit,
					'callback'            => static function ( WP_REST_Request $r ) {
						$res = ProjectService::get( (int) $r['id'] );
						return is_wp_error( $res ) ? $res : self::ok( $res );
					},
					'args'                => $id_arg,
				),
				array(
					'methods'             => WP_REST_Server::EDITABLE,
					'permission_callback' => $can_edit,
					'callback'            => static function ( WP_REST_Request $r ) {
						$if_match = $r->get_header( 'if_match' );
						$revision = null !== $r->get_param( 'revision' ) ? (int) $r->get_param( 'revision' ) : ( $if_match ? (int) trim( $if_match, '"W/' ) : null );
						$res      = ProjectService::save( (int) $r['id'], $r->get_param( 'doc' ), $revision, 'studio' );
						return is_wp_error( $res ) ? $res : self::ok( $res );
					},
					'args'                => array_merge(
						$id_arg,
						array(
							'doc'      => array(
								'type'     => 'object',
								'required' => true,
							),
							'revision' => array(
								'type'              => 'integer',
								'sanitize_callback' => 'absint',
							),
						)
					),
				),
				array(
					'methods'             => WP_REST_Server::DELETABLE,
					'permission_callback' => $can_edit,
					'callback'            => static function ( WP_REST_Request $r ) {
						$res = ProjectService::trash( (int) $r['id'] );
						return is_wp_error( $res ) ? $res : self::ok( $res );
					},
					'args'                => $id_arg,
				),
			)
		);

		register_rest_route(
			self::NS,
			'/projects/(?P<id>\d+)/publish',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $can_edit,
				'callback'            => static function ( WP_REST_Request $r ) {
					$res = ProjectService::publish( (int) $r['id'] );
					return is_wp_error( $res ) ? $res : self::ok( $res );
				},
				'args'                => $id_arg,
			)
		);

		register_rest_route(
			self::NS,
			'/projects/(?P<id>\d+)/unpublish',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => static fn() => current_user_can( 'publish_posts' ) ? true : self::forbidden( 'publish_posts' ),
				'callback'            => static function ( WP_REST_Request $r ) {
					$post = ProjectService::editable( (int) $r['id'] );
					if ( is_wp_error( $post ) ) {
						return $post;
					}
					DocumentRepository::unpublish( (int) $r['id'] );
					return self::ok( array( 'id' => (int) $r['id'] ) );
				},
				'args'                => $id_arg,
			)
		);

		register_rest_route(
			self::NS,
			'/projects/(?P<id>\d+)/embed',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'permission_callback' => $can_edit,
					'callback'            => static function ( WP_REST_Request $r ) {
						$res = EmbedService::describe( (int) $r['id'] );
						return is_wp_error( $res ) ? $res : self::ok( $res );
					},
					'args'                => $id_arg,
				),
				array(
					'methods'             => WP_REST_Server::EDITABLE,
					'permission_callback' => static fn() => current_user_can( 'publish_posts' ) ? true : self::forbidden( 'publish_posts' ),
					'callback'            => static function ( WP_REST_Request $r ) {
						$res = EmbedService::update( (int) $r['id'], (array) $r->get_json_params() );
						return is_wp_error( $res ) ? $res : self::ok( $res );
					},
					'args'                => $id_arg,
				),
			)
		);

		register_rest_route(
			self::NS,
			'/projects/(?P<id>\d+)/revisions',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => $can_edit,
				'callback'            => static function ( WP_REST_Request $r ) {
					$post = ProjectService::editable( (int) $r['id'] );
					return is_wp_error( $post ) ? $post : self::ok( DocumentRepository::revisions( (int) $r['id'] ) );
				},
				'args'                => $id_arg,
			)
		);

		register_rest_route(
			self::NS,
			'/projects/(?P<id>\d+)/revisions/(?P<revision>\d+)',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => $can_edit,
				'callback'            => static function ( WP_REST_Request $r ) {
					$post = ProjectService::editable( (int) $r['id'] );
					if ( is_wp_error( $post ) ) {
						return $post;
					}
					$doc = DocumentRepository::revision_doc( (int) $r['id'], (int) $r['revision'] );
					return $doc ? self::ok( array( 'doc' => $doc ) ) : self::not_found();
				},
				'args'                => array_merge(
					$id_arg,
					array(
						'revision' => array(
							'type'              => 'integer',
							'sanitize_callback' => 'absint',
						),
					)
				),
			)
		);
	}
}
