<?php
/**
 * Block theme export and install, without writing PHP.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Models\Project;
use Vastcr\Repositories\DocumentRepository;
use WP_Error;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Turns VASTCR design tokens and synced header/footer projects into a WordPress block
 * theme made only of style.css, theme.json, templates/*.html, parts/*.html and font
 * files. Two deliveries:
 *  - download: a zip built in memory (the site's themes folder is never touched);
 *  - install: wp_template_part + wp_global_styles posts for the active block theme
 *    (database only, revertible).
 * No .php file is ever generated, so the result passes WordPress.org theme review rules.
 */
class ThemeExporter {

	public const BACKUP_OPTION = 'vastcr_theme_backup';

	/**
	 * Tokens from a page document, else from the brand.
	 *
	 * @param int $page_id Page id (0 = brand).
	 * @return array<string,mixed>
	 */
	public static function tokens( int $page_id = 0 ): array {
		if ( $page_id && Project::is_document_post( $page_id ) && current_user_can( 'edit_post', $page_id ) ) {
			$row = DocumentRepository::get( $page_id );
			if ( ! empty( $row['doc']['tokens'] ) ) {
				return (array) $row['doc']['tokens'];
			}
		}
		$brand = BrandVault::get();
		return PageService::tokens_from_brand( is_array( $brand ) ? $brand : array() );
	}

	/**
	 * Title-cased token name.
	 *
	 * @param string $key Key.
	 */
	private static function label( string $key ): string {
		return ucwords( str_replace( '-', ' ', $key ) );
	}

	/**
	 * theme.json document from tokens.
	 *
	 * @param array<string,mixed> $tokens    Tokens.
	 * @param array<int,array>    $font_face Font faces per family (slug => faces).
	 * @return array<string,mixed>
	 */
	public static function theme_json( array $tokens, array $font_face = array() ): array {
		$palette = array();
		foreach ( (array) ( $tokens['color'] ?? array() ) as $k => $v ) {
			$palette[] = array(
				'slug'  => (string) $k,
				'name'  => self::label( (string) $k ),
				'color' => (string) $v,
			);
		}
		$families = array();
		foreach ( (array) ( $tokens['font'] ?? array() ) as $k => $v ) {
			$family = trim( str_replace( array( "'", '"' ), '', explode( ',', (string) $v )[0] ) );
			$entry  = array(
				'slug'       => (string) $k,
				'name'       => $family,
				'fontFamily' => "'" . $family . "', ui-sans-serif, system-ui, sans-serif",
			);
			if ( ! empty( $font_face[ $family ] ) ) {
				$entry['fontFace'] = $font_face[ $family ];
			}
			$families[] = $entry;
		}
		$sizes = array();
		foreach ( (array) ( $tokens['text'] ?? array() ) as $k => $v ) {
			$sizes[] = array(
				'slug' => (string) $k,
				'name' => strtoupper( (string) $k ),
				'size' => FlowRenderer::num( $v ) . 'px',
			);
		}
		$spacing = array();
		foreach ( (array) ( $tokens['space'] ?? array() ) as $k => $v ) {
			if ( 'none' === $k ) {
				continue;
			}
			$spacing[] = array(
				'slug' => (string) $k,
				'name' => strtoupper( (string) $k ),
				'size' => FlowRenderer::num( $v ) . 'px',
			);
		}
		$radius = FlowRenderer::num( $tokens['radius']['md'] ?? 10 ) . 'px';
		$c      = static fn( $slug ) => isset( $tokens['color'][ $slug ] ) ? "var(--wp--preset--color--$slug)" : null;
		return array(
			'$schema'       => 'https://schemas.wp.org/trunk/theme.json',
			'version'       => 3,
			'settings'      => array(
				'appearanceTools'               => true,
				'useRootPaddingAwareAlignments' => true,
				'layout'                        => array(
					'contentSize' => '760px',
					'wideSize'    => '1200px',
				),
				'color'                         => array(
					'defaultPalette'   => false,
					'defaultGradients' => false,
					'palette'          => $palette,
				),
				'typography'                    => array(
					'defaultFontSizes' => false,
					'fluid'            => true,
					'fontFamilies'     => $families,
					'fontSizes'        => $sizes,
				),
				'spacing'                       => array(
					'defaultSpacingSizes' => false,
					'spacingSizes'        => $spacing,
					'units'               => array( 'px', 'em', 'rem', '%', 'vw', 'vh' ),
				),
			),
			'styles'        => array_filter(
				array(
					'color'      => array_filter(
						array(
							'background' => $c( 'background' ),
							'text'       => $c( 'text' ),
						)
					),
					'typography' => array_filter(
						array(
							'fontFamily' => isset( $tokens['font']['body'] ) ? 'var(--wp--preset--font-family--body)' : null,
							'fontSize'   => isset( $tokens['text']['base'] ) ? 'var(--wp--preset--font-size--base)' : null,
							'lineHeight' => '1.6',
						)
					),
					'spacing'    => array(
						'padding' => array(
							'left'  => 'var(--wp--preset--spacing--md)',
							'right' => 'var(--wp--preset--spacing--md)',
						),
					),
					'elements'   => array(
						'heading' => array(
							'typography' => array_filter(
								array(
									'fontFamily' => isset( $tokens['font']['heading'] ) ? 'var(--wp--preset--font-family--heading)' : null,
									'fontWeight' => '700',
									'lineHeight' => '1.15',
								)
							),
						),
						'link'    => array( 'color' => array_filter( array( 'text' => $c( 'primary' ) ) ) ),
						'button'  => array(
							'color'  => array_filter(
								array(
									'background' => $c( 'primary' ),
									'text'       => $c( 'on-primary' ),
								)
							),
							'border' => array( 'radius' => $radius ),
						),
					),
				)
			),
			'templateParts' => array(
				array(
					'name'  => 'header',
					'area'  => 'header',
					'title' => __( 'Header', 'vastcr' ),
				),
				array(
					'name'  => 'footer',
					'area'  => 'footer',
					'title' => __( 'Footer', 'vastcr' ),
				),
			),
		);
	}

