<?php
/**
 * Embedding a project on websites outside this WordPress.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Models\Page;
use Vastcr\Models\Project;
use Vastcr\Repositories\DocumentRepository;
use WP_Error;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Per-project settings (off by default: projects are not public and their ids can be guessed),
 * the code to paste on the other website, and the markup served inside the iframe.
 */
class EmbedService {

	public const META      = '_vastcr_embed';
	public const QUERY_VAR = 'vastcr_embed';

	private const MAX_DOMAINS = 20;

	/**
	 * Settings of a project.
	 *
	 * @param int $id Project or page id.
	 * @return array{enabled:bool,domains:string[]}
	 */
	public static function settings( int $id ): array {
		$stored = get_post_meta( $id, self::META, true );
		$stored = is_array( $stored ) ? $stored : array();
		return array(
			'enabled' => ! empty( $stored['enabled'] ),
			'domains' => array_values( array_filter( (array) ( $stored['domains'] ?? array() ), 'is_string' ) ),
		);
	}

	/**
	 * Everything the Studio's "Other website" tab needs.
	 *
	 * @param int $id Project or page id.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function describe( int $id ) {
		$post = ProjectService::editable( $id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		return array_merge(
			self::settings( $id ),
			array(
				'url'     => self::url( $id ),
				'snippet' => self::snippet( $id ),
			)
		);
	}

	/**
	 * Updates the settings.
	 *
	 * @param int                 $id     Project or page id.
	 * @param array<string,mixed> $values Partial settings: enabled, domains.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function update( int $id, array $values ) {
		$post = ProjectService::editable( $id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$new = self::settings( $id );
		if ( isset( $values['enabled'] ) ) {
			$new['enabled'] = (bool) $values['enabled'];
		}
		if ( isset( $values['domains'] ) ) {
			$domains = array();
			foreach ( (array) $values['domains'] as $raw ) {
				$raw = is_string( $raw ) ? trim( $raw ) : '';
				if ( '' === $raw ) {
					continue;
				}
				$domain = self::clean_domain( $raw );
				if ( null === $domain ) {
					return new WP_Error(
						'vastcr_invalid_domain',
						/* translators: %s: what the user typed. */
						sprintf( __( '"%s" is not a website address. Use a form like example.com.', 'vastcr' ), sanitize_text_field( $raw ) ),
						array( 'status' => 400 )
					);
				}
				$domains[] = $domain;
			}
			$domains = array_values( array_unique( $domains ) );
			if ( count( $domains ) > self::MAX_DOMAINS ) {
				return new WP_Error(
					'vastcr_too_many_domains',
					/* translators: %d: maximum number of websites. */
					sprintf( __( 'You can list up to %d websites.', 'vastcr' ), self::MAX_DOMAINS ),
					array( 'status' => 400 )
				);
			}
			$new['domains'] = $domains;
		}
		update_post_meta( $id, self::META, $new );
		return self::describe( $id );
	}

	/**
	 * "https://www.Shop.com/page" → "shop.com". Null when it is not a host name.
	 * The result goes into a response header, so only host characters may pass.
	 *
	 * @param string $raw Typed address.
	 */
	public static function clean_domain( string $raw ): ?string {
		$host = strtolower( (string) preg_replace( '#^https?://#i', '', $raw ) );
		$host = (string) preg_replace( '~[/?\#].*$~s', '', $host );
		if ( preg_match( '/[^\x20-\x7e]/', $host ) && function_exists( 'idn_to_ascii' ) ) {
			$host = (string) idn_to_ascii( $host );
		}
		$host = (string) preg_replace( '/^www\./', '', $host );
		if ( ! preg_match( '/^(\*\.)?(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?::\d{1,5})?$/D', $host ) ) {
			return null;
		}
		return strpos( $host, '.' ) || preg_match( '/^localhost(:|$)/', $host ) ? $host : null;
	}

	/**
	 * Content-Security-Policy value that limits which websites may show the iframe.
	 *
	 * @param string[] $domains Allowed hosts (empty: any website).
	 */
	public static function frame_ancestors( array $domains ): string {
		if ( ! $domains ) {
			return 'frame-ancestors *';
		}
		$sources = array( "'self'" );
		foreach ( $domains as $domain ) {
			$hosts = array( $domain );
			if ( ! preg_match( '/^(\*\.|localhost|[\d.]+(:|$))/', $domain ) ) {
				$hosts[] = 'www.' . $domain;
			}
			foreach ( $hosts as $host ) {
				$sources[] = 'http://' . $host;
				$sources[] = 'https://' . $host;
			}
		}
		return 'frame-ancestors ' . implode( ' ', $sources );
	}

	/**
	 * Address of the iframe.
	 *
	 * @param int $id Project or page id.
	 */
	public static function url( int $id ): string {
		return add_query_arg( self::QUERY_VAR, $id, home_url( '/' ) );
	}

	/**
	 * Code to paste on the other website. The script sets the exact height; without it
	 * (some website builders remove scripts) the iframe keeps the design's proportions.
	 *
	 * @param int $id Project or page id.
	 */
	public static function snippet( int $id ): string {
		$doc = DocumentRepository::get_published( $id );
		if ( ! is_array( $doc ) ) {
			$doc = DocumentRepository::get( $id )['doc'] ?? array();
		}
		$max   = (int) ( $doc['settings']['maxWidth'] ?? 0 );
		$style = 'display:block;width:100%;border:0;' . ( $max > 0 ? 'max-width:' . $max . 'px;margin:0 auto;' : '' ) . self::fallback_size( $doc );
		return '<iframe src="' . esc_url( self::url( $id ) ) . '" title="' . esc_attr( wp_strip_all_tags( (string) ( $doc['meta']['title'] ?? '' ) ) ) . '" loading="lazy" style="' . esc_attr( $style ) . '"></iframe>' . "\n"
			. '<script async src="' . esc_url( VASTCR_URL . '/assets/build/embed.js' ) . '"></script>'; // phpcs:ignore WordPress.WP.EnqueuedResources.NonEnqueuedScript -- text shown to the user, not output on this site.
	}

	/**
	 * Size of the iframe before (or without) the script.
	 *
	 * @param array<string,mixed> $doc Document.
	 */
	private static function fallback_size( array $doc ): string {
		$ab     = $doc['artboards'][0] ?? null;
		$scenes = (array) ( $doc['scenes'] ?? array() );
		$flow   = array_filter( $scenes, static fn( $s ) => 'flow' === ( $s['layout'] ?? '' ) );
		if ( ! $ab || ! $scenes || $flow ) {
			return 'height:800px'; // Page sections follow their content: there is no fixed ratio.
		}
		$heights = array_map( static fn( $s ) => (float) ( $s['heights'][ $ab['id'] ] ?? $ab['height'] ), $scenes );
		$height  = 'scroll' === ( $doc['settings']['presentation'] ?? 'scroll' ) ? array_sum( $heights ) : $heights[0];
		return 'aspect-ratio:' . (int) $ab['width'] . '/' . (int) round( $height );
	}

	/**
	 * Markup for the iframe, or null when the project may not be embedded.
	 *
	 * @param int $id Project or page id.
	 */
	public static function markup( int $id ): ?string {
		if ( ! $id || ! Project::is_document_post( $id ) || 'publish' !== get_post_status( $id ) || ! self::settings( $id )['enabled'] ) {
			return null;
		}
		$doc = DocumentRepository::get_published( $id );
		if ( ! is_array( $doc ) || empty( $doc['scenes'] ) ) {
			return null;
		}
		// Always the original page: A/B tests need the page's own cookie and address.
		$is_page = Page::POST_TYPE === get_post_type( $id );
		return Renderer::render_project( $id, false, $doc, $is_page ? PageService::context( $id ) : array() );
	}
}
