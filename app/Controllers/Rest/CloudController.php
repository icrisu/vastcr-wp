<?php
/**
 * Signed endpoint used by VASTCR Cloud (MCP tools).
 *
 * @package Vastcr
 */

namespace Vastcr\Controllers\Rest;

use Vastcr\Repositories\DocumentRepository;
use Vastcr\Services\BrandVault;
use Vastcr\Services\CloudConnection;
use Vastcr\Services\DocumentValidator;
use Vastcr\Services\ProjectService;
use Vastcr\Services\RequestSigner;
use Vastcr\Services\TransferService;
use Vastcr\Services\TemplateService;
use Vastcr\Services\WooCatalog;
use Vastcr\Utils\Json;
use Vastcr\Services\PageService;
use Vastcr\Services\ExperimentService;
use WP_Error;
use WP_REST_Request;
use WP_REST_Response;
use WP_REST_Server;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * POST /vastcr/v1/cloud/<action>
 *
 * Every request must carry a valid HMAC signature with this site's connection secret
 * (fresh timestamp, single-use nonce). The request then runs as the WordPress user
 * the connection is bound to, and every action re-checks that user's capabilities:
 * VASTCR Cloud and the AI agent are never trusted for authorisation.
 * Only this narrow, typed set of actions exists: no file, option or code access.
 */
class CloudController extends BaseRestController {

	/** Transient prefix for receipts (+ sha256 key = 76 chars). */
	private const RECEIPT_PREFIX = 'vastcr_rcpt_';

	/** Actions that change data: idempotent through operation receipts (7-day transients). */
	private const WRITE_ACTIONS = array( 'projects.create', 'projects.save', 'projects.publish', 'projects.import', 'templates.save', 'templates.use', 'templates.import', 'brand.set', 'pages.settings', 'pages.convert', 'experiments.create', 'experiments.variant', 'experiments.start', 'experiments.pause', 'experiments.winner' );

