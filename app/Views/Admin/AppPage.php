<?php
/**
 * Studio app container.
 *
 * @package Vastcr
 */

namespace Vastcr\Views\Admin;

use Vastcr\Services\CloudConnection;
use Vastcr\Services\WooCatalog;
use Vastcr\Utils\OptionUtils;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders the mount point and the bootstrap data for the Studio app.
 */
class AppPage {

	/**
	 * Bootstrap data passed to the app (no secrets).
	 *
	 * @return array<string,mixed>
	 */
	public static function bootstrap(): array {
		$user = wp_get_current_user();
		return array(
			'restUrl'     => esc_url_raw( rest_url( 'vastcr/v1/' ) ),
			'nonce'       => wp_create_nonce( 'wp_rest' ),
			'adminUrl'    => esc_url_raw( admin_url() ),
			'siteUrl'     => esc_url_raw( home_url( '/' ) ),
			'siteName'    => get_bloginfo( 'name' ),
			'version'     => VASTCR_VERSION,
			'woocommerce' => WooCatalog::available(),
			'user'        => array(
				'id'         => $user->ID,
				'name'       => $user->display_name,
				'canPublish' => current_user_can( 'publish_posts' ),
				'canManage'  => current_user_can( 'manage_options' ),
				'canUpload'  => current_user_can( 'upload_files' ),
			),
			'cloud'       => class_exists( CloudConnection::class ) ? CloudConnection::public_status() : array( 'connected' => false ),
			'cloudUrl'    => OptionUtils::cloud_url(),
			'assetsUrl'   => esc_url_raw( VASTCR_URL . '/assets/' ),
			'locale'      => self::browser_locale( get_user_locale() ),
		);
	}

	/**
	 * A WordPress locale as browsers write it, without variants they reject ("pt_PT_ao90" is "pt-PT").
	 *
	 * @param string $locale WordPress locale.
	 */
	private static function browser_locale( string $locale ): string {
		return preg_match( '/^([a-z]{2,3})(?:_([A-Z]{2}))?/', $locale, $m ) ? $m[1] . ( isset( $m[2] ) ? '-' . $m[2] : '' ) : 'en';
	}

	/**
	 * Outputs the app root.
	 */
	public static function render(): void {
		if ( ! current_user_can( 'edit_posts' ) ) {
			wp_die( esc_html__( 'You do not have permission to use VASTCR Studio.', 'vastcr' ) );
		}
		$built = file_exists( VASTCR_PATH . 'assets/build/studio.js' );
		echo '<div id="vastcr-app" class="vastcr-app" data-loading="1">';
		if ( ! $built ) {
			echo '<p style="padding:24px">' . esc_html__( 'VASTCR Studio assets are missing. Please reinstall the plugin.', 'vastcr' ) . '</p>';
		}
		echo '</div>';
		// Bootstrap data as inert JSON, read by the Studio script.
		echo '<script type="application/json" id="vastcr-bootstrap">' . wp_json_encode( self::bootstrap(), JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT ) . '</script>';
	}
}
