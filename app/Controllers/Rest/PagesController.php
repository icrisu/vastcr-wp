<?php
/**
 * Studio REST API: pages, forms and A/B experiments.
 *
 * @package Vastcr
 */

namespace Vastcr\Controllers\Rest;

use Vastcr\Models\Page;
use Vastcr\Repositories\DocumentRepository;
use Vastcr\Services\ExperimentService;
use Vastcr\Services\FlowRenderer;
use Vastcr\Services\PageService;
use Vastcr\Services\ProjectService;
use Vastcr\Utils\OptionUtils;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Editor routes use cookie auth + nonce with real permission callbacks. Two public
 * routes exist for visitors: form submissions (/forms) and A/B goal beacons (/t); both
 * validate against published content and are rate limited.
 */
class PagesController extends BaseRestController {

	public const SUBMISSION_TYPE = 'vastcr_submission';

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
		$wrap     = static fn( $res, int $status = 200 ) => is_wp_error( $res ) ? $res : self::ok( $res, $status );
		$page     = static function ( int $id ) {
			$post = ProjectService::editable( $id );
			if ( is_wp_error( $post ) ) {
				return $post;
			}
			return Page::POST_TYPE === $post->post_type ? $post : new WP_Error( 'vastcr_not_page', __( 'This project is not a page.', 'vastcr' ), array( 'status' => 400 ) );
		};

