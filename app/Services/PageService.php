<?php
/**
 * Page use-cases.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Models\Page;
use Vastcr\Repositories\DocumentRepository;
use Vastcr\Utils\OptionUtils;
use WP_Error;
use WP_Post;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Settings (slug, layout, SEO, product context), preview links, conversion from a
 * landing project and the markup a visitor receives (with A/B variants).
 */
class PageService {

	public const META_SETTINGS = '_vastcr_page';

	/**
	 * Default page settings.
	 */
	public const DEFAULTS = array(
		'layout'    => 'canvas',
		'productId' => 0,
		'seo'       => array(
			'title'       => '',
			'description' => '',
			'image'       => '',
			'noindex'     => false,
		),
	);

	/**
	 * Markup prepared before wp_head (so styles are enqueued in <head>).
	 *
	 * @var string|null
	 */
	private static ?string $prepared = null;

	/**
	 * Settings of a page.
	 *
	 * @param int $id Page id.
	 * @return array<string,mixed>
	 */
	public static function settings( int $id ): array {
		$stored           = get_post_meta( $id, self::META_SETTINGS, true );
		$stored           = is_array( $stored ) ? $stored : array();
		$out              = array_merge( self::DEFAULTS, $stored );
		$out['seo']       = array_merge( self::DEFAULTS['seo'], is_array( $stored['seo'] ?? null ) ? $stored['seo'] : array() );
		$post             = get_post( $id );
		$out['slug']      = $post instanceof WP_Post ? $post->post_name : '';
		$out['url']       = (string) get_permalink( $id );
		$out['frontPage'] = (int) OptionUtils::get( 'front_page' ) === $id;
		$out['base']      = Page::base();
		return $out;
	}

	/**
	 * Updates settings (sanitised here).
	 *
	 * @param int                 $id     Page id.
	 * @param array<string,mixed> $values Partial settings.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function update_settings( int $id, array $values ) {
		$post = ProjectService::editable( $id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		if ( Page::POST_TYPE !== $post->post_type ) {
			return new WP_Error( 'vastcr_not_page', __( 'This project is not a page.', 'vastcr' ), array( 'status' => 400 ) );
		}
		$cur = self::settings( $id );
		$new = array(
			'layout'    => in_array( $values['layout'] ?? $cur['layout'], array( 'canvas', 'theme' ), true ) ? ( $values['layout'] ?? $cur['layout'] ) : 'canvas',
			'productId' => absint( $values['productId'] ?? $cur['productId'] ),
			'seo'       => $cur['seo'],
		);
		if ( isset( $values['seo'] ) && is_array( $values['seo'] ) ) {
			$seo        = $values['seo'];
			$new['seo'] = array(
				'title'       => isset( $seo['title'] ) ? mb_substr( sanitize_text_field( (string) $seo['title'] ), 0, 120 ) : $cur['seo']['title'],
				'description' => isset( $seo['description'] ) ? mb_substr( sanitize_textarea_field( (string) $seo['description'] ), 0, 320 ) : $cur['seo']['description'],
				'image'       => isset( $seo['image'] ) ? esc_url_raw( (string) $seo['image'], array( 'http', 'https' ) ) : $cur['seo']['image'],
				'noindex'     => isset( $seo['noindex'] ) ? (bool) $seo['noindex'] : (bool) $cur['seo']['noindex'],
			);
		}
		update_post_meta( $id, self::META_SETTINGS, $new );
		update_post_meta( $id, '_vastcr_noindex', $new['seo']['noindex'] ? '1' : '' );
		if ( isset( $values['slug'] ) && is_string( $values['slug'] ) ) {
			$slug = sanitize_title( $values['slug'] );
			if ( '' !== $slug && $slug !== $post->post_name ) {
				wp_update_post(
					array(
						'ID'        => $id,
						'post_name' => wp_unique_post_slug( $slug, $id, 'publish', Page::POST_TYPE, 0 ),
					)
				);
			}
		}
		if ( isset( $values['frontPage'] ) && current_user_can( 'manage_options' ) ) {
			$front = (int) OptionUtils::get( 'front_page' );
			if ( $values['frontPage'] ) {
				OptionUtils::update( array( 'front_page' => $id ) );
			} elseif ( $front === $id ) {
				OptionUtils::update( array( 'front_page' => 0 ) );
			}
		}
		return self::settings( $id );
	}

	/**
	 * Signed preview URL (drafts included) valid for $ttl seconds; shareable.
	 *
	 * @param int $id  Page or project id.
	 * @param int $ttl Lifetime (s).
	 */
	public static function preview_url( int $id, int $ttl = 7 * DAY_IN_SECONDS ): string {
		$exp = time() + $ttl;
		return add_query_arg(
			array(
				'vastcr_preview' => $id,
				'exp'            => $exp,
				'sig'            => self::sign( $id, $exp ),
			),
			home_url( '/' )
		);
	}

