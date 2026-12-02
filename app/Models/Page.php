<?php
/**
 * Page post type.
 *
 * @package Vastcr
 */

namespace Vastcr\Models;

use Vastcr\Utils\OptionUtils;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * A VASTCR page: a public URL (default /lp/<slug>) whose content is a VASTCR document
 * (flow and canvas sections) stored in the vastcr_documents table like any project.
 * The post holds the slug, status, author, SEO meta and experiments.
 */
class Page {

	public const POST_TYPE = 'vastcr_page';

	/**
	 * URL base (sanitised setting, default "lp").
	 */
	public static function base(): string {
		$base = sanitize_title( (string) OptionUtils::get( 'page_base' ) );
		return '' !== $base ? $base : 'lp';
	}

	/**
	 * Registers the post type.
	 */
	public static function register_post_type(): void {
		register_post_type(
			self::POST_TYPE,
			array(
				'labels'              => array(
					'name'          => __( 'VASTCR Pages', 'vastcr' ),
					'singular_name' => __( 'VASTCR Page', 'vastcr' ),
				),
				'public'              => true,
				'publicly_queryable'  => true,
				'exclude_from_search' => false,
				'show_ui'             => false,
				'show_in_nav_menus'   => true,
				'show_in_rest'        => false,
				'has_archive'         => false,
				'hierarchical'        => false,
				'supports'            => array( 'title', 'author', 'excerpt', 'thumbnail' ),
				'capability_type'     => 'post',
				'map_meta_cap'        => true,
				'rewrite'             => array(
					'slug'       => self::base(),
					'with_front' => false,
				),
				'query_var'           => true,
			)
		);
	}
}
