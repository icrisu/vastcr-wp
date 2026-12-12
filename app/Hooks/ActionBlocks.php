<?php
/**
 * Gutenberg block registration.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Dynamic block rendered by the same renderer as the shortcode.
 */
class ActionBlocks implements IHook {

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( 'init', array( self::class, 'register_block' ) );
	}

	/**
	 * Registers vastcr/project.
	 */
	public static function register_block(): void {
		wp_register_script(
			'vastcr-quick-edit',
			VASTCR_URL . '/blocks/project/quick-edit.js',
			array( 'wp-element', 'wp-block-editor', 'wp-components', 'wp-i18n', 'wp-api-fetch' ),
			VASTCR_VERSION,
			true
		);
		wp_register_style( 'vastcr-quick-edit', VASTCR_URL . '/blocks/project/editor.css', array(), VASTCR_VERSION );
		wp_register_script(
			'vastcr-project-editor-script',
			VASTCR_URL . '/blocks/project/index.js',
			array( 'wp-blocks', 'wp-element', 'wp-block-editor', 'wp-components', 'wp-i18n', 'wp-api-fetch', 'wp-server-side-render', 'vastcr-quick-edit' ),
			VASTCR_VERSION,
			true
		);
		wp_set_script_translations( 'vastcr-quick-edit', 'vastcr', VASTCR_PATH . 'languages' );
		wp_set_script_translations( 'vastcr-project-editor-script', 'vastcr', VASTCR_PATH . 'languages' );
		register_block_type(
			VASTCR_PATH . 'blocks/project',
			array(
				'editor_script'   => 'vastcr-project-editor-script',
				'editor_style'    => 'vastcr-quick-edit',
				'render_callback' => static fn( $attrs ) => ActionShortcode::render( array( 'id' => (int) ( $attrs['id'] ?? 0 ) ) ),
			)
		);
	}
}
