<?php
/**
 * Shared REST helpers.
 *
 * @package Vastcr
 */

namespace Vastcr\Controllers\Rest;

use Vastcr\Services\DocumentValidator;
use WP_Error;
use WP_REST_Response;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Base controller: namespace, response helpers and capability errors that name the
 * missing capability (useful for humans and AI agents alike).
 */
abstract class BaseRestController {

	public const NS = 'vastcr/v1';

	/**
	 * Registers routes.
	 */
	abstract public static function register_routes(): void;

	/**
	 * Success envelope.
	 *
	 * @param mixed $data   Payload.
	 * @param int   $status HTTP status.
	 */
	protected static function ok( $data, int $status = 200 ): WP_REST_Response {
		return new WP_REST_Response( array( 'data' => DocumentValidator::payload_for_json( $data ) ), $status );
	}

	/**
	 * Capability error.
	 *
	 * @param string $capability Missing capability.
	 */
	protected static function forbidden( string $capability ): WP_Error {
		return new WP_Error(
			'vastcr_forbidden',
			/* translators: %s: WordPress capability name. */
			sprintf( __( 'Your WordPress user is missing the "%s" capability for this action.', 'vastcr' ), $capability ),
			array(
				'status'     => rest_authorization_required_code(),
				'capability' => $capability,
			)
		);
	}

	/**
	 * Not found error.
	 */
	protected static function not_found(): WP_Error {
		return new WP_Error( 'vastcr_not_found', __( 'Project not found.', 'vastcr' ), array( 'status' => 404 ) );
	}
}