	/**
	 * Template part markup: a VASTCR project block, or a core fallback.
	 *
	 * @param string $area      header|footer.
	 * @param int    $project_id Project id (0 = core blocks).
	 */
	public static function part( string $area, int $project_id ): string {
		if ( $project_id && Project::is_document_post( $project_id ) ) {
			return '<!-- wp:vastcr/project {"id":' . $project_id . '} /-->' . "\n";
		}
		if ( 'header' === $area ) {
			return "<!-- wp:group {\"layout\":{\"type\":\"constrained\"}} -->\n<div class=\"wp-block-group\"><!-- wp:group {\"layout\":{\"type\":\"flex\",\"justifyContent\":\"space-between\",\"flexWrap\":\"wrap\"}} -->\n<div class=\"wp-block-group\"><!-- wp:site-title /-->\n\n<!-- wp:navigation /--></div>\n<!-- /wp:group --></div>\n<!-- /wp:group -->\n";
		}
		return "<!-- wp:group {\"layout\":{\"type\":\"constrained\"}} -->\n<div class=\"wp-block-group\"><!-- wp:group {\"layout\":{\"type\":\"flex\",\"justifyContent\":\"space-between\",\"flexWrap\":\"wrap\"}} -->\n<div class=\"wp-block-group\"><!-- wp:site-title {\"level\":0} /-->\n\n<!-- wp:paragraph -->\n<p>© " . esc_html( gmdate( 'Y' ) . ' ' . get_bloginfo( 'name' ) ) . "</p>\n<!-- /wp:paragraph --></div>\n<!-- /wp:group --></div>\n<!-- /wp:group -->\n";
	}

