<?php
/**
 * Read access to posts, pages and custom post types as design content.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Models\Project;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Published entries of public post types, normalised for Studio: title, link, excerpt
 * and every image we can find (featured image, ACF image and gallery fields, image IDs
 * stored in other meta fields, images in the content).
 */
class ContentCatalog {

	/** Most images collected per entry. */
	private const MAX_IMAGES = 12;

	/** Meta keys that look like image fields. */
	private const IMAGE_KEY = '/image|img|photo|picture|gallery|thumb|cover|banner|logo|poster|media|slide/i';

	/** Field names that hold a description (used when the entry has no excerpt or content). */
	private const TEXT_KEY = '/description|excerpt|summary|intro/i';

	/** How deep nested meta arrays are searched. */
	private const MAX_DEPTH = 3;

	/** Post types never offered as content (WooCommerce products have their own source). */
	private const EXCLUDED = array( 'attachment', 'product', 'product_variation', 'elementor_library' );

	/**
	 * Post types that can be used as content, with their published entry counts.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public static function types(): array {
		$out = array();
		foreach ( self::type_names() as $name ) {
			$type = get_post_type_object( $name );
			if ( ! $type || ! self::allowed( $name ) ) {
				continue;
			}
			$counts = wp_count_posts( $type->name );
			$count  = (int) ( $counts->publish ?? 0 );
			if ( $count < 1 ) {
				continue;
			}
			$out[] = array(
				'name'  => $type->name,
				'label' => html_entity_decode( (string) $type->labels->name, ENT_QUOTES ),
				'count' => $count,
			);
		}
		return $out;
	}

	/**
	 * Post types offered as content: public ones, plus admin-only ones that have a featured
	 * image (menu items, team members… kept off the front end by their plugin). Orders,
	 * coupons, field groups and the like have no featured image, so they stay out.
	 *
	 * @return string[]
	 */
	private static function type_names(): array {
		$names = array();
		foreach ( get_post_types( array( 'show_ui' => true ), 'objects' ) as $type ) {
			if ( in_array( $type->name, self::EXCLUDED, true ) || in_array( $type->name, Project::post_types(), true ) || str_starts_with( $type->name, 'wp_' ) ) {
				continue;
			}
			if ( $type->public || post_type_supports( $type->name, 'thumbnail' ) ) {
				$names[] = $type->name;
			}
		}
		/**
		 * Filters the post types the New project wizard offers as content.
		 *
		 * @param string[] $names Post type names.
		 */
		return array_values( array_filter( (array) apply_filters( 'vastcr_content_post_types', $names ), 'is_string' ) );
	}

	/**
	 * Whether a post type can be used as content by the current user.
	 *
	 * @param string $type Post type name.
	 */
	public static function allowed( string $type ): bool {
		$object = get_post_type_object( $type );
		if ( ! $object || ! in_array( $type, self::type_names(), true ) ) {
			return false;
		}
		return current_user_can( $object->cap->edit_posts );
	}

	/**
	 * One page of published entries plus whether another page follows.
	 *
	 * @param array<string,mixed> $args type, search, limit, page.
	 * @return array{items: array<int,array<string,mixed>>, hasMore: bool}
	 */
	public static function search( array $args ): array {
		$limit = min( 50, max( 1, (int) ( $args['limit'] ?? 12 ) ) );
		$page  = max( 1, (int) ( $args['page'] ?? 1 ) );
		$query = new \WP_Query(
			array(
				'post_type'              => (string) $args['type'],
				'post_status'            => 'publish',
				'has_password'           => false,
				's'                      => empty( $args['search'] ) ? '' : sanitize_text_field( (string) $args['search'] ),
				'posts_per_page'         => $limit + 1,
				'offset'                 => ( $page - 1 ) * $limit,
				'orderby'                => empty( $args['search'] ) ? 'date' : 'relevance',
				'order'                  => 'DESC',
				'no_found_rows'          => true,
				'ignore_sticky_posts'    => true,
				'update_post_meta_cache' => true,
				'update_post_term_cache' => false,
			)
		);
		$posts = $query->posts;
		$items = array();
		foreach ( array_slice( $posts, 0, $limit ) as $post ) {
			if ( $post instanceof \WP_Post ) {
				$items[] = self::normalize( $post );
			}
		}
		return array(
			'items'   => $items,
			'hasMore' => count( $posts ) > $limit,
		);
	}

