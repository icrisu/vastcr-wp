<?php
/**
 * Imports a project from another site (cross-site transfer / template packages).
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use WP_Error;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Attachment ids and media URLs are not portable between sites. An imported document
 * gets its media re-homed into this site's Media Library (reused when already present,
 * downloaded otherwise — only from the declared source host, via WordPress's SSRF-safe
 * HTTP API), product references remapped by SKU, and is saved as a draft.
 */
class TransferService {

	public const MAX_ASSETS = 60;

	/**
	 * Imports a document.
	 *
	 * @param mixed               $doc         Document from the source site.
	 * @param string              $source_url  Source site home URL (media allow-list).
	 * @param array<string,mixed> $options     product_mapping (sku|none), title.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function import( $doc, string $source_url, array $options = array() ) {
		if ( ! current_user_can( 'edit_posts' ) || ! current_user_can( 'upload_files' ) ) {
			return new WP_Error(
				'vastcr_forbidden',
				__( 'Importing needs permission to create content and upload media.', 'vastcr' ),
				array(
					'status'     => 403,
					'capability' => 'upload_files',
				)
			);
		}
		if ( ! is_array( $doc ) || ( empty( $doc['assets'] ) && empty( $doc['scenes'] ) ) ) {
			return new WP_Error( 'vastcr_invalid_document', __( 'Nothing to import.', 'vastcr' ), array( 'status' => 422 ) );
		}
		$source_host = wp_parse_url( $source_url, PHP_URL_HOST );
		$report      = array(
			'assetsReused'      => 0,
			'assetsDownloaded'  => 0,
			'assetsMissing'     => array(),
			'productsMatched'   => 0,
			'productsUnmatched' => array(),
		);

		// 1. Media.
		$id_map = array();
		$assets = array_slice( (array) $doc['assets'], 0, self::MAX_ASSETS, true );
		foreach ( $assets as $old_id => $asset ) {
			$new = self::rehome_asset( (array) $asset, (string) $source_host, $report );
			if ( $new ) {
				$id_map[ $old_id ]           = $new['id'];
				$doc['assets'][ $new['id'] ] = $new;
				if ( $new['id'] !== $old_id ) {
					unset( $doc['assets'][ $old_id ] );
				}
			}
		}
		if ( $id_map ) {
			$doc = self::rewrite_asset_ids( $doc, $id_map );
		}

		// 2. Products.
		$mapping = (string) ( $options['product_mapping'] ?? 'sku' );
		$doc     = self::remap_products( $doc, $mapping, $report );

		// 3. Identity + save as draft (validated by ProjectService).
		$doc['id'] = 'p_' . strtolower( wp_generate_password( 10, false, false ) );
		if ( ! empty( $options['title'] ) ) {
			$doc['meta']['title'] = sanitize_text_field( (string) $options['title'] );
		}
		$created = ProjectService::create( $doc, 'cloud' );
		if ( is_wp_error( $created ) ) {
			return $created;
		}
		return array(
			'project' => array(
				'id'      => $created['id'],
				'title'   => $created['title'],
				'editUrl' => $created['editUrl'],
			),
			'report'  => $report,
		);
	}

	/**
	 * Finds or downloads one asset.
	 *
	 * @param array<string,mixed> $asset       Asset.
	 * @param string              $source_host Allowed download host.
	 * @param array<string,mixed> $report      Report (by reference).
	 * @return array<string,mixed>|null New asset.
	 */
	private static function rehome_asset( array $asset, string $source_host, array &$report ): ?array {
		$src = (string) ( $asset['src'] ?? '' );
		if ( '' === $src ) {
			return null;
		}
		// Already in this site's library?
		$local_id = attachment_url_to_postid( $src );
		if ( ! $local_id ) {
			$found    = get_posts(
				array(
					'post_type'      => 'attachment',
					'post_status'    => 'inherit',
					'fields'         => 'ids',
					'posts_per_page' => 1,
					'meta_key'       => '_vastcr_source_url', // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- single indexed lookup during an explicit import.
					'meta_value'     => $src, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value -- see above.
				)
			);
			$local_id = $found ? (int) $found[0] : 0;
		}
		if ( $local_id ) {
			++$report['assetsReused'];
			return self::asset_from_attachment( $local_id, $asset );
		}
		$host = wp_parse_url( $src, PHP_URL_HOST );
		if ( ! $host || strtolower( $host ) !== strtolower( $source_host ) ) {
			$report['assetsMissing'][] = $asset['id'];
			return null;
		}
		require_once ABSPATH . 'wp-admin/includes/file.php';
		require_once ABSPATH . 'wp-admin/includes/media.php';
		require_once ABSPATH . 'wp-admin/includes/image.php';
		$tmp = download_url( $src, 30 ); // Uses wp_safe_remote_get: private/reserved IPs are refused.
		if ( is_wp_error( $tmp ) ) {
			$report['assetsMissing'][] = $asset['id'];
			return null;
		}
		$hash = hash_file( 'sha256', $tmp );
		$dup  = get_posts(
			array(
				'post_type'      => 'attachment',
				'post_status'    => 'inherit',
				'fields'         => 'ids',
				'posts_per_page' => 1,
				'meta_key'       => '_vastcr_sha256', // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- dedupe lookup during import.
				'meta_value'     => $hash, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value -- see above.
			)
		);
		if ( $dup ) {
			wp_delete_file( $tmp );
			++$report['assetsReused'];
			return self::asset_from_attachment( (int) $dup[0], $asset );
		}
		$id = media_handle_sideload(
			array(
				'name'     => sanitize_file_name( wp_basename( (string) wp_parse_url( $src, PHP_URL_PATH ) ) ),
				'tmp_name' => $tmp,
			),
			0
		);
		if ( is_wp_error( $id ) ) {
			wp_delete_file( $tmp );
			$report['assetsMissing'][] = $asset['id'];
			return null;
		}
		update_post_meta( $id, '_vastcr_source_url', esc_url_raw( $src ) );
		update_post_meta( $id, '_vastcr_sha256', $hash );
		if ( ! empty( $asset['alt'] ) ) {
			update_post_meta( $id, '_wp_attachment_image_alt', sanitize_text_field( (string) $asset['alt'] ) );
		}
		++$report['assetsDownloaded'];
		return self::asset_from_attachment( (int) $id, $asset );
	}

