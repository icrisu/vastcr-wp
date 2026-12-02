<?php
/**
 * Project post type.
 *
 * @package Vastcr
 */

namespace Vastcr\Models;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * A creative project. The post holds title, status, author and capabilities; the
 * structured document is in the vastcr_documents table.
 */
class Project {

	public const POST_TYPE = 'vastcr_project';

	public const TYPES = array( 'page', 'slider', 'landing', 'lookbook', 'social', 'product_ad', 'video', 'campaign', 'interactive' );

	/**
	 * Post types that hold VASTCR documents (projects and pages).
	 *
	 * @return string[]
	 */
	public static function post_types(): array {
		return array( self::POST_TYPE, Page::POST_TYPE );
	}

	/**
	 * Whether a post id is a VASTCR project or page.
	 *
	 * @param int $id Post id.
	 */
	public static function is_document_post( int $id ): bool {
		return in_array( get_post_type( $id ), self::post_types(), true );
	}

	/**
	 * Registers the post type. Non-public: projects are embedded via the block/shortcode.
	 */
	public static function register_post_type(): void {
		register_post_type(
			self::POST_TYPE,
			array(
				'labels'          => array(
					'name'          => __( 'VASTCR Projects', 'vastcr' ),
					'singular_name' => __( 'VASTCR Project', 'vastcr' ),
				),
				'public'          => false,
				'show_ui'         => false,
				'show_in_rest'    => false,
				'supports'        => array( 'title', 'author' ),
				'capability_type' => 'post',
				'map_meta_cap'    => true,
				'rewrite'         => false,
				'query_var'       => false,
			)
		);
	}
}
