<?php
/**
 * Connection between this site and VASTCR Cloud.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Utils\OptionUtils;
use WP_Error;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Pairing flow:
 *  1. An administrator clicks "Connect" → start() stores a random state and returns
 *     the VASTCR Cloud approval URL (the browser goes there).
 *  2. The signed-in VASTCR owner approves; VASTCR Cloud redirects back to Studio with
 *     a one-time code.
 *  3. complete() exchanges code + state server-to-server for a per-site secret.
 * The secret is stored with autoload disabled and never leaves PHP.
 */
class CloudConnection {

	public const OPTION  = 'vastcr_connection';
	public const PAIRING = 'vastcr_pairing';

	/**
	 * Stored connection or null.
	 *
	 * @return array<string,mixed>|null
	 */
	public static function get(): ?array {
		$c = get_option( self::OPTION );
		return is_array( $c ) && ! empty( $c['site_id'] ) && ! empty( $c['secret'] ) ? $c : null;
	}

	/**
	 * Non-secret status for the UI.
	 *
	 * @return array<string,mixed>
	 */
	public static function public_status(): array {
		$c = self::get();
		if ( ! $c ) {
			return array(
				'connected' => false,
				'cloudUrl'  => OptionUtils::cloud_url(),
			);
		}
		$user = get_userdata( (int) $c['wp_user_id'] );
		return array(
			'connected'   => true,
			'account'     => $c['account'] ?? null,
			'connectedAt' => $c['connected_at'] ?? null,
			'actsAs'      => $user ? $user->user_login : null,
			'cloudUrl'    => $c['cloud_url'],
		);
	}

	/**
	 * Begins pairing.
	 *
	 * @return array{authorizeUrl:string}|WP_Error
	 */
	public static function start() {
		$cloud = OptionUtils::cloud_url();
		if ( ! $cloud ) {
			return new WP_Error( 'vastcr_no_cloud', __( 'VASTCR Cloud URL is not configured.', 'vastcr' ), array( 'status' => 400 ) );
		}
		$state = wp_generate_password( 40, false, false );
		set_transient(
			self::PAIRING,
			array(
				'state'   => $state,
				'user_id' => get_current_user_id(),
			),
			20 * MINUTE_IN_SECONDS
		);
		$url = add_query_arg(
			array(
				'site_url'   => rawurlencode( home_url( '/' ) ),
				'rest_url'   => rawurlencode( rest_url() ),
				'state'      => $state,
				'return_url' => rawurlencode( admin_url( 'admin.php?page=vastcr' ) ),
				'site_name'  => rawurlencode( get_bloginfo( 'name' ) ),
			),
			$cloud . '/en/connect'
		);
		return array( 'authorizeUrl' => $url );
	}

	/**
	 * Exchanges the one-time code for the connection secret.
	 *
	 * @param string $code  One-time code.
	 * @param string $state State echoed by VASTCR Cloud.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function complete( string $code, string $state ) {
		$pairing = get_transient( self::PAIRING );
		if ( ! is_array( $pairing ) || ! hash_equals( (string) $pairing['state'], $state ) ) {
			return new WP_Error( 'vastcr_pairing_state', __( 'This connection request has expired. Please start again.', 'vastcr' ), array( 'status' => 400 ) );
		}
		if ( get_current_user_id() !== (int) $pairing['user_id'] ) {
			return new WP_Error( 'vastcr_pairing_user', __( 'Please finish the connection as the administrator who started it.', 'vastcr' ), array( 'status' => 403 ) );
		}
		$user     = wp_get_current_user();
		$response = wp_remote_post(
			OptionUtils::cloud_url() . '/api/sites/exchange',
			array(
				'timeout' => 20,
				'headers' => array( 'Content-Type' => 'application/json' ),
				'body'    => wp_json_encode(
					array(
						'code'           => $code,
						'state'          => $state,
						'siteUrl'        => home_url( '/' ),
						'restUrl'        => rest_url(),
						'siteName'       => get_bloginfo( 'name' ),
						'wpVersion'      => get_bloginfo( 'version' ),
						'pluginVersion'  => VASTCR_VERSION,
						'hasWooCommerce' => WooCatalog::available(),
						'wpUserId'       => $user->ID,
						'wpUserLogin'    => $user->user_login,
					)
				),
			)
		);
		if ( is_wp_error( $response ) ) {
			return new WP_Error( 'vastcr_cloud_unreachable', __( 'VASTCR Cloud could not be reached. Please try again.', 'vastcr' ), array( 'status' => 502 ) );
		}
		$status = wp_remote_retrieve_response_code( $response );
		$body   = json_decode( wp_remote_retrieve_body( $response ), true );
		if ( 200 !== $status || empty( $body['siteId'] ) || empty( $body['secret'] ) ) {
			$message = is_array( $body ) && ! empty( $body['error'] ) ? sanitize_text_field( (string) $body['error'] ) : __( 'VASTCR Cloud rejected the connection.', 'vastcr' );
			return new WP_Error( 'vastcr_pairing_failed', $message, array( 'status' => 400 ) );
		}
		delete_transient( self::PAIRING );
		update_option(
			self::OPTION,
			array(
				'site_id'      => sanitize_text_field( (string) $body['siteId'] ),
				'secret'       => (string) $body['secret'],
				'account'      => isset( $body['account'] ) ? sanitize_text_field( (string) $body['account'] ) : null,
				'wp_user_id'   => $user->ID,
				'cloud_url'    => OptionUtils::cloud_url(),
				'connected_at' => gmdate( 'c' ),
			),
			false
		);
		return self::public_status();
	}

	/**
	 * Disconnects locally and tells VASTCR Cloud (best effort).
	 *
	 * @param bool $notify Notify the Cloud.
	 */
	public static function disconnect( bool $notify = true ): void {
		$c = self::get();
		if ( $c && $notify ) {
			$route = '/api/sites/revoke';
			$body  = wp_json_encode( array( 'siteId' => $c['site_id'] ) );
			wp_remote_post(
				$c['cloud_url'] . $route,
				array(
					'timeout'  => 8,
					'blocking' => true,
					'headers'  => array_merge( array( 'Content-Type' => 'application/json' ), RequestSigner::sign( $c['secret'], $c['site_id'], 'POST', $route, (string) $body ) ),
					'body'     => $body,
				)
			);
		}
		delete_option( self::OPTION );
	}

	/**
	 * Changes the WordPress user the Cloud acts as (must exist and be able to edit posts).
	 *
	 * @param int $user_id User ID.
	 * @return true|WP_Error
	 */
	public static function set_acting_user( int $user_id ) {
		$c = self::get();
		if ( ! $c ) {
			return new WP_Error( 'vastcr_not_connected', __( 'This site is not connected.', 'vastcr' ), array( 'status' => 400 ) );
		}
		if ( ! user_can( $user_id, 'edit_posts' ) ) {
			return new WP_Error( 'vastcr_user', __( 'That user cannot edit content.', 'vastcr' ), array( 'status' => 400 ) );
		}
		$c['wp_user_id'] = $user_id;
		update_option( self::OPTION, $c, false );
		return true;
	}
}
