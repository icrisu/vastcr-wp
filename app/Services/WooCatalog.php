<?php
/**
 * WooCommerce catalog read access.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Read-only, normalised product data for Studio, the renderer and VASTCR Cloud.
 * Only published, visible products are exposed; prices are formatted by WooCommerce.
 */
class WooCatalog {

	/**
	 * Whether WooCommerce is active.
	 */
	public static function available(): bool {
		return function_exists( 'wc_get_products' );
	}

	/**
	 * Searches products.
	 *
	 * @param array<string,mixed> $args search, category (slug), ids[], limit, page, orderby.
	 * @return array<int,array<string,mixed>>
	 */
	public static function search( array $args = array() ): array {
		return self::query( $args, min( 50, max( 1, (int) ( $args['limit'] ?? 20 ) ) ) );
	}

	/**
	 * One page of a search plus whether another page follows (asks for one extra
	 * product instead of counting, which is slow on large catalogs).
	 *
	 * @param array<string,mixed> $args search, category (slug), limit, page, orderby.
	 * @return array{items: array<int,array<string,mixed>>, hasMore: bool}
	 */
	public static function search_page( array $args = array() ): array {
		$limit = min( 50, max( 1, (int) ( $args['limit'] ?? 20 ) ) );
		unset( $args['ids'] );
		$items = self::query( $args, $limit + 1 );
		return array(
			'items'   => array_slice( $items, 0, $limit ),
			'hasMore' => count( $items ) > $limit,
		);
	}

	/**
	 * Runs the product query.
	 *
	 * @param array<string,mixed> $args  Search arguments.
	 * @param int                 $limit Products to ask for.
	 * @return array<int,array<string,mixed>>
	 */
	private static function query( array $args, int $limit ): array {
		if ( ! self::available() ) {
			return array();
		}
		$page  = max( 1, (int) ( $args['page'] ?? 1 ) );
		$size  = min( 50, max( 1, (int) ( $args['limit'] ?? $limit ) ) );
		$query = array(
			'status'     => 'publish',
			'visibility' => 'visible',
			'limit'      => $limit,
			'offset'     => ( $page - 1 ) * $size,
			'orderby'    => in_array( $args['orderby'] ?? '', array( 'date', 'popularity', 'price', 'title' ), true ) ? $args['orderby'] : 'date',
			'order'      => 'DESC',
		);
		if ( ! empty( $args['search'] ) ) {
			$query['s'] = sanitize_text_field( (string) $args['search'] );
		}
		if ( ! empty( $args['category'] ) ) {
			$query['category'] = array( sanitize_title( (string) $args['category'] ) );
		}
		if ( ! empty( $args['ids'] ) && is_array( $args['ids'] ) ) {
			$query['include'] = array_map( 'absint', array_slice( $args['ids'], 0, 50 ) );
			$query['limit']   = count( $query['include'] );
			unset( $query['visibility'], $query['offset'] );
		}
		$products = wc_get_products( $query );
		return array_values( array_filter( array_map( array( self::class, 'normalize' ), $products ) ) );
	}

	/**
	 * Single product (published only).
	 *
	 * @param int $id Product ID.
	 * @return array<string,mixed>|null
	 */
	public static function get( int $id ): ?array {
		if ( ! self::available() ) {
			return null;
		}
		$product = wc_get_product( $id );
		if ( ! $product || 'publish' !== $product->get_status() ) {
			return null;
		}
		return self::normalize( $product, true );
	}

	/**
	 * Product categories with counts.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public static function categories(): array {
		if ( ! self::available() ) {
			return array();
		}
		$terms = get_terms(
			array(
				'taxonomy'   => 'product_cat',
				'hide_empty' => true,
				'number'     => 200,
			)
		);
		if ( is_wp_error( $terms ) ) {
			return array();
		}
		return array_map(
			static fn( $t ) => array(
				'id'     => (int) $t->term_id,
				'slug'   => $t->slug,
				'name'   => html_entity_decode( $t->name, ENT_QUOTES ),
				'count'  => (int) $t->count,
				'parent' => (int) $t->parent,
			),
			$terms
		);
	}

	/**
	 * Normalises a product.
	 *
	 * @param mixed $product WC_Product.
	 * @param bool  $full    Include description and gallery.
	 * @return array<string,mixed>|null
	 */
	public static function normalize( $product, bool $full = false ): ?array {
		if ( ! $product instanceof \WC_Product ) {
			return null;
		}
		$image_id = (int) $product->get_image_id();
		$image    = $image_id ? self::image( $image_id ) : null;
		$data     = array(
			'id'               => $product->get_id(),
			'sku'              => (string) $product->get_sku(),
			'title'            => html_entity_decode( wp_strip_all_tags( $product->get_name() ), ENT_QUOTES ),
			'url'              => (string) get_permalink( $product->get_id() ),
			'price'            => html_entity_decode( wp_strip_all_tags( wc_price( (float) $product->get_price() ) ), ENT_QUOTES ),
			'regularPrice'     => self::on_real_sale( $product ) ? html_entity_decode( wp_strip_all_tags( wc_price( (float) $product->get_regular_price() ) ), ENT_QUOTES ) : null,
			'onSale'           => self::on_real_sale( $product ),
			'inStock'          => $product->is_in_stock(),
			'image'            => $image,
			'categories'       => array_values( array_map( static fn( $t ) => html_entity_decode( $t->name, ENT_QUOTES ), self::term_list( $product->get_id() ) ) ),
			'shortDescription' => wp_trim_words( wp_strip_all_tags( $product->get_short_description() ), 40 ),
		);
		if ( $full ) {
			$data['description'] = wp_trim_words( wp_strip_all_tags( $product->get_description() ), 200 );
			$data['gallery']     = array_values( array_filter( array_map( array( self::class, 'image' ), array_slice( $product->get_gallery_image_ids(), 0, 12 ) ) ) );
		}
		return $data;
	}

	/**
	 * On sale with a meaningful regular price above the current price.
	 *
	 * @param \WC_Product $product Product.
	 */
	private static function on_real_sale( \WC_Product $product ): bool {
		$regular = (float) $product->get_regular_price();
		return $product->is_on_sale() && $regular > 0 && $regular > (float) $product->get_price();
	}

	/**
	 * Product category terms (empty array on error).
	 *
	 * @param int $product_id Product ID.
	 * @return \WP_Term[]
	 */
	private static function term_list( int $product_id ): array {
		$terms = get_the_terms( $product_id, 'product_cat' );
		return is_array( $terms ) ? $terms : array();
	}

	/**
	 * Attachment info.
	 *
	 * @param int $id Attachment ID.
	 * @return array<string,mixed>|null
	 */
	public static function image( int $id ): ?array {
		$src = wp_get_attachment_image_src( $id, 'full' );
		if ( ! $src ) {
			return null;
		}
		return array(
			'wpId'   => $id,
			'src'    => $src[0],
			'width'  => (int) $src[1],
			'height' => (int) $src[2],
			'alt'    => (string) get_post_meta( $id, '_wp_attachment_image_alt', true ),
		);
	}
}