	/**
	 * Normalises an entry.
	 *
	 * @param \WP_Post $post Post.
	 * @return array<string,mixed>
	 */
	public static function normalize( \WP_Post $post ): array {
		$ids = self::image_ids( $post );
		/**
		 * Filters the image attachment IDs found for an entry used as VASTCR content.
		 *
		 * @param int[]    $ids  Attachment IDs, the first one is the main image.
		 * @param \WP_Post $post The entry.
		 */
		$ids    = array_slice( array_values( array_unique( array_filter( array_map( 'absint', (array) apply_filters( 'vastcr_content_item_images', $ids, $post ) ) ) ) ), 0, self::MAX_IMAGES );
		$images = array_values( array_filter( array_map( array( WooCatalog::class, 'image' ), $ids ) ) );
		$text   = has_excerpt( $post ) ? $post->post_excerpt : strip_shortcodes( $post->post_content );
		if ( '' === trim( wp_strip_all_tags( $text ) ) ) {
			$text = self::meta_text( $post );
		}
		// Admin-only types (menu items…) have no page of their own: designs show no link.
		$viewable = is_post_type_viewable( $post->post_type );
		$item     = array(
			'id'      => $post->ID,
			'type'    => $post->post_type,
			'title'   => html_entity_decode( wp_strip_all_tags( get_the_title( $post ) ), ENT_QUOTES ),
			'url'     => $viewable ? (string) get_permalink( $post ) : '',
			'excerpt' => html_entity_decode( wp_trim_words( wp_strip_all_tags( $text ), 30 ), ENT_QUOTES ),
			'image'   => $images[0] ?? null,
			'gallery' => array_slice( $images, 1 ),
		);
		/**
		 * Filters an entry used as VASTCR content (title, url, excerpt, image, gallery).
		 *
		 * @param array<string,mixed> $item The normalised entry.
		 * @param \WP_Post            $post The entry.
		 */
		return (array) apply_filters( 'vastcr_content_item', $item, $post );
	}

	/**
	 * A description from the entry's own fields, for types that keep it in meta.
	 *
	 * @param \WP_Post $post Post.
	 */
	private static function meta_text( \WP_Post $post ): string {
		foreach ( self::public_meta( $post ) as $key => $value ) {
			$found = self::find_text( $value, (bool) preg_match( self::TEXT_KEY, $key ), 0 );
			if ( '' !== $found ) {
				return $found;
			}
		}
		return '';
	}

	/**
	 * First non-empty string under a description-like key.
	 *
	 * @param mixed $value Field value.
	 * @param bool  $named Whether the value sits under a description-like key.
	 * @param int   $depth Nesting level.
	 */
	private static function find_text( $value, bool $named, int $depth ): string {
		if ( is_string( $value ) ) {
			return $named && '' !== trim( wp_strip_all_tags( $value ) ) && ! ctype_digit( $value ) ? $value : '';
		}
		if ( ! is_array( $value ) || $depth >= self::MAX_DEPTH ) {
			return '';
		}
		foreach ( $value as $k => $v ) {
			$found = self::find_text( $v, is_string( $k ) && (bool) preg_match( self::TEXT_KEY, $k ), $depth + 1 );
			if ( '' !== $found ) {
				return $found;
			}
		}
		return '';
	}

	/**
	 * The entry's own meta fields (not the hidden ones starting with "_"), unserialised.
	 *
	 * @param \WP_Post $post Post.
	 * @return array<string,mixed>
	 */
	private static function public_meta( \WP_Post $post ): array {
		$out = array();
		foreach ( (array) get_post_meta( $post->ID ) as $key => $values ) {
			$key = (string) $key;
			if ( '' === $key || '_' === $key[0] ) {
				continue;
			}
			$values      = array_map( 'maybe_unserialize', (array) $values );
			$out[ $key ] = count( $values ) > 1 ? $values : ( $values[0] ?? '' );
		}
		return $out;
	}

