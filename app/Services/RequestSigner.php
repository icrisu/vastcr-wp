<?php
/**
 * VASTCR Cloud request signatures.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * canonical = "v1\n" . METHOD . "\n" . route . "\n" . timestamp . "\n" . nonce . "\n" . sha256hex(body)
 * signature = "v1=" . hex(HMAC-SHA256(secret, canonical))
 */
class RequestSigner {

	public const MAX_SKEW = 300;

	/**
	 * Canonical string.
	 *
	 * @param string $method    HTTP method.
	 * @param string $route     REST route.
	 * @param string $timestamp Unix seconds.
	 * @param string $nonce     32 hex chars.
	 * @param string $body      Raw body.
	 */
	public static function canonical( string $method, string $route, string $timestamp, string $nonce, string $body ): string {
		return implode( "\n", array( 'v1', strtoupper( $method ), $route, $timestamp, $nonce, hash( 'sha256', $body ) ) );
	}

	/**
	 * Signs a request (used for callbacks to VASTCR Cloud).
	 *
	 * @param string $secret Shared secret.
	 * @param string $method Method.
	 * @param string $route  Route/path.
	 * @param string $body   Body.
	 * @return array<string,string> Headers.
	 */
	public static function sign( string $secret, string $site_id, string $method, string $route, string $body ): array {
		$ts    = (string) time();
		$nonce = bin2hex( random_bytes( 16 ) );
		return array(
			'X-Vastcr-Site'      => $site_id,
			'X-Vastcr-Timestamp' => $ts,
			'X-Vastcr-Nonce'     => $nonce,
			'X-Vastcr-Signature' => 'v1=' . hash_hmac( 'sha256', self::canonical( $method, $route, $ts, $nonce, $body ), $secret ),
		);
	}

	/**
	 * Verifies a signature, timestamp window and one-time nonce.
	 *
	 * @param string $secret    Secret.
	 * @param string $method    Method.
	 * @param string $route     Route.
	 * @param string $body      Body.
	 * @param string $timestamp Timestamp header.
	 * @param string $nonce     Nonce header.
	 * @param string $signature Signature header.
	 * @return true|string True or a failure reason.
	 */
	public static function verify( string $secret, string $method, string $route, string $body, string $timestamp, string $nonce, string $signature ) {
		if ( ! ctype_digit( $timestamp ) || abs( time() - (int) $timestamp ) > self::MAX_SKEW ) {
			return 'timestamp';
		}
		if ( ! preg_match( '/^[a-f0-9]{32}$/', $nonce ) ) {
			return 'nonce';
		}
		$parts = explode( '=', $signature, 2 );
		if ( 2 !== count( $parts ) || 'v1' !== $parts[0] ) {
			return 'format';
		}
		$expected = hash_hmac( 'sha256', self::canonical( $method, $route, $timestamp, $nonce, $body ), $secret );
		if ( ! hash_equals( $expected, $parts[1] ) ) {
			return 'signature';
		}
		// Replay protection: a nonce is accepted once within the validity window.
		$key = 'vastcr_n_' . $nonce;
		if ( get_transient( $key ) ) {
			return 'replay';
		}
		set_transient( $key, 1, 2 * self::MAX_SKEW );
		return true;
	}
}