	/**
	 * Asset entry for a local attachment.
	 *
	 * @param int                 $id    Attachment ID.
	 * @param array<string,mixed> $asset Original asset.
	 * @return array<string,mixed>
	 */
	private static function asset_from_attachment( int $id, array $asset ): array {
		$meta = wp_get_attachment_metadata( $id );
		return array_filter(
			array(
				'id'     => 'wp' . $id,
				'kind'   => $asset['kind'] ?? 'image',
				'src'    => (string) wp_get_attachment_url( $id ),
				'wpId'   => $id,
				'mime'   => get_post_mime_type( $id ),
				'width'  => isset( $meta['width'] ) ? (int) $meta['width'] : null,
				'height' => isset( $meta['height'] ) ? (int) $meta['height'] : null,
				'alt'    => $asset['alt'] ?? null,
			),
			static fn( $v ) => null !== $v && '' !== $v
		);
	}

	/**
	 * Rewrites asset id references everywhere in the document.
	 *
	 * @param array<string,mixed>  $doc Document.
	 * @param array<string,string> $map Old id → new id.
	 * @return array<string,mixed>
	 */
	private static function rewrite_asset_ids( array $doc, array $map ): array {
		$walk = function ( $node ) use ( &$walk, $map ) {
			if ( ! is_array( $node ) ) {
				return $node;
			}
			foreach ( $node as $k => $v ) {
				if ( in_array( $k, array( 'assetId', 'posterAssetId', 'imageAssetId', 'logoAssetId' ), true ) && is_string( $v ) && isset( $map[ $v ] ) ) {
					$node[ $k ] = $map[ $v ];
				} elseif ( 'assetIds' === $k && is_array( $v ) ) {
					$node[ $k ] = array_map( static fn( $id ) => $map[ $id ] ?? $id, $v );
				} elseif ( 'assets' !== $k ) {
					$node[ $k ] = $walk( $v );
				}
			}
			return $node;
		};
		return $walk( $doc );
	}

	/**
	 * Remaps WooCommerce product references by SKU.
	 *
	 * @param array<string,mixed> $doc     Document.
	 * @param string              $mapping sku|none.
	 * @param array<string,mixed> $report  Report.
	 * @return array<string,mixed>
	 */
	private static function remap_products( array $doc, string $mapping, array &$report ): array {
		$walk = function ( array $layers ) use ( &$walk, $mapping, &$report ) {
			foreach ( $layers as $i => $l ) {
				if ( isset( $l['product']['productId'] ) ) {
					$new = null;
					if ( 'sku' === $mapping && ! empty( $l['product']['sku'] ) && function_exists( 'wc_get_product_id_by_sku' ) ) {
						$new = wc_get_product_id_by_sku( (string) $l['product']['sku'] );
					}
					if ( $new ) {
						$layers[ $i ]['product']['productId'] = (int) $new;
						++$report['productsMatched'];
					} else {
						// Keep the snapshot so the layer still renders; the user re-links it in Studio.
						$report['productsUnmatched'][] = array(
							'layerId' => $l['id'],
							'title'   => $l['product']['snapshot']['title'] ?? null,
							'sku'     => $l['product']['sku'] ?? null,
						);
					}
				}
				if ( 'group' === ( $l['type'] ?? '' ) ) {
					$layers[ $i ]['children'] = $walk( $l['children'] ?? array() );
				}
			}
			return $layers;
		};
		foreach ( $doc['scenes'] as $si => $scene ) {
			$doc['scenes'][ $si ]['layers'] = $walk( (array) ( $scene['layers'] ?? array() ) );
		}
		return $doc;
	}
}
