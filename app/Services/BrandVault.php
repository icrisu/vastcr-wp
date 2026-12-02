<?php
/**
 * Brand Vault: the site's reusable brand identity.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Stores the brand (colours, fonts, logo, tone) used by AI-created and template
 * projects, and can propose one from what the site already declares (logo, theme.json
 * palette and typography, catalog).
 */
class BrandVault {

	public const OPTION = 'vastcr_brand';

	/**
	 * Saved brand or null.
	 *
	 * @return array<string,mixed>|null
	 */
	public static function get(): ?array {
		$b = get_option( self::OPTION );
		return is_array( $b ) ? $b : null;
	}

	/**
	 * Validates and saves a brand.
	 *
	 * @param array<string,mixed> $brand Brand.
	 * @return array<string,mixed>
	 */
	public static function set( array $brand ): array {
		$hex   = static fn( $c ) => is_string( $c ) && preg_match( '/^#[0-9a-fA-F]{6}$/', $c ) ? strtolower( $c ) : null;
		$fonts = wp_list_pluck( Assets::font_registry(), 'family' );
		$font  = static fn( $f, $fallback ) => is_string( $f ) && in_array( $f, $fonts, true ) ? $f : $fallback;
		$clean = array(
			'colors' => array_filter(
				array(
					'primary'    => $hex( $brand['colors']['primary'] ?? null ) ?? '#111111',
					'secondary'  => $hex( $brand['colors']['secondary'] ?? null ),
					'accent'     => $hex( $brand['colors']['accent'] ?? null ),
					'background' => $hex( $brand['colors']['background'] ?? null ),
					'text'       => $hex( $brand['colors']['text'] ?? null ),
					'muted'      => $hex( $brand['colors']['muted'] ?? null ),
				)
			),
			'fonts'  => array(
				'heading' => $font( $brand['fonts']['heading'] ?? null, 'Fraunces' ),
				'body'    => $font( $brand['fonts']['body'] ?? null, 'Inter' ),
			),
			'tone'   => isset( $brand['tone'] ) ? sanitize_text_field( mb_substr( (string) $brand['tone'], 0, 300 ) ) : null,
			'logo'   => self::logo(),
		);
		update_option( self::OPTION, $clean, false );
		return $clean;
	}

	/**
	 * Site logo (custom logo, else site icon).
	 *
	 * @return array<string,mixed>|null
	 */
	private static function logo(): ?array {
		$id = (int) get_theme_mod( 'custom_logo' );
		if ( ! $id ) {
			$id = (int) get_option( 'site_icon' );
		}
		return $id ? WooCatalog::image( $id ) : null;
	}

	/**
	 * Proposes a brand from the site's declared design tokens and catalog.
	 *
	 * @return array<string,mixed>
	 */
	public static function analyze(): array {
		$palette = array();
		$styles  = function_exists( 'wp_get_global_styles' ) ? wp_get_global_styles() : array();
		$set     = function_exists( 'wp_get_global_settings' ) ? wp_get_global_settings() : array();
		foreach ( array( 'theme', 'custom' ) as $origin ) {
			foreach ( (array) ( $set['color']['palette'][ $origin ] ?? array() ) as $c ) {
				if ( isset( $c['color'] ) && preg_match( '/^#[0-9a-fA-F]{6}$/', (string) $c['color'] ) ) {
					$palette[ (string) ( $c['slug'] ?? count( $palette ) ) ] = strtolower( (string) $c['color'] );
				}
			}
		}
		$resolve    = static function ( $value ) use ( $palette ) {
			if ( ! is_string( $value ) ) {
				return null;
			}
			if ( preg_match( '/^#[0-9a-fA-F]{6}$/', $value ) ) {
				return strtolower( $value );
			}
			if ( preg_match( '/--color--([a-z0-9-]+)/', $value, $m ) && isset( $palette[ $m[1] ] ) ) {
				return $palette[ $m[1] ];
			}
			return null;
		};
		$text       = $resolve( $styles['color']['text'] ?? null );
		$background = $resolve( $styles['color']['background'] ?? null );
		$link       = $resolve( $styles['elements']['link']['color']['text'] ?? null );
		$button     = $resolve( $styles['elements']['button']['color']['background'] ?? null );
		$primary    = $button ?? $link ?? ( $palette['primary'] ?? ( $palette['accent'] ?? null ) );

		$body_family    = self::match_font( (string) ( $styles['typography']['fontFamily'] ?? '' ) );
		$heading_family = self::match_font( (string) ( $styles['elements']['heading']['typography']['fontFamily'] ?? '' ) );

		$categories = array_slice( array_map( static fn( $c ) => $c['name'], WooCatalog::categories() ), 0, 8 );
		$products   = WooCatalog::search( array( 'limit' => 12 ) );
		$ratios     = array_filter( array_map( static fn( $p ) => $p['image'] ? $p['image']['width'] / max( 1, $p['image']['height'] ) : null, $products ) );
		$avg_ratio  = $ratios ? array_sum( $ratios ) / count( $ratios ) : null;

		return array(
			'proposal' => array(
				'colors' => array_filter(
					array(
						'primary'    => $primary ?? '#111111',
						'background' => $background,
						'text'       => $text,
					)
				),
				'fonts'  => array(
					'heading' => $heading_family ?? 'Fraunces',
					'body'    => $body_family ?? 'Inter',
				),
			),
			'evidence' => array(
				'siteName'          => get_bloginfo( 'name' ),
				'tagline'           => get_bloginfo( 'description' ),
				'theme'             => wp_get_theme()->get( 'Name' ),
				'palette'           => $palette,
				'declaredFonts'     => array(
					'body'    => $styles['typography']['fontFamily'] ?? null,
					'heading' => $styles['elements']['heading']['typography']['fontFamily'] ?? null,
				),
				'logo'              => self::logo(),
				'productCategories' => $categories,
				'productImageRatio' => $avg_ratio ? round( $avg_ratio, 2 ) : null,
				'productImages'     => array_values( array_slice( array_filter( array_map( static fn( $p ) => $p['image']['src'] ?? null, $products ) ), 0, 6 ) ),
			),
			'saved'    => self::get(),
		);
	}

	/**
	 * Maps a declared CSS font family to a bundled family (exact name, else by style).
	 *
	 * @param string $declared Declared family/stack or preset var.
	 */
	private static function match_font( string $declared ): ?string {
		if ( '' === $declared ) {
			return null;
		}
		$lower = strtolower( $declared );
		foreach ( Assets::font_registry() as $f ) {
			if ( false !== strpos( $lower, strtolower( $f['family'] ) ) ) {
				return $f['family'];
			}
		}
		if ( preg_match( '/serif|garamond|playfair|georgia|times|didot|bodoni/', $lower ) && false === strpos( $lower, 'sans' ) ) {
			return 'Fraunces';
		}
		return null;
	}
}
