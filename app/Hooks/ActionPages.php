<?php
/**
 * Serving VASTCR pages.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Controllers\Rest\PagesController;
use Vastcr\Models\Page;
use Vastcr\Models\Project;
use Vastcr\Repositories\DocumentRepository;
use Vastcr\Services\Assets;
use Vastcr\Services\ExperimentService;
use Vastcr\Services\PageService;
use Vastcr\Utils\OptionUtils;
use WP_Post;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Public URLs (/lp/<slug>), the canvas or theme layout, signed previews, SEO (title,
 * description, Open Graph, JSON-LD, robots), sitemaps and "use as homepage".
 */
class ActionPages implements IHook {

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( 'init', array( Page::class, 'register_post_type' ) );
		add_action( 'init', array( self::class, 'register_submissions' ) );
		add_action( 'init', array( self::class, 'maybe_flush_rewrites' ), 20 );
		add_filter( 'request', array( self::class, 'front_page_request' ) );
		add_filter( 'redirect_canonical', array( self::class, 'keep_front_page_url' ) );
		add_action( 'template_redirect', array( self::class, 'template_redirect' ), 5 );
		add_filter( 'template_include', array( self::class, 'template_include' ), 99 );
		add_filter( 'the_content', array( self::class, 'the_content' ), 5 );
		add_filter( 'body_class', array( self::class, 'body_class' ) );
		add_filter( 'document_title_parts', array( self::class, 'title_parts' ) );
		add_action( 'wp_head', array( self::class, 'head_meta' ), 2 );
		add_filter( 'wp_robots', array( self::class, 'robots' ) );
		add_filter( 'wp_sitemaps_posts_query_args', array( self::class, 'sitemap_args' ), 10, 2 );
	}

	/**
	 * Private store for page form submissions.
	 */
	public static function register_submissions(): void {
		register_post_type(
			PagesController::SUBMISSION_TYPE,
			array(
				'labels'          => array( 'name' => __( 'VASTCR Form Submissions', 'vastcr' ) ),
				'public'          => false,
				'show_ui'         => false,
				'show_in_rest'    => false,
				'supports'        => array( 'title' ),
				'capability_type' => 'post',
				'map_meta_cap'    => true,
				'rewrite'         => false,
				'query_var'       => false,
			)
		);
	}

	/**
	 * Flushes rewrite rules once after the URL base changes (or on first run).
	 */
	public static function maybe_flush_rewrites(): void {
		$base = Page::base();
		if ( get_option( 'vastcr_rewrite_base' ) !== $base ) {
			flush_rewrite_rules( false );
			update_option( 'vastcr_rewrite_base', $base, true );
		}
	}

	/**
	 * Serves the chosen VASTCR page as the site's front page.
	 *
	 * @param array<string,mixed> $vars Query vars.
	 * @return array<string,mixed>
	 */
	public static function front_page_request( array $vars ): array {
		$front = (int) OptionUtils::get( 'front_page' );
		if ( ! $front || ! empty( $vars ) || is_admin() ) {
			return $vars;
		}
		$post = get_post( $front );
		if ( ! $post instanceof WP_Post || Page::POST_TYPE !== $post->post_type || 'publish' !== $post->post_status ) {
			return $vars;
		}
		return array(
			'post_type' => Page::POST_TYPE,
			'p'         => $front,
		);
	}

	/**
	 * Keeps "/" for the front page (no redirect to /lp/<slug>).
	 *
	 * @param string|false $url Redirect URL.
	 * @return string|false
	 */
	public static function keep_front_page_url( $url ) {
		$front = (int) OptionUtils::get( 'front_page' );
		return $front && is_singular( Page::POST_TYPE ) && get_queried_object_id() === $front && ! is_paged() && '/' === wp_parse_url( (string) ( $_SERVER['REQUEST_URI'] ?? '/' ), PHP_URL_PATH ) ? false : $url; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput.InputNotSanitized,WordPress.Security.ValidatedSanitizedInput.MissingUnslash -- compared, never output.
	}

	/**
	 * Preview id requested with a valid signature (or by an editor), else 0.
	 */
	private static function preview_id(): int {
		// phpcs:disable WordPress.Security.NonceVerification.Recommended -- signed, read-only preview links.
		$id = isset( $_GET['vastcr_preview'] ) ? absint( $_GET['vastcr_preview'] ) : 0;
		if ( ! $id || ! Project::is_document_post( $id ) ) {
			return 0;
		}
		if ( current_user_can( 'edit_post', $id ) ) {
			return $id;
		}
		$exp = isset( $_GET['exp'] ) ? absint( $_GET['exp'] ) : 0;
		$sig = isset( $_GET['sig'] ) ? sanitize_text_field( wp_unslash( $_GET['sig'] ) ) : '';
		// phpcs:enable
		return PageService::verify( $id, $exp, $sig ) ? $id : 0;
	}

	/**
	 * Renders before wp_head (styles in <head>); serves previews directly.
	 */
	public static function template_redirect(): void {
		$preview = self::preview_id();
		if ( $preview ) {
			nocache_headers();
			header( 'X-Robots-Tag: noindex, nofollow', true );
			if ( Page::POST_TYPE === get_post_type( $preview ) ) {
				PageService::prepare( $preview, true );
			} else {
				Assets::register();
				PageService::prepare_project_preview( $preview );
			}
			add_filter( 'wp_robots', 'wp_robots_no_robots' );
			include VASTCR_PATH . 'templates/page-canvas.php';
			exit;
		}
		if ( ! is_singular( Page::POST_TYPE ) ) {
			return;
		}
		$id = get_queried_object_id();
		if ( ExperimentService::running( $id ) ) {
			// Variants are assigned per visitor: never cache this response in a shared cache.
			if ( ! defined( 'DONOTCACHEPAGE' ) ) {
				define( 'DONOTCACHEPAGE', true ); // phpcs:ignore WordPress.NamingConventions.PrefixAllGlobals.NonPrefixedConstantFound -- the de facto standard read by page-cache plugins.
			}
			header( 'Cache-Control: private, no-cache, max-age=0', true );
		}
		PageService::prepare( $id );
	}

	/**
	 * Canvas layout uses the plugin template; theme layout keeps the theme's single template.
	 *
	 * @param string $template Template path.
	 */
	public static function template_include( string $template ): string {
		if ( ! is_singular( Page::POST_TYPE ) ) {
			return $template;
		}
		$settings = PageService::settings( get_queried_object_id() );
		return 'theme' === $settings['layout'] ? $template : VASTCR_PATH . 'templates/page-canvas.php';
	}

	/**
	 * Theme layout: the page markup replaces the (empty) post content.
	 *
	 * @param string $content Content.
	 */
	public static function the_content( $content ) {
		if ( is_singular( Page::POST_TYPE ) && in_the_loop() && is_main_query() && get_the_ID() === get_queried_object_id() ) {
			return PageService::prepared();
		}
		return $content;
	}

	/**
	 * Body classes.
	 *
	 * @param string[] $classes Classes.
	 * @return string[]
	 */
	public static function body_class( array $classes ): array {
		if ( is_singular( Page::POST_TYPE ) ) {
			$classes[] = 'vastcr-page';
		}
		return $classes;
	}

	/**
	 * SEO title.
	 *
	 * @param array<string,string> $parts Title parts.
	 * @return array<string,string>
	 */
	public static function title_parts( array $parts ): array {
		if ( is_singular( Page::POST_TYPE ) && ! self::seo_plugin() ) {
			$seo = PageService::settings( get_queried_object_id() )['seo'];
			if ( '' !== $seo['title'] ) {
				$parts['title'] = $seo['title'];
			}
		}
		return $parts;
	}

	/**
	 * Whether a dedicated SEO plugin manages meta tags.
	 */
	private static function seo_plugin(): bool {
		return defined( 'WPSEO_VERSION' ) || defined( 'RANK_MATH_VERSION' ) || defined( 'AIOSEO_VERSION' ) || defined( 'SEOPRESS_VERSION' );
	}

	/**
	 * Description, Open Graph, Twitter and JSON-LD.
	 */
	public static function head_meta(): void {
		if ( ! is_singular( Page::POST_TYPE ) ) {
			return;
		}
		$id  = get_queried_object_id();
		$seo = PageService::settings( $id )['seo'];
		if ( ! self::seo_plugin() ) {
			$title = '' !== $seo['title'] ? $seo['title'] : get_the_title( $id );
			$desc  = $seo['description'];
			$url   = get_permalink( $id );
			echo "\n";
			if ( '' !== $desc ) {
				echo '<meta name="description" content="' . esc_attr( $desc ) . '">' . "\n";
				echo '<meta property="og:description" content="' . esc_attr( $desc ) . '">' . "\n";
			}
			echo '<meta property="og:type" content="website">' . "\n";
			echo '<meta property="og:title" content="' . esc_attr( $title ) . '">' . "\n";
			echo '<meta property="og:url" content="' . esc_url( (string) $url ) . '">' . "\n";
			echo '<meta property="og:site_name" content="' . esc_attr( get_bloginfo( 'name' ) ) . '">' . "\n";
			echo '<meta name="twitter:card" content="' . ( '' !== $seo['image'] ? 'summary_large_image' : 'summary' ) . '">' . "\n";
			if ( '' !== $seo['image'] ) {
				echo '<meta property="og:image" content="' . esc_url( $seo['image'] ) . '">' . "\n";
			}
		}
		$doc = DocumentRepository::get_published( $id );
		if ( is_array( $doc ) ) {
			foreach ( PageService::json_ld( $id, $doc ) as $ld ) {
				echo '<script type="application/ld+json">' . wp_json_encode( $ld, JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP ) . '</script>' . "\n";
			}
		}
	}

	/**
	 * noindex for pages that opt out.
	 *
	 * @param array<string,bool> $robots Directives.
	 * @return array<string,bool>
	 */
	public static function robots( array $robots ): array {
		if ( is_singular( Page::POST_TYPE ) && PageService::settings( get_queried_object_id() )['seo']['noindex'] ) {
			$robots['noindex']  = true;
			$robots['nofollow'] = true;
		}
		return $robots;
	}

	/**
	 * Keeps noindex pages out of the core sitemap.
	 *
	 * @param array<string,mixed> $args      Query args.
	 * @param string              $post_type Post type.
	 * @return array<string,mixed>
	 */
	public static function sitemap_args( array $args, string $post_type ): array {
		if ( Page::POST_TYPE === $post_type ) {
			$args['meta_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- sitemap generation, cached by core.
				'relation' => 'OR',
				array(
					'key'     => '_vastcr_noindex',
					'compare' => 'NOT EXISTS',
				),
				array(
					'key'   => '_vastcr_noindex',
					'value' => '',
				),
			);
		}
		return $args;
	}
}
