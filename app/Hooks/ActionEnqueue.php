<?php
/**
 * Admin asset loading.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Loads the Studio bundle only on the VASTCR screen. All executable code is bundled
 * locally in assets/build. Nothing executable is loaded from VASTCR Cloud.
 */
class ActionEnqueue implements IHook {

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( 'admin_enqueue_scripts', array( self::class, 'admin_assets' ) );
	}

	/**
	 * Enqueues Studio assets.
	 *
	 * @param string $hook_suffix Current admin page.
	 */
	public static function admin_assets( string $hook_suffix ): void {
		if ( 'toplevel_page_' . ActionAdminMenu::SLUG !== $hook_suffix ) {
			return;
		}
		$ver = self::asset_version( 'studio.js' );
		wp_enqueue_media();
		wp_enqueue_style( 'vastcr-studio', VASTCR_URL . '/assets/build/studio.css', array(), $ver );
		// Studio runs on WordPress's own React (never bundled).
		wp_enqueue_script( 'vastcr-studio', VASTCR_URL . '/assets/build/studio.js', array( 'react', 'react-dom', 'react-jsx-runtime', 'wp-element', 'wp-i18n' ), $ver, true );
		wp_set_script_translations( 'vastcr-studio', 'vastcr', VASTCR_PATH . 'languages' );
	}

	/**
	 * Cache-busting version from the built file's mtime.
	 *
	 * @param string $file Build file name.
	 */
	public static function asset_version( string $file ): string {
		$path = VASTCR_PATH . 'assets/build/' . $file;
		return file_exists( $path ) ? VASTCR_VERSION . '.' . filemtime( $path ) : VASTCR_VERSION;
	}
}
