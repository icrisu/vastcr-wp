<?php
/**
 * Frontend asset loading.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Hooks\ActionEnqueue;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Loads the stage CSS, the player module and the @font-face rules for only the fonts a
 * project uses. Fonts are bundled in the plugin (no third-party font CDN).
 */
class Assets {

	/**
	 * Families already printed.
	 *
	 * @var array<string,bool>
	 */
	private static array $fonts_done = array();

	/**
	 * Font registry.
	 *
	 * @return array<int,array{family:string,category:string,faces:array<int,array{file:string,weight:string,style:string}>}>
	 */
	public static function font_registry(): array {
		static $registry = null;
		if ( null === $registry ) {
			$raw      = file_get_contents( VASTCR_PATH . 'assets/fonts/fonts.json' ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- local plugin file.
			$registry = is_string( $raw ) ? (array) json_decode( $raw, true ) : array();
		}
		return $registry;
	}

	/**
	 * Registers handles (called on wp_enqueue_scripts and lazily on render).
	 */
	public static function register(): void {
		if ( wp_style_is( 'vastcr-stage', 'registered' ) ) {
			return;
		}
		wp_register_style( 'vastcr-stage', VASTCR_URL . '/assets/build/player.css', array(), ActionEnqueue::asset_version( 'player.css' ) );
		wp_register_script_module( 'vastcr-player', VASTCR_URL . '/assets/build/player.js', array(), ActionEnqueue::asset_version( 'player.js' ) );
	}

	/**
	 * Enqueues stage CSS, the player and font faces.
	 *
	 * @param string[] $families Font families used.
	 */
	public static function enqueue_frontend( array $families ): void {
		self::register();
		wp_enqueue_style( 'vastcr-stage' );
		wp_enqueue_script_module( 'vastcr-player' );
		$css = '';
		foreach ( self::font_registry() as $font ) {
			if ( ! in_array( $font['family'], $families, true ) || isset( self::$fonts_done[ $font['family'] ] ) ) {
				continue;
			}
			self::$fonts_done[ $font['family'] ] = true;
			foreach ( $font['faces'] as $face ) {
				$css .= "@font-face{font-family:'" . esc_attr( $font['family'] ) . "';src:url('" . esc_url( VASTCR_URL . '/assets/fonts/' . $face['file'] ) . "') format('woff2');font-weight:" . esc_attr( $face['weight'] ) . ';font-style:' . esc_attr( $face['style'] ) . ';font-display:swap}';
			}
		}
		if ( '' === $css ) {
			return;
		}
		// Classic themes print the stage CSS in <head> before the content renders, and WordPress drops
		// inline styles added to a printed handle: the fonts then need their own handle, printed later.
		$handle = 'vastcr-stage';
		if ( wp_style_is( 'vastcr-stage', 'done' ) ) {
			$handle = 'vastcr-fonts';
			if ( ! wp_style_is( $handle, 'registered' ) ) {
				wp_register_style( $handle, false, array(), VASTCR_VERSION );
			}
			wp_enqueue_style( $handle );
		}
		wp_add_inline_style( $handle, $css );
	}
}