	/**
	 * Every file of the theme (path => contents). Only CSS/JSON/HTML/TXT and fonts.
	 *
	 * @param array<string,mixed> $o name, slug, description, headerId, footerId, tokensFrom.
	 * @return array<string,string>
	 */
	public static function files( array $o ): array {
		$name   = sanitize_text_field( (string) ( $o['name'] ?? get_bloginfo( 'name' ) . ' VASTCR' ) );
		$name   = '' !== $name ? $name : 'VASTCR Theme';
		$slug   = sanitize_title( (string) ( $o['slug'] ?? $name ) );
		$tokens = self::tokens( (int) ( $o['tokensFrom'] ?? 0 ) );

		// Bundle only the font files the tokens use (OFL-licensed, shipped with the plugin).
		$faces = array();
		$fonts = array();
		$used  = array_map( static fn( $v ) => trim( str_replace( array( "'", '"' ), '', explode( ',', (string) $v )[0] ) ), (array) ( $tokens['font'] ?? array() ) );
		foreach ( Assets::font_registry() as $f ) {
			if ( ! in_array( $f['family'], $used, true ) ) {
				continue;
			}
			foreach ( $f['faces'] as $face ) {
				$file = basename( (string) $face['file'] );
				$path = VASTCR_PATH . 'assets/fonts/' . $face['file'];
				if ( ! preg_match( '/\.woff2$/', $file ) || ! is_readable( $path ) ) {
					continue;
				}
				$fonts[ 'assets/fonts/' . $file ] = (string) file_get_contents( $path ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- local plugin font file.
				$faces[ $f['family'] ][]          = array(
					'fontFamily'  => $f['family'],
					'fontWeight'  => (string) $face['weight'],
					'fontStyle'   => (string) $face['style'],
					'fontDisplay' => 'swap',
					'src'         => array( 'file:./assets/fonts/' . $file ),
				);
			}
		}

		$header = '<!-- wp:template-part {"slug":"header","area":"header","tagName":"header"} /-->';
		$footer = '<!-- wp:template-part {"slug":"footer","area":"footer","tagName":"footer"} /-->';
		$main   = static fn( string $inner ) => "<!-- wp:group {\"tagName\":\"main\",\"layout\":{\"type\":\"constrained\"}} -->\n<main class=\"wp-block-group\">" . $inner . "</main>\n<!-- /wp:group -->";
		$query  = "<!-- wp:query {\"query\":{\"perPage\":10,\"inherit\":true}} -->\n<div class=\"wp-block-query\"><!-- wp:post-template -->\n<!-- wp:post-title {\"isLink\":true} /-->\n\n<!-- wp:post-excerpt /-->\n<!-- /wp:post-template -->\n\n<!-- wp:query-pagination -->\n<!-- wp:query-pagination-previous /-->\n\n<!-- wp:query-pagination-next /-->\n<!-- /wp:query-pagination --></div>\n<!-- /wp:query -->";
		$single = "<!-- wp:post-title {\"level\":1} /-->\n\n<!-- wp:post-content {\"layout\":{\"type\":\"constrained\"}} /-->";
		$wrap   = static fn( string $body ) => $header . "\n\n" . $body . "\n\n" . $footer . "\n";

		$style = "/*\nTheme Name: {$name}\nAuthor: " . sanitize_text_field( get_bloginfo( 'name' ) ) . "\nDescription: " . sanitize_text_field( (string) ( $o['description'] ?? 'A block theme generated by VASTCR from your design tokens.' ) ) . "\nVersion: 1.0.0\nRequires at least: 6.5\nTested up to: " . get_bloginfo( 'version' ) . "\nRequires PHP: 7.4\nLicense: GNU General Public License v2 or later\nLicense URI: https://www.gnu.org/licenses/gpl-2.0.html\nText Domain: {$slug}\n*/\n";

		$files = array(
			'style.css'                         => $style,
			'theme.json'                        => (string) wp_json_encode( self::theme_json( $tokens, $faces ), JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES ),
			'templates/index.html'              => $wrap( $main( $query ) ),
			'templates/archive.html'            => $wrap( $main( "<!-- wp:query-title {\"type\":\"archive\"} /-->\n\n" . $query ) ),
			'templates/search.html'             => $wrap( $main( "<!-- wp:query-title {\"type\":\"search\"} /-->\n\n" . $query ) ),
			'templates/single.html'             => $wrap( $main( $single ) ),
			'templates/page.html'               => $wrap( $main( $single ) ),
			'templates/single-vastcr_page.html' => $wrap( '<!-- wp:post-content {"align":"full","layout":{"type":"default"}} /-->' ),
			'templates/404.html'                => $wrap( $main( "<!-- wp:heading {\"level\":1} -->\n<h1 class=\"wp-block-heading\">Page not found</h1>\n<!-- /wp:heading -->\n\n<!-- wp:search {\"label\":\"Search\",\"buttonText\":\"Search\"} /-->" ) ),
			'parts/header.html'                 => self::part( 'header', (int) ( $o['headerId'] ?? 0 ) ),
			'parts/footer.html'                 => self::part( 'footer', (int) ( $o['footerId'] ?? 0 ) ),
			'readme.txt'                        => "=== {$name} ===\nRequires at least: 6.5\nRequires PHP: 7.4\nLicense: GPLv2 or later\n\nA block theme generated by VASTCR. Header and footer sections made in VASTCR render through the VASTCR plugin's block; without the plugin they render nothing and can be replaced in the Site Editor.\n\nBundled fonts are licensed under the SIL Open Font License.\n",
		);
		return array_merge( $files, $fonts );
	}

	/**
	 * Zip of the theme (base64 for the REST response). Built in a temporary file that is
	 * deleted immediately; nothing is written to wp-content/themes.
	 *
	 * @param array<string,mixed> $o Options.
	 * @return array{filename:string,base64:string,files:string[]}|WP_Error
	 */
	public static function zip( array $o ) {
		if ( ! class_exists( '\ZipArchive' ) ) {
			return new WP_Error( 'vastcr_no_zip', __( 'The PHP zip extension is not available on this server.', 'vastcr' ), array( 'status' => 500 ) );
		}
		$files = self::files( $o );
		$slug  = sanitize_title( (string) ( $o['slug'] ?? ( $o['name'] ?? 'vastcr-theme' ) ) );
		$slug  = '' !== $slug ? $slug : 'vastcr-theme';
		require_once ABSPATH . 'wp-admin/includes/file.php';
		$tmp = wp_tempnam( $slug . '.zip' );
		$zip = new \ZipArchive();
		if ( true !== $zip->open( $tmp, \ZipArchive::OVERWRITE ) ) {
			wp_delete_file( $tmp );
			return new WP_Error( 'vastcr_zip_failed', __( 'Could not build the theme zip.', 'vastcr' ), array( 'status' => 500 ) );
		}
		foreach ( $files as $path => $contents ) {
			$zip->addFromString( $slug . '/' . $path, $contents );
		}
		$zip->close();
		$data = (string) file_get_contents( $tmp ); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- our temp file.
		wp_delete_file( $tmp );
		return array(
			'filename' => $slug . '.zip',
			'base64'   => base64_encode( $data ), // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode -- binary download through JSON.
			'files'    => array_keys( $files ),
		);
	}

	/**
	 * Active theme status for the Studio theme screen.
	 *
	 * @return array<string,mixed>
	 */
	public static function status(): array {
		$theme = wp_get_theme();
		return array(
			'blockTheme' => wp_is_block_theme(),
			'name'       => $theme->get( 'Name' ),
			'stylesheet' => get_stylesheet(),
			'canInstall' => current_user_can( 'edit_theme_options' ),
			'backup'     => (bool) get_option( self::BACKUP_OPTION ),
		);
	}

	/**
	 * Applies tokens (user global styles) and header/footer parts to the active block
	 * theme, keeping a backup for revert. Database only.
	 *
	 * @param array<string,mixed> $o headerId, footerId, tokensFrom.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function install( array $o ) {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return new WP_Error( 'vastcr_forbidden', __( 'Your WordPress user cannot change the theme.', 'vastcr' ), array( 'status' => rest_authorization_required_code() ) );
		}
		if ( ! wp_is_block_theme() ) {
			return new WP_Error( 'vastcr_not_block_theme', __( 'The active theme is not a block theme. Download the VASTCR theme zip and activate it instead.', 'vastcr' ), array( 'status' => 400 ) );
		}
		$stylesheet = get_stylesheet();
		$backup     = array(
			'stylesheet' => $stylesheet,
			'styles'     => null,
			'parts'      => array(),
		);

		// Global styles (user origin) for the active theme.
		$gs_id = \WP_Theme_JSON_Resolver::get_user_global_styles_post_id();
		if ( $gs_id ) {
			$post                                  = get_post( $gs_id );
			$backup['styles']                      = $post ? $post->post_content : null;
			$current                               = $post ? json_decode( $post->post_content, true ) : array();
			$current                               = is_array( $current ) ? $current : array();
			$ours                                  = self::theme_json( self::tokens( (int) ( $o['tokensFrom'] ?? 0 ) ) );
			$merged                                = $current;
			$merged['version']                     = 3;
			$merged['isGlobalStylesUserThemeJSON'] = true;
			$merged['settings']['color']['palette']['custom']           = $ours['settings']['color']['palette'];
			$merged['settings']['typography']['fontFamilies']['custom'] = $ours['settings']['typography']['fontFamilies'];
			$merged['settings']['typography']['fontSizes']['custom']    = $ours['settings']['typography']['fontSizes'];
			$merged['styles'] = array_replace_recursive( (array) ( $current['styles'] ?? array() ), self::user_styles( $ours['styles'] ) );
			wp_update_post(
				array(
					'ID'           => $gs_id,
					'post_content' => wp_slash( (string) wp_json_encode( $merged ) ),
				)
			);
		}

		// Header and footer template parts as user customisations of the active theme.
		foreach ( array( 'header', 'footer' ) as $area ) {
			$pid = (int) ( $o[ $area . 'Id' ] ?? 0 );
			if ( ! $pid ) {
				continue;
			}
			$existing = get_posts(
				array(
					'post_type'      => 'wp_template_part',
					'name'           => $area,
					'post_status'    => array( 'publish', 'draft' ),
					'posts_per_page' => 1,
					'tax_query'      => array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_tax_query -- one template part lookup.
						array(
							'taxonomy' => 'wp_theme',
							'field'    => 'name',
							'terms'    => $stylesheet,
						),
					),
				)
			);
			$content  = self::part( $area, $pid );
			if ( $existing ) {
				$backup['parts'][ $area ] = array(
					'id'      => $existing[0]->ID,
					'content' => $existing[0]->post_content,
				);
				wp_update_post(
					array(
						'ID'           => $existing[0]->ID,
						'post_content' => wp_slash( $content ),
					)
				);
			} else {
				$id = wp_insert_post(
					array(
						'post_type'    => 'wp_template_part',
						'post_status'  => 'publish',
						'post_name'    => $area,
						'post_title'   => ucfirst( $area ),
						'post_content' => wp_slash( $content ),
					),
					true
				);
				if ( ! is_wp_error( $id ) ) {
					wp_set_post_terms( $id, array( $stylesheet ), 'wp_theme' );
					wp_set_post_terms( $id, array( $area ), 'wp_template_part_area' );
					$backup['parts'][ $area ] = array(
						'id'      => $id,
						'content' => null,
					);
				}
			}
		}
		update_option( self::BACKUP_OPTION, $backup, false );
		if ( class_exists( '\WP_Theme_JSON_Resolver' ) ) {
			\WP_Theme_JSON_Resolver::clean_cached_data();
		}
		return self::status();
	}

	/**
	 * theme.json styles with preset references written the way user global styles store them.
	 *
	 * @param array<string,mixed> $styles Styles.
	 * @return array<string,mixed>
	 */
	private static function user_styles( array $styles ): array {
		$json = (string) wp_json_encode( $styles );
		$json = (string) preg_replace( '/var\(--wp--preset--([a-z-]+?)--([a-z0-9-]+)\)/', 'var:preset|$1|$2', $json );
		$out  = json_decode( $json, true );
		return is_array( $out ) ? $out : array();
	}

	/**
	 * Restores what install() replaced.
	 *
	 * @return array<string,mixed>|WP_Error
	 */
	public static function revert() {
		if ( ! current_user_can( 'edit_theme_options' ) ) {
			return new WP_Error( 'vastcr_forbidden', __( 'Your WordPress user cannot change the theme.', 'vastcr' ), array( 'status' => rest_authorization_required_code() ) );
		}
		$b = get_option( self::BACKUP_OPTION );
		if ( ! is_array( $b ) ) {
			return self::status();
		}
		if ( null !== $b['styles'] && get_stylesheet() === $b['stylesheet'] ) {
			$gs_id = \WP_Theme_JSON_Resolver::get_user_global_styles_post_id();
			if ( $gs_id ) {
				wp_update_post(
					array(
						'ID'           => $gs_id,
						'post_content' => wp_slash( (string) $b['styles'] ),
					)
				);
			}
		}
		foreach ( (array) $b['parts'] as $part ) {
			if ( null === $part['content'] ) {
				wp_delete_post( (int) $part['id'], true );
			} else {
				wp_update_post(
					array(
						'ID'           => (int) $part['id'],
						'post_content' => wp_slash( (string) $part['content'] ),
					)
				);
			}
		}
		delete_option( self::BACKUP_OPTION );
		if ( class_exists( '\WP_Theme_JSON_Resolver' ) ) {
			\WP_Theme_JSON_Resolver::clean_cached_data();
		}
		return self::status();
	}
}