		register_rest_route(
			self::NS,
			'/pages/(?P<id>\d+)/settings',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'permission_callback' => $can_edit,
					'args'                => $id_arg,
					'callback'            => static function ( WP_REST_Request $r ) use ( $page, $wrap ) {
						$p = $page( (int) $r['id'] );
						return is_wp_error( $p ) ? $p : $wrap( PageService::settings( (int) $r['id'] ) );
					},
				),
				array(
					'methods'             => WP_REST_Server::EDITABLE,
					'permission_callback' => $can_edit,
					'args'                => $id_arg,
					'callback'            => static fn( WP_REST_Request $r ) => $wrap( PageService::update_settings( (int) $r['id'], (array) $r->get_json_params() ) ),
				),
			)
		);

		register_rest_route(
			self::NS,
			'/projects/(?P<id>\d+)/convert-to-page',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $can_edit,
				'args'                => $id_arg,
				'callback'            => static fn( WP_REST_Request $r ) => $wrap( PageService::convert( (int) $r['id'] ), 201 ),
			)
		);

		register_rest_route(
			self::NS,
			'/projects/(?P<id>\d+)/preview-link',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $can_edit,
				'args'                => $id_arg,
				'callback'            => static function ( WP_REST_Request $r ) use ( $wrap ) {
					$post = ProjectService::editable( (int) $r['id'] );
					return is_wp_error( $post ) ? $post : $wrap(
						array(
							'url'     => PageService::preview_url( (int) $r['id'] ),
							'expires' => gmdate( 'c', time() + 7 * DAY_IN_SECONDS ),
						)
					);
				},
			)
		);

		// ── Forms ──
		register_rest_route(
			self::NS,
			'/forms',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => '__return_true', // Public: visitors submit page forms. Validated below.
				'callback'            => array( self::class, 'submit_form' ),
			)
		);
		register_rest_route(
			self::NS,
			'/pages/(?P<id>\d+)/submissions',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => $can_edit,
				'args'                => $id_arg,
				'callback'            => static function ( WP_REST_Request $r ) use ( $page, $wrap ) {
					$p = $page( (int) $r['id'] );
					if ( is_wp_error( $p ) ) {
						return $p;
					}
					$posts = get_posts(
						array(
							'post_type'      => self::SUBMISSION_TYPE,
							'post_parent'    => (int) $r['id'],
							'post_status'    => 'private',
							'posts_per_page' => 500, // phpcs:ignore WordPress.WP.PostsPerPage.posts_per_page_posts_per_page -- one page's submissions, editor-only export.
						)
					);
					return $wrap(
						array_map(
							static fn( $s ) => array(
								'id'     => $s->ID,
								'date'   => get_post_time( 'c', true, $s ),
								'form'   => (string) get_post_meta( $s->ID, '_vastcr_form', true ),
								'fields' => (array) get_post_meta( $s->ID, '_vastcr_fields', true ),
							),
							$posts
						)
					);
				},
			)
		);

		// ── A/B experiments ──
		register_rest_route(
			self::NS,
			'/pages/(?P<id>\d+)/experiment',
			array(
				array(
					'methods'             => WP_REST_Server::READABLE,
					'permission_callback' => $can_edit,
					'args'                => $id_arg,
					'callback'            => static function ( WP_REST_Request $r ) use ( $page, $wrap ) {
						$p = $page( (int) $r['id'] );
						if ( is_wp_error( $p ) ) {
							return $p;
						}
						$e = ExperimentService::get( (int) $r['id'] );
						return $wrap(
							array(
								'experiment' => $e,
								'stats'      => $e ? ExperimentService::stats( (string) $e['id'] ) : null,
							)
						);
					},
				),
				array(
					'methods'             => WP_REST_Server::CREATABLE,
					'permission_callback' => $can_edit,
					'args'                => $id_arg,
					'callback'            => static fn( WP_REST_Request $r ) => $wrap( ExperimentService::create( (int) $r['id'], (array) $r->get_json_params() ), 201 ),
				),
				array(
					'methods'             => 'PATCH',
					'permission_callback' => $can_edit,
					'args'                => $id_arg,
					'callback'            => static fn( WP_REST_Request $r ) => $wrap( ExperimentService::update( (int) $r['id'], (array) $r->get_json_params() ) ),
				),
				array(
					'methods'             => WP_REST_Server::DELETABLE,
					'permission_callback' => $can_edit,
					'args'                => $id_arg,
					'callback'            => static fn( WP_REST_Request $r ) => $wrap( ExperimentService::delete( (int) $r['id'] ) ),
				),
			)
		);
		register_rest_route(
			self::NS,
			'/pages/(?P<id>\d+)/experiment/variants',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $can_edit,
				'args'                => $id_arg,
				'callback'            => static function ( WP_REST_Request $r ) use ( $page, $wrap ) {
					$p = $page( (int) $r['id'] );
					return is_wp_error( $p ) ? $p : $wrap( ExperimentService::add_variant( (int) $r['id'], sanitize_key( (string) ( $r->get_param( 'from' ) ?? 'a' ) ) ), 201 );
				},
			)
		);
		register_rest_route(
			self::NS,
			'/pages/(?P<id>\d+)/experiment/(?P<action>start|pause)',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => $can_edit,
				'args'                => $id_arg,
				'callback'            => static fn( WP_REST_Request $r ) => $wrap( ExperimentService::set_status( (int) $r['id'], (string) $r['action'] ) ),
			)
		);
		register_rest_route(
			self::NS,
			'/pages/(?P<id>\d+)/experiment/winner',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => static fn() => current_user_can( 'publish_posts' ) ? true : self::forbidden( 'publish_posts' ),
				'args'                => $id_arg,
				'callback'            => static fn( WP_REST_Request $r ) => $wrap( ExperimentService::declare_winner( (int) $r['id'], sanitize_key( (string) $r->get_param( 'variant' ) ) ) ),
			)
		);
		register_rest_route(
			self::NS,
			'/t',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => '__return_true', // Public: anonymous goal beacon, validated against the visitor's cookie.
				'callback'            => static function ( WP_REST_Request $r ) {
					$body = json_decode( (string) $r->get_body(), true );
					$body = is_array( $body ) ? $body : (array) $r->get_params();
					ExperimentService::track( sanitize_key( (string) ( $body['e'] ?? '' ) ), sanitize_key( (string) ( $body['v'] ?? '' ) ), (string) preg_replace( '/[^A-Za-z0-9_-]/', '', (string) ( $body['g'] ?? '' ) ) );
					return new WP_REST_Response( null, 204 );
				},
			)
		);
	}

	/**
	 * Public form submission: validated against the published page, honeypot and rate
	 * limited. Stored as a private submission post; optional webhook.
	 *
	 * @param WP_REST_Request $r Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function submit_form( WP_REST_Request $r ) {
		$params  = $r->get_params();
		$page_id = absint( $params['vx_page'] ?? 0 );
		$form_id = (string) preg_replace( '/[^A-Za-z0-9_-]/', '', (string) ( $params['vx_form'] ?? '' ) );
		$wants   = false !== strpos( (string) $r->get_header( 'accept' ), 'application/json' );
		$back    = static function ( bool $ok ) use ( $wants, $page_id, $form_id ) {
			if ( $wants ) {
				return $ok ? new WP_REST_Response( array( 'ok' => true ), 200 ) : new WP_Error( 'vastcr_form_invalid', __( 'The form could not be sent.', 'vastcr' ), array( 'status' => 400 ) );
			}
			// No JavaScript: back to the page.
			$res = new WP_REST_Response( null, 303 );
			$res->header( 'Location', add_query_arg( 'vx_sent', $ok ? $form_id : '0', $page_id ? (string) get_permalink( $page_id ) : home_url( '/' ) ) . '#' . $form_id );
			return $res;
		};
		if ( '' !== (string) ( $params['vx_hp'] ?? '' ) ) {
			return $back( true ); // Bots get a success they cannot learn from.
		}
		if ( ! $page_id || Page::POST_TYPE !== get_post_type( $page_id ) || 'publish' !== get_post_status( $page_id ) || '' === $form_id ) {
			return $back( false );
		}
		$ip  = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
		$key = 'vastcr_f_' . substr( md5( $ip ), 0, 20 );
		$n   = (int) get_transient( $key );
		if ( $n >= 10 ) {
			return $wants ? new WP_Error( 'vastcr_rate_limited', __( 'Too many submissions. Try again later.', 'vastcr' ), array( 'status' => 429 ) ) : $back( false );
		}
		set_transient( $key, $n + 1, 10 * MINUTE_IN_SECONDS );

		// Find the form in any document the page serves (published or a running variant).
		$docs = array( DocumentRepository::get_published( $page_id ) );
		$exp  = ExperimentService::get( $page_id );
		foreach ( (array) ( $exp['variants'] ?? array() ) as $v ) {
			if ( ! empty( $v['docId'] ) ) {
				$docs[] = DocumentRepository::get_published( (int) $v['docId'] );
			}
		}
		$form = null;
		foreach ( array_filter( $docs ) as $doc ) {
			foreach ( (array) $doc['scenes'] as $scene ) {
				foreach ( FlowRenderer::walk( (array) ( $scene['flow']['children'] ?? array() ) ) as $node ) {
					if ( 'form' === $node['type'] && $node['id'] === $form_id ) {
						$form = $node;
					}
				}
			}
		}
		if ( ! $form ) {
			return $back( false );
		}
		$values = array();
		foreach ( $form['fields'] as $f ) {
			$raw = $params[ 'f_' . $f['id'] ] ?? '';
			$raw = is_string( $raw ) ? wp_unslash( $raw ) : '';
			switch ( $f['kind'] ) {
				case 'email':
					$val = sanitize_email( $raw );
					break;
				case 'textarea':
					$val = mb_substr( sanitize_textarea_field( $raw ), 0, 5000 );
					break;
				case 'checkbox':
					$val = '' !== $raw ? '1' : '';
					break;
				default:
					$val = mb_substr( sanitize_text_field( $raw ), 0, 500 );
			}
			if ( ! empty( $f['required'] ) && '' === $val ) {
				return $back( false );
			}
			$values[ $f['label'] ] = $val;
		}
		$sid = wp_insert_post(
			array(
				'post_type'   => self::SUBMISSION_TYPE,
				'post_status' => 'private',
				'post_parent' => $page_id,
				'post_title'  => mb_substr( (string) ( array_values( array_filter( $values ) )[0] ?? __( 'Submission', 'vastcr' ) ), 0, 120 ),
			)
		);
		if ( $sid && ! is_wp_error( $sid ) ) {
			update_post_meta( $sid, '_vastcr_form', $form_id );
			update_post_meta( $sid, '_vastcr_fields', $values );
		}
		$webhook = (string) OptionUtils::get( 'form_webhook' );
		if ( '' !== $webhook && wp_http_validate_url( $webhook ) ) {
			wp_remote_post(
				$webhook,
				array(
					'blocking' => false,
					'timeout'  => 3,
					'headers'  => array( 'Content-Type' => 'application/json' ),
					'body'     => wp_json_encode(
						array(
							'page'   => get_permalink( $page_id ),
							'form'   => $form_id,
							'fields' => $values,
							'date'   => gmdate( 'c' ),
						)
					),
				)
			);
		}
		/**
		 * Fires after a VASTCR page form was submitted (integrations: CRM, newsletter…).
		 *
		 * @param array<string,string> $values  Field label => value.
		 * @param int                  $page_id Page id.
		 * @param string               $form_id Form node id.
		 */
		do_action( 'vastcr_form_submitted', $values, $page_id, $form_id );
		return $back( true );
	}
}