	/**
	 * Registers the route.
	 */
	public static function register_routes(): void {
		register_rest_route(
			self::NS,
			'/cloud/(?P<action>[a-z]+\.[a-z]+)',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'permission_callback' => array( self::class, 'authorize' ),
				'callback'            => array( self::class, 'handle' ),
			)
		);
	}

	/**
	 * Verifies the signature and switches to the bound user.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return true|WP_Error
	 */
	public static function authorize( WP_REST_Request $request ) {
		$conn = CloudConnection::get();
		$site = (string) $request->get_header( 'x_vastcr_site' );
		if ( ! $conn || '' === $site || ! hash_equals( (string) $conn['site_id'], $site ) ) {
			return new WP_Error( 'vastcr_not_connected', __( 'This site is not connected to VASTCR Cloud.', 'vastcr' ), array( 'status' => 401 ) );
		}
		$check = RequestSigner::verify(
			(string) $conn['secret'],
			$request->get_method(),
			$request->get_route(),
			$request->get_body(),
			(string) $request->get_header( 'x_vastcr_timestamp' ),
			(string) $request->get_header( 'x_vastcr_nonce' ),
			(string) $request->get_header( 'x_vastcr_signature' )
		);
		if ( true !== $check ) {
			$code = 'replay' === $check ? 'vastcr_replay' : 'vastcr_signature_invalid';
			return new WP_Error( $code, __( 'Invalid VASTCR Cloud signature.', 'vastcr' ), array( 'status' => 401 ) );
		}
		$user = get_userdata( (int) $conn['wp_user_id'] );
		if ( ! $user || ! user_can( $user, 'edit_posts' ) ) {
			return new WP_Error(
				'vastcr_forbidden',
				__( 'The WordPress user this connection acts as no longer exists or cannot edit content. Reconnect the site.', 'vastcr' ),
				array(
					'status'     => 403,
					'capability' => 'edit_posts',
				)
			);
		}
		wp_set_current_user( $user->ID );
		return true;
	}

	/**
	 * Dispatches an action.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return WP_REST_Response|WP_Error
	 */
	public static function handle( WP_REST_Request $request ) {
		$action = (string) $request['action'];
		$json   = Json::decode( $request->get_body() ) ?? array();
		$params = is_array( $json['params'] ?? null ) ? $json['params'] : array();
		$op_id  = isset( $json['opId'] ) && is_string( $json['opId'] ) && preg_match( '/^[A-Za-z0-9_-]{8,80}$/', $json['opId'] ) ? $json['opId'] : null;

		$receipt_key = null;
		if ( $op_id && in_array( $action, self::WRITE_ACTIONS, true ) ) {
			$conn        = CloudConnection::get();
			$receipt_key = hash( 'sha256', $conn['site_id'] . '|' . $op_id . '|' . $action );
			$stored      = self::receipt( $receipt_key );
			if ( $stored ) {
				$stored['response']['data'] = DocumentValidator::payload_for_json( $stored['response']['data'] ?? null );

				$res = new WP_REST_Response( $stored['response'], $stored['status'] );
				$res->header( 'X-Vastcr-Replayed', '1' );
				return $res;
			}
		}

		$result = self::run( $action, $params );
		if ( $result instanceof WP_Error ) {
			return $result;
		}
		$response = array( 'data' => DocumentValidator::payload_for_json( $result ) );
		if ( $receipt_key ) {
			self::store_receipt( $receipt_key, $response );
		}
		return new WP_REST_Response( $response, 200 );
	}

	/**
	 * Action table.
	 *
	 * @param string              $action Action.
	 * @param array<string,mixed> $p      Params.
	 * @return mixed|WP_Error
	 */
	private static function run( string $action, array $p ) {
		$id = isset( $p['projectId'] ) ? absint( $p['projectId'] ) : 0;
		switch ( $action ) {
			case 'connection.ping':
				return array(
					'pluginVersion' => VASTCR_VERSION,
					'wpVersion'     => get_bloginfo( 'version' ),
					'woocommerce'   => WooCatalog::available(),
					'actsAs'        => wp_get_current_user()->user_login,
				);
			case 'connection.revoke':
				CloudConnection::disconnect( false );
				return array( 'revoked' => true );
			case 'site.context':
				return array(
					'name'         => get_bloginfo( 'name' ),
					'tagline'      => get_bloginfo( 'description' ),
					'url'          => home_url( '/' ),
					'language'     => get_bloginfo( 'language' ),
					'theme'        => wp_get_theme()->get( 'Name' ),
					'woocommerce'  => WooCatalog::available(),
					'currency'     => function_exists( 'get_woocommerce_currency' ) ? get_woocommerce_currency() : null,
					'brand'        => BrandVault::get(),
					'projectCount' => (int) ( wp_count_posts( 'vastcr_project' )->draft + wp_count_posts( 'vastcr_project' )->publish ),
					'pageCount'    => (int) ( wp_count_posts( 'vastcr_page' )->draft + wp_count_posts( 'vastcr_page' )->publish ),
					'pageBase'     => \Vastcr\Models\Page::base(),
					'capabilities' => array(
						'publish' => current_user_can( 'publish_posts' ),
						'upload'  => current_user_can( 'upload_files' ),
					),
				);
			case 'projects.list':
				return ProjectService::list(
					array(
						'search'   => $p['search'] ?? '',
						'type'     => $p['type'] ?? '',
						'per_page' => 50,
					)
				);
			case 'projects.get':
				return ProjectService::get( $id );
			case 'projects.create':
				return ProjectService::create( $p['doc'] ?? null, 'cloud' );
			case 'projects.save':
				return ProjectService::save( $id, $p['doc'] ?? null, isset( $p['revision'] ) ? (int) $p['revision'] : null, 'cloud' );
			case 'projects.publish':
				return ProjectService::publish( $id );
			case 'projects.import':
				return TransferService::import(
					$p['doc'] ?? null,
					esc_url_raw( (string) ( $p['sourceUrl'] ?? '' ) ),
					array(
						'product_mapping' => in_array( $p['productMapping'] ?? 'sku', array( 'sku', 'none' ), true ) ? $p['productMapping'] ?? 'sku' : 'sku',
						'title'           => $p['title'] ?? null,
					)
				);
			case 'projects.revisions':
				$post = ProjectService::editable( $id );
				return is_wp_error( $post ) ? $post : DocumentRepository::revisions( $id );
			case 'templates.list':
				return TemplateService::list();
			case 'templates.save':
				return TemplateService::save_from_project( $id, (string) ( $p['name'] ?? '' ), (string) ( $p['description'] ?? '' ) );
			case 'templates.import':
				return TemplateService::import_official( esc_url_raw( (string) ( $p['packageUrl'] ?? '' ) ), (string) ( $p['sha256'] ?? '' ), (string) ( $p['title'] ?? '' ) );
			case 'templates.use':
				return TemplateService::create_project( absint( $p['templateId'] ?? 0 ), (string) ( $p['title'] ?? '' ) );
			case 'catalog.search':
				if ( ! WooCatalog::available() ) {
					return new WP_Error( 'vastcr_no_woocommerce', __( 'WooCommerce is not active on this site.', 'vastcr' ), array( 'status' => 404 ) );
				}
				return WooCatalog::search(
					array(
						'search'   => $p['search'] ?? '',
						'category' => $p['category'] ?? '',
						'ids'      => isset( $p['ids'] ) && is_array( $p['ids'] ) ? $p['ids'] : null,
						'limit'    => $p['limit'] ?? 20,
						'orderby'  => $p['orderby'] ?? 'date',
					)
				);
			case 'catalog.get':
				$product = WooCatalog::get( absint( $p['productId'] ?? 0 ) );
				return $product ? $product : new WP_Error( 'vastcr_not_found', __( 'Product not found or not published.', 'vastcr' ), array( 'status' => 404 ) );
			case 'catalog.categories':
				return WooCatalog::categories();
			// ── Pages (documents with "type":"page" are created with projects.create) ──
			case 'pages.get':
				$post = ProjectService::editable( $id );
				return is_wp_error( $post ) ? $post : PageService::settings( $id );
			case 'pages.settings':
				return PageService::update_settings( $id, is_array( $p['settings'] ?? null ) ? $p['settings'] : array() );
			case 'pages.convert':
				return PageService::convert( $id );
			case 'pages.preview':
				$post = ProjectService::editable( $id );
				return is_wp_error( $post ) ? $post : array( 'url' => PageService::preview_url( $id ) );
			// ── A/B experiments ──
			case 'experiments.get':
				$post = ProjectService::editable( $id );
				if ( is_wp_error( $post ) ) {
					return $post;
				}
				$e = ExperimentService::get( $id );
				return array(
					'experiment' => $e,
					'stats'      => $e ? ExperimentService::stats( (string) $e['id'] ) : null,
				);
			case 'experiments.create':
				return ExperimentService::create(
					$id,
					array(
						'name'  => $p['name'] ?? '',
						'goals' => $p['goals'] ?? array(),
					)
				);
			case 'experiments.variant':
				return ExperimentService::add_variant( $id, sanitize_key( (string) ( $p['from'] ?? 'a' ) ) );
			case 'experiments.start':
				return ExperimentService::set_status( $id, 'start' );
			case 'experiments.pause':
				return ExperimentService::set_status( $id, 'pause' );
			case 'experiments.winner':
				return ExperimentService::declare_winner( $id, sanitize_key( (string) ( $p['variant'] ?? '' ) ) );
			case 'brand.get':
				return BrandVault::get();
			case 'brand.analyze':
				return BrandVault::analyze();
			case 'brand.set':
				if ( ! current_user_can( 'manage_options' ) ) {
					return new WP_Error(
						'vastcr_forbidden',
						__( 'Saving the site brand requires an administrator.', 'vastcr' ),
						array(
							'status'     => 403,
							'capability' => 'manage_options',
						)
					);
				}
				return BrandVault::set( is_array( $p['brand'] ?? null ) ? $p['brand'] : array() );
		}
		return new WP_Error( 'vastcr_unknown_action', __( 'Unknown action.', 'vastcr' ), array( 'status' => 404 ) );
	}

	/**
	 * Stored receipt.
	 *
	 * @param string $key Key.
	 * @return array{status:int,response:mixed}|null
	 */
	private static function receipt( string $key ): ?array {
		$stored = get_transient( self::RECEIPT_PREFIX . $key );
		if ( ! is_array( $stored ) || ! isset( $stored['status'] ) || ! array_key_exists( 'response', $stored ) ) {
			return null;
		}
		return array(
			'status'   => (int) $stored['status'],
			'response' => $stored['response'],
		);
	}

	/**
	 * Stores a receipt. WordPress expires it after 7 days, so no pruning is needed.
	 *
	 * @param string $key      Key.
	 * @param mixed  $response Response.
	 */
	private static function store_receipt( string $key, $response ): void {
		set_transient(
			self::RECEIPT_PREFIX . $key,
			array(
				'status'   => 200,
				'response' => $response,
			),
			7 * DAY_IN_SECONDS
		);
	}
}
