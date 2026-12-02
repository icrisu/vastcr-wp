<?php
/**
 * Admin menu.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Views\Admin\AppPage;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * One top-level "VASTCR" page hosting the full-screen Studio app (projects, editor,
 * templates and connection settings are routes inside it).
 */
class ActionAdminMenu implements IHook {

	public const SLUG = 'vastcr';

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( 'admin_menu', array( self::class, 'add_menu' ) );
		add_filter( 'admin_body_class', array( self::class, 'body_class' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( VASTCR_FILE ), array( self::class, 'action_links' ) );
	}

	/**
	 * Adds the menu entry.
	 */
	public static function add_menu(): void {
		$icon = 'data:image/svg+xml;base64,' . base64_encode( '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><path fill="black" d="M2 3h3.2l4.8 10.6L14.8 3H18l-6.6 14H8.6z"/></svg>' ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode -- inline SVG menu icon.
		add_menu_page(
			__( 'VASTCR Studio', 'vastcr' ),
			__( 'VASTCR', 'vastcr' ),
			'edit_posts',
			self::SLUG,
			array( AppPage::class, 'render' ),
			$icon,
			26
		);
	}

	/**
	 * Marks the Studio screen so the app can take the full viewport.
	 *
	 * @param string $classes Body classes.
	 */
	public static function body_class( string $classes ): string {
		if ( self::is_app_screen() ) {
			$classes .= ' vastcr-app-screen';
		}
		return $classes;
	}

	/**
	 * Whether the current admin screen is the VASTCR app.
	 */
	public static function is_app_screen(): bool {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		return $screen && 'toplevel_page_' . self::SLUG === $screen->id;
	}

	/**
	 * "Open Studio" link on the Plugins screen.
	 *
	 * @param string[] $links Links.
	 * @return string[]
	 */
	public static function action_links( array $links ): array {
		array_unshift( $links, '<a href="' . esc_url( admin_url( 'admin.php?page=' . self::SLUG ) ) . '">' . esc_html__( 'Open Studio', 'vastcr' ) . '</a>' );
		return $links;
	}
}
