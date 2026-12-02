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

	public const TYPES = array( 'slider', 'landing', 'lookbook', 'social', 'product_ad', 'video', 'campaign', 'interactive' );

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
