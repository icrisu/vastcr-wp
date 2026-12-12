<?php
/**
 * Document validation + sanitisation.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use WP_Error;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Every document saved by Studio, VASTCR Cloud or a template import passes here.
 * The plugin never relies on the client or the Cloud to have validated it.
 */
class DocumentValidator {

	public const MAX_BYTES = 4194304; // 4 MB of JSON per document.

	/**
	 * Cached decoded schema.
	 *
	 * @var array<string,mixed>|null
	 */
	private static ?array $schema = null;

	/**
	 * Loads the generated JSON schema.
	 *
	 * @return array<string,mixed>
	 */
	private static function schema(): array {
		if ( null === self::$schema ) {
			$raw          = file_get_contents( VASTCR_PATH . 'app/Schema/document.schema.json' ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- local plugin file.
			$decoded      = is_string( $raw ) ? json_decode( $raw, true ) : null;
			self::$schema = is_array( $decoded ) ? $decoded : array();
		}
		return self::$schema;
	}

	/**
	 * Validates and sanitises a decoded document.
	 *
	 * @param mixed $doc Decoded document.
	 * @return array<string,mixed>|WP_Error Sanitised document or error.
	 */
	public static function validate( $doc ) {
		if ( ! is_array( $doc ) ) {
			return new WP_Error( 'vastcr_invalid_document', __( 'The project document is not a JSON object.', 'vastcr' ), array( 'status' => 422 ) );
		}
		$size = strlen( (string) wp_json_encode( $doc ) );
		if ( $size > self::MAX_BYTES ) {
			return new WP_Error( 'vastcr_document_too_large', __( 'The project document is too large.', 'vastcr' ), array( 'status' => 413 ) );
		}
		$errors = ( new SchemaValidator( self::schema() ) )->validate( $doc );
		if ( $errors ) {
			return new WP_Error(
				'vastcr_invalid_document',
				__( 'The project document is invalid.', 'vastcr' ),
				array(
					'status' => 422,
					'issues' => $errors,
				)
			);
		}
		$semantic = self::semantic_errors( $doc );
		if ( $semantic ) {
			return new WP_Error(
				'vastcr_invalid_document',
				__( 'The project document is inconsistent.', 'vastcr' ),
				array(
					'status' => 422,
					'issues' => $semantic,
				)
			);
		}
		return self::sanitize( $doc );
	}

	/**
	 * A document ready to be sent as JSON: its empty objects are {} again. As [], JavaScript drops
	 * whatever is added to them on the next save (the first media file of a project was lost).
	 *
	 * @param array<string,mixed> $doc Stored document.
	 * @return mixed
	 */
	public static function for_json( array $doc ) {
		return ( new SchemaValidator( self::schema() ) )->restore_objects( $doc );
	}

	/**
	 * A response payload with its document, if it has one, ready to be sent as JSON.
	 *
	 * @param mixed $data Payload.
	 * @return mixed
	 */
	public static function payload_for_json( $data ) {
		if ( is_array( $data ) && is_array( $data['doc'] ?? null ) ) {
			$data['doc'] = self::for_json( $data['doc'] );
		}
		return $data;
	}

	/**
	 * Duplicate ids and missing assets.
	 *
	 * @param array<string,mixed> $doc Document.
	 * @return string[]
	 */
	private static function semantic_errors( array $doc ): array {
		$errors = array();
		$seen   = array();
		$assets = is_array( $doc['assets'] ?? null ) ? $doc['assets'] : array();
		$walk   = function ( array $layers ) use ( &$walk, &$seen, &$errors, $assets ) {
			foreach ( $layers as $layer ) {
				$id = (string) ( $layer['id'] ?? '' );
				if ( isset( $seen[ $id ] ) ) {
					$errors[] = "duplicate layer id $id";
				}
				$seen[ $id ] = true;
				foreach ( array( 'assetId', 'posterAssetId' ) as $key ) {
					if ( isset( $layer[ $key ] ) && ! isset( $assets[ $layer[ $key ] ] ) ) {
						$errors[] = "missing asset {$layer[ $key ]}";
					}
				}
				foreach ( (array) ( $layer['assetIds'] ?? array() ) as $asset_id ) {
					if ( ! isset( $assets[ $asset_id ] ) ) {
						$errors[] = "missing asset $asset_id";
					}
				}
				if ( 'group' === ( $layer['type'] ?? '' ) && is_array( $layer['children'] ?? null ) ) {
					$walk( $layer['children'] );
				}
			}
		};
		// Flow sections: nodes share the id space with layers; boxes nest children.
		$walk_flow = function ( array $nodes ) use ( &$walk_flow, &$seen, &$errors, $assets ) {
			foreach ( $nodes as $node ) {
				$id = (string) ( $node['id'] ?? '' );
				if ( isset( $seen[ $id ] ) ) {
					$errors[] = "duplicate node id $id";
				}
				$seen[ $id ] = true;
				foreach ( array( 'assetId', 'posterAssetId', 'avatarAssetId' ) as $key ) {
					if ( isset( $node[ $key ] ) && ! isset( $assets[ $node[ $key ] ] ) ) {
						$errors[] = "missing asset {$node[ $key ]}";
					}
				}
				foreach ( (array) ( $node['assetIds'] ?? array() ) as $asset_id ) {
					if ( ! isset( $assets[ $asset_id ] ) ) {
						$errors[] = "missing asset $asset_id";
					}
				}
				if ( is_array( $node['children'] ?? null ) ) {
					$walk_flow( $node['children'] );
				}
			}
		};
		foreach ( (array) $doc['scenes'] as $scene ) {
			$walk( (array) ( $scene['layers'] ?? array() ) );
			if ( is_array( $scene['flow']['children'] ?? null ) ) {
				$walk_flow( $scene['flow']['children'] );
			}
		}
		foreach ( $assets as $key => $asset ) {
			if ( ( $asset['id'] ?? null ) !== $key ) {
				$errors[] = "asset key $key does not match its id";
			}
		}
		return array_slice( $errors, 0, 25 );
	}

	/**
	 * Strips markup from every text value and normalises URLs. Text is always rendered
	 * escaped, but sanitising at rest keeps stored documents clean for every consumer.
	 *
	 * @param mixed  $value Value.
	 * @param string $key   Key of this value in its parent.
	 * @return mixed
	 */
	public static function sanitize( $value, string $key = '' ) {
		if ( is_array( $value ) ) {
			$out = array();
			foreach ( $value as $k => $v ) {
				$out[ $k ] = self::sanitize( $v, is_string( $k ) ? $k : $key );
			}
			return $out;
		}
		if ( ! is_string( $value ) ) {
			return $value;
		}
		if ( in_array( $key, array( 'href', 'url' ), true ) ) {
			if ( 0 === strpos( $value, '#' ) || 0 === strpos( $value, '/' ) ) {
				return sanitize_text_field( $value );
			}
			return esc_url_raw( $value, array( 'http', 'https', 'mailto', 'tel' ) );
		}
		if ( 'src' === $key ) {
			return esc_url_raw( $value, array( 'http', 'https' ) );
		}
		if ( 'path' === $key ) {
			return preg_replace( '/[^MmLlHhVvCcSsQqTtAaZz0-9.,\s-]/', '', $value );
		}
		if ( 'text' === $key ) {
			// Text runs: wp_strip_all_tags() also trims, which glued runs together ("Bold " + "link"
			// became "Boldlink"). Keep the run's own leading/trailing whitespace.
			$core = wp_strip_all_tags( $value );
			if ( '' === $core ) {
				return '' === trim( $value ) ? $value : '';
			}
			preg_match( '/^\s*/u', $value, $lead );
			preg_match( '/\s*$/u', $value, $trail );
			return ( $lead[0] ?? '' ) . $core . ( $trail[0] ?? '' );
		}
		return wp_strip_all_tags( $value );
	}
}