	/**
	 * HMAC of a preview link.
	 *
	 * @param int $id  Id.
	 * @param int $exp Expiry.
	 */
	public static function sign( int $id, int $exp ): string {
		return substr( hash_hmac( 'sha256', $id . '|' . $exp, wp_salt( 'auth' ) . 'vastcr_preview' ), 0, 32 );
	}

	/**
	 * Whether a preview request is valid.
	 *
	 * @param int    $id  Id.
	 * @param int    $exp Expiry.
	 * @param string $sig Signature.
	 */
	public static function verify( int $id, int $exp, string $sig ): bool {
		return $exp > time() && hash_equals( self::sign( $id, $exp ), $sig );
	}

	/**
	 * Render context of a page: its product, its own data and the form a visitor just sent.
	 *
	 * @param int $id Page id.
	 * @return array<string,mixed>
	 */
	public static function context( int $id ): array {
		return array(
			'sentForm'      => isset( $_GET['vx_sent'] ) ? (string) preg_replace( '/[^A-Za-z0-9_-]/', '', sanitize_text_field( wp_unslash( $_GET['vx_sent'] ) ) ) : null, // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- display-only flag after a form post.
			'pageProductId' => (int) self::settings( $id )['productId'],
			'page'          => array(
				'title'   => get_the_title( $id ),
				'excerpt' => (string) get_the_excerpt( $id ),
				'url'     => (string) get_permalink( $id ),
			),
		);
	}

	/**
	 * Visitor markup for a page: published document, or an experiment variant, or the
	 * draft for previews.
	 *
	 * @param int  $id      Page id.
	 * @param bool $preview Render the current draft.
	 */
	public static function markup( int $id, bool $preview = false ): string {
		$doc = null;
		$ctx = self::context( $id );
		if ( $preview ) {
			$row = DocumentRepository::get( $id );
			$doc = $row['doc'] ?? null;
		} else {
			$variant = ExperimentService::assign( $id );
			if ( $variant ) {
				$doc               = $variant['doc'];
				$ctx['experiment'] = $variant;
			} else {
				$doc = DocumentRepository::get_published( $id );
			}
		}
		if ( ! is_array( $doc ) ) {
			return '';
		}
		if ( isset( $ctx['experiment'] ) ) {
			// The player reads these to send goal beacons.
			$ctx['rootAttrs'] = array(
				'data-vx-exp'    => $ctx['experiment']['experiment'],
				'data-vx-var'    => $ctx['experiment']['variant'],
				'data-vx-beacon' => rest_url( 'vastcr/v1/t' ),
				'data-vx-goals'  => (string) wp_json_encode( array_values( array_filter( (array) ( ExperimentService::get( $id )['goals'] ?? array() ), static fn( $g ) => 'purchase' !== $g['type'] ) ) ),
			);
		}
		return Renderer::render_project( $id, false, $doc, $ctx );
	}

	/**
	 * Renders early (template_redirect) so CSS/fonts are enqueued in <head>.
	 *
	 * @param int  $id      Page id.
	 * @param bool $preview Preview.
	 */
	public static function prepare( int $id, bool $preview = false ): void {
		self::$prepared = self::markup( $id, $preview );
	}

	/**
	 * Preview of a non-page project (sliders, lookbooks…) on a blank canvas.
	 *
	 * @param int $id Project id.
	 */
	public static function prepare_project_preview( int $id ): void {
		$row            = DocumentRepository::get( $id );
		self::$prepared = is_array( $row['doc'] ?? null ) ? Renderer::render_project( $id, false, $row['doc'] ) : '';
	}

	/**
	 * Prepared markup.
	 */
	public static function prepared(): string {
		return (string) self::$prepared;
	}