	/**
	 * Image attachment IDs for an entry, main image first.
	 *
	 * @param \WP_Post $post Post.
	 * @return int[]
	 */
	private static function image_ids( \WP_Post $post ): array {
		$ids   = array();
		$thumb = (int) get_post_thumbnail_id( $post );
		if ( $thumb ) {
			$ids[] = $thumb;
		}

		// ACF image and gallery fields.
		$acf_keys = array();
		if ( function_exists( 'get_field_objects' ) ) {
			$fields = get_field_objects( $post->ID, false );
			if ( is_array( $fields ) ) {
				foreach ( $fields as $field ) {
					if ( ! is_array( $field ) || ! in_array( $field['type'] ?? '', array( 'image', 'gallery' ), true ) ) {
						continue;
					}
					$acf_keys[] = (string) ( $field['name'] ?? '' );
					$ids        = array_merge( $ids, self::ids_from_value( $field['value'] ?? null ) );
				}
			}
		}

		// Other meta fields that hold image IDs (Meta Box, Pods, JetEngine, CMB2, or one
		// array of settings like ['square_photo' => 12, 'price' => 22]). Only values under
		// keys named like an image field are read, so a price or a view count is never
		// taken for an image.
		foreach ( self::public_meta( $post ) as $key => $value ) {
			if ( in_array( $key, $acf_keys, true ) ) {
				continue;
			}
			$ids = array_merge( $ids, self::find_ids( $value, (bool) preg_match( self::IMAGE_KEY, $key ), 0 ) );
			if ( count( $ids ) >= self::MAX_IMAGES * 2 ) {
				break;
			}
		}

		// Images placed in the content.
		if ( preg_match_all( '/wp-image-(\d+)/', (string) $post->post_content, $m ) ) {
			$ids = array_merge( $ids, array_map( 'intval', $m[1] ) );
		}

		$ids = array_values( array_unique( array_filter( $ids ) ) );
		return array_values( array_filter( $ids, array( self::class, 'is_image' ) ) );
	}

	/**
	 * Image IDs in a meta value. Under an image-named key the value is read as IDs; any
	 * other array is searched (a few levels deep) for image-named keys inside it.
	 *
	 * @param mixed $value Field value.
	 * @param bool  $named Whether the value sits under an image-named key.
	 * @param int   $depth Nesting level.
	 * @return int[]
	 */
	private static function find_ids( $value, bool $named, int $depth ): array {
		$keyed = is_array( $value ) && ! array_is_list( $value ) && ! isset( $value['ID'] ) && ! isset( $value['id'] );
		if ( $named && ! $keyed ) {
			return self::ids_from_value( $value );
		}
		if ( ! is_array( $value ) || $depth >= self::MAX_DEPTH ) {
			return array();
		}
		$ids = array();
		foreach ( $value as $k => $v ) {
			$ids = array_merge( $ids, self::find_ids( $v, is_string( $k ) && (bool) preg_match( self::IMAGE_KEY, $k ), $depth + 1 ) );
		}
		return $ids;
	}

	/**
	 * Attachment IDs inside a field value: an ID, a list of IDs ("12,13"), an array of
	 * IDs, an ACF image array or an image URL from this site.
	 *
	 * @param mixed $value Field value.
	 * @return int[]
	 */
	private static function ids_from_value( $value ): array {
		if ( is_int( $value ) || ( is_string( $value ) && ctype_digit( $value ) ) ) {
			return array( (int) $value );
		}
		if ( is_string( $value ) ) {
			if ( preg_match( '/^\d+(\s*,\s*\d+)+$/', $value ) ) {
				return array_map( 'intval', explode( ',', $value ) );
			}
			if ( preg_match( '#^https?://\S+\.(jpe?g|png|gif|webp|avif)$#i', $value ) ) {
				$id = attachment_url_to_postid( $value );
				return $id ? array( $id ) : array();
			}
			return array();
		}
		if ( is_array( $value ) ) {
			if ( isset( $value['ID'] ) || isset( $value['id'] ) ) {
				return array( (int) ( $value['ID'] ?? $value['id'] ) );
			}
			$out = array();
			foreach ( array_slice( $value, 0, self::MAX_IMAGES ) as $item ) {
				if ( is_int( $item ) || ( is_string( $item ) && ctype_digit( $item ) ) ) {
					$out[] = (int) $item;
				} elseif ( is_array( $item ) && ( isset( $item['ID'] ) || isset( $item['id'] ) ) ) {
					$out[] = (int) ( $item['ID'] ?? $item['id'] );
				}
			}
			return $out;
		}
		return array();
	}

	/**
	 * Whether an ID is an image attachment.
	 *
	 * @param int $id Post ID.
	 */
	private static function is_image( int $id ): bool {
		return $id > 0 && 'attachment' === get_post_type( $id ) && wp_attachment_is_image( $id );
	}
}
