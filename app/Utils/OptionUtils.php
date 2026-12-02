<?php
/**
 * Plugin options.
 *
 * @package Vastcr
 */

namespace Vastcr\Utils;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Single options array for user-facing settings.
 * Secrets (the Cloud connection) are stored separately with autoload disabled.
 */
class OptionUtils {

	public const OPTION = 'vastcr_settings';

	public const DEFAULTS = array(
		'cloud_url'           => 'https://vastcr.com',
		'delete_on_uninstall' => false,
		'templates_enabled'   => true,
	);

	/**
	 * All settings merged with defaults.
	 *
	 * @return array<string,mixed>
	 */
	public static function all(): array {
		$stored = get_option( self::OPTION, array() );
		return array_merge( self::DEFAULTS, is_array( $stored ) ? $stored : array() );
	}

	/**
	 * One setting.
	 *
	 * @param string $key Key.
	 * @return mixed
	 */
	public static function get( string $key ) {
		$all = self::all();
		return $all[ $key ] ?? null;
	}

	/**
	 * Updates settings (sanitised by the caller).
	 *
	 * @param array<string,mixed> $values Values.
	 */
	public static function update( array $values ): void {
		update_option( self::OPTION, array_merge( self::all(), $values ), false );
	}

	/**
	 * VASTCR Cloud base URL (overridable with the VASTCR_CLOUD_URL constant for development).
	 */
	public static function cloud_url(): string {
		$url = defined( 'VASTCR_CLOUD_URL' ) ? (string) constant( 'VASTCR_CLOUD_URL' ) : (string) self::get( 'cloud_url' );
		return untrailingslashit( esc_url_raw( $url ) );
	}
}