	/**
	 * Creates a page from an existing project (e.g. a canvas landing page).
	 *
	 * @param int $project_id Project id.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function convert( int $project_id ) {
		$post = ProjectService::editable( $project_id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$row = DocumentRepository::get( $project_id );
		if ( ! $row ) {
			return new WP_Error( 'vastcr_not_found', __( 'Project document missing.', 'vastcr' ), array( 'status' => 404 ) );
		}
		$doc                             = $row['doc'];
		$doc['type']                     = 'page';
		$doc['id']                       = 'p_' . wp_generate_password( 10, false, false );
		$doc['settings']['presentation'] = 'scroll';
		if ( empty( $doc['tokens'] ) ) {
			$brand         = BrandVault::get();
			$doc['tokens'] = self::tokens_from_brand( is_array( $brand ) ? $brand : array() );
		}
		return ProjectService::create( $doc, 'studio' );
	}

	/**
	 * PHP mirror of engine tokensFromBrand (build/page.ts).
	 *
	 * @param array<string,mixed> $brand Brand.
	 * @return array<string,mixed>
	 */
	public static function tokens_from_brand( array $brand ): array {
		$c = (array) ( $brand['colors'] ?? array() );
		$r = (float) ( $brand['radius'] ?? 10 );
		return array(
			'color'  => array(
				'primary'    => $c['primary'] ?? '#111111',
				'on-primary' => '#ffffff',
				'secondary'  => $c['secondary'] ?? ( $c['primary'] ?? '#444444' ),
				'accent'     => $c['accent'] ?? ( $c['primary'] ?? '#c8a27a' ),
				'background' => $c['background'] ?? '#ffffff',
				'surface'    => $c['surface'] ?? '#f5f3f0',
				'text'       => $c['text'] ?? '#141414',
				'muted'      => $c['muted'] ?? '#5f5a54',
				'border'     => '#e4e0da',
			),
			'font'   => array(
				'heading' => $brand['fonts']['heading'] ?? 'Inter',
				'body'    => $brand['fonts']['body'] ?? 'Inter',
			),
			'text'   => array(
				'xs'      => 12,
				'sm'      => 14,
				'base'    => 17,
				'lg'      => 20,
				'xl'      => 24,
				'2xl'     => 32,
				'3xl'     => 44,
				'display' => 64,
			),
			'space'  => array(
				'none' => 0,
				'3xs'  => 4,
				'2xs'  => 8,
				'xs'   => 12,
				'sm'   => 16,
				'md'   => 24,
				'lg'   => 32,
				'xl'   => 48,
				'2xl'  => 64,
				'3xl'  => 96,
				'4xl'  => 128,
			),
			'radius' => array(
				'none' => 0,
				'sm'   => round( $r / 2 ),
				'md'   => $r,
				'lg'   => $r * 2,
				'full' => 999,
			),
		);
	}

	/**
	 * Structured data (JSON-LD) for a page document: Product and FAQPage.
	 *
	 * @param int                 $id  Page id.
	 * @param array<string,mixed> $doc Document.
	 * @return array<int,array<string,mixed>>
	 */
	public static function json_ld( int $id, array $doc ): array {
		$out      = array();
		$settings = self::settings( $id );
		$pid      = (int) $settings['productId'];
		if ( $pid && WooCatalog::available() ) {
			$p = WooCatalog::get( $pid );
			if ( $p ) {
				$product = wc_get_product( $pid );
				$out[]   = array_filter(
					array(
						'@context'    => 'https://schema.org',
						'@type'       => 'Product',
						'name'        => $p['title'],
						'sku'         => $p['sku'] ? $p['sku'] : null,
						'image'       => $p['image']['src'] ?? null,
						'description' => $p['shortDescription'] ? $p['shortDescription'] : null,
						'url'         => $p['url'],
						'offers'      => $product ? array(
							'@type'         => 'Offer',
							'price'         => (string) $product->get_price(),
							'priceCurrency' => get_woocommerce_currency(),
							'availability'  => $product->is_in_stock() ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
							'url'           => $p['url'],
						) : null,
					)
				);
			}
		}
		$faq = array();
		foreach ( (array) $doc['scenes'] as $scene ) {
			foreach ( FlowRenderer::walk( (array) ( $scene['flow']['children'] ?? array() ) ) as $n ) {
				if ( 'accordion' !== $n['type'] || empty( $n['faqSchema'] ) ) {
					continue;
				}
				foreach ( $n['items'] as $it ) {
					$answer = '';
					foreach ( $it['body'] as $p ) {
						$answer .= implode( '', array_map( static fn( $r ) => (string) $r['text'], $p['runs'] ) ) . "\n";
					}
					$faq[] = array(
						'@type'          => 'Question',
						'name'           => $it['title'],
						'acceptedAnswer' => array(
							'@type' => 'Answer',
							'text'  => trim( $answer ),
						),
					);
				}
			}
		}
		if ( $faq ) {
			$out[] = array(
				'@context'   => 'https://schema.org',
				'@type'      => 'FAQPage',
				'mainEntity' => $faq,
			);
		}
		return $out;
	}
}
