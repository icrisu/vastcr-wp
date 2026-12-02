<?php
/**
 * Privacy policy guide text.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Suggested privacy policy content (Settings → Privacy).
 */
class ActionPrivacy implements IHook {

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( 'admin_init', array( self::class, 'add_policy_content' ) );
	}

	/**
	 * Adds the suggested text.
	 */
	public static function add_policy_content(): void {
		if ( ! function_exists( 'wp_add_privacy_policy_content' ) ) {
			return;
		}
		$content = '<p>' . esc_html__( 'VASTCR projects, their media and any product data are stored in this WordPress site. The frontend player does not set cookies or collect visitor data.', 'vastcr' ) . '</p>'
			. '<p>' . esc_html__( 'If an administrator connects this site to VASTCR Cloud, AI assistants authorised by that administrator can read and edit VASTCR projects, product information and brand settings through VASTCR Cloud. VASTCR Cloud processes this data in transit and does not store project content.', 'vastcr' ) . '</p>';
		wp_add_privacy_policy_content( 'VASTCR', wp_kses_post( $content ) );
	}
}
