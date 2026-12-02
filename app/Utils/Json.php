<?php
/**
 * JSON helpers.
 *
 * @package Vastcr
 */

namespace Vastcr\Utils;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Strict JSON encode/decode (associative arrays, depth-limited).
 */
class Json {
	/**
	 * Decodes JSON into an array, or null on failure.
	 *
	 * @param string $json Raw JSON.
	 * @return array<mixed>|null
	 */
	public static function decode( string $json ): ?array {
		$data = json_decode( $json, true, 128 );
		return is_array( $data ) ? $data : null;
	}

	/**
	 * Encodes to compact JSON (slashes and unicode unescaped).
	 *
	 * @param mixed $value Value.
	 */
	public static function encode( $value ): string {
		$json = wp_json_encode( $value, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE );
		return false === $json ? '' : $json;
	}
}
