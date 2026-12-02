<?php
/**
 * Server-side renderer for VASTCR projects.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Models\Project;
use Vastcr\Repositories\DocumentRepository;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Renders a project document to semantic HTML + scoped CSS. Mirrors Studio's
 * StageView (src/studio/editor/StageView.tsx) and src/shared/layout.ts: positions are
 * container-query width units (cqw) of .vx-root, so one artboard scales fluidly, and
 * responsive artboards switch with @container queries. Content is visible without
 * JavaScript; the player only adds motion.
 */
class Renderer {

	/**
	 * Current document.
	 *
	 * @var array<string,mixed>
	 */
	private array $doc;

	/**
	 * Scope class.
	 *
	 * @var string
	 */
	private string $scope;

	/**
	 * Base artboard.
	 *
	 * @var array<string,mixed>
	 */
	private array $base;

	/**
	 * Font families used.
	 *
	 * @var array<string,bool>
	 */
	private array $fonts = array();

	/**
	 * Whether an LCP image was already emitted.
	 *
	 * @var bool
	 */
	private bool $lcp_done = false;

	/**
	 * Font registry (family => category).
	 *
	 * @var array<string,string>|null
	 */
	private static ?array $font_categories = null;

	/**
	 * Flow (page section) renderer.
	 *
	 * @var FlowRenderer
	 */
	private FlowRenderer $flow;

	/**
	 * Extra attributes on the root element (experiments).
	 *
	 * @var array<string,string>
	 */
	private array $root_attrs = array();

	/**
	 * Project ids being rendered (guards embed recursion).
	 *
	 * @var array<int,bool>
	 */
	private static array $rendering = array();

	/**
	 * Renders a published project (or the draft when $preview is true and the user can edit it).
	 *
	 * @param int  $project_id Project ID.
	 * @param bool $preview    Render the current draft.
	 */
	public static function render_project( int $project_id, bool $preview = false, ?array $doc_override = null, array $ctx = array() ): string {
		if ( isset( self::$rendering[ $project_id ] ) || count( self::$rendering ) > 3 ) {
			return ''; // A project cannot embed itself (directly or through another embed).
		}
		$doc = $doc_override;
		if ( null !== $doc ) {
			$renderer                       = new self( $doc, 'vx-p' . $project_id, array_merge( array( 'pageId' => $project_id ), $ctx ) );
			self::$rendering[ $project_id ] = true;
			Assets::enqueue_frontend( array_keys( $renderer->collect_fonts() ) );
			$html = $renderer->render();
			unset( self::$rendering[ $project_id ] );
			return $html;
		}
		if ( $preview && current_user_can( 'edit_post', $project_id ) ) {
			$row = DocumentRepository::get( $project_id );
			$doc = $row['doc'] ?? null;
		} else {
			$doc = DocumentRepository::get_published( $project_id );
		}
		if ( ! is_array( $doc ) || empty( $doc['scenes'] ) ) {
			return '';
		}
		$renderer                       = new self( $doc, 'vx-p' . $project_id, array_merge( array( 'pageId' => $project_id ), $ctx ) );
		self::$rendering[ $project_id ] = true;
		Assets::enqueue_frontend( array_keys( $renderer->collect_fonts() ) );
		$html = $renderer->render();
		unset( self::$rendering[ $project_id ] );
		return $html;
	}

	/**
	 * Constructor.
	 *
	 * @param array<string,mixed> $doc   Document.
	 * @param string              $scope Unique scope class.
	 * @param array<string,mixed> $ctx   Flow context (pageId, pageProductId, page; see FlowRenderer).
	 */
	public function __construct( array $doc, string $scope, array $ctx = array() ) {
		$this->doc        = $doc;
		$this->scope      = sanitize_html_class( $scope );
		$this->base       = $doc['artboards'][0];
		$this->root_attrs = (array) ( $ctx['rootAttrs'] ?? array() );
		$this->flow       = new FlowRenderer(
			$doc,
			array_merge(
				array(
					'scope'      => $this->scope,
					'live'       => true,
					'formAction' => rest_url( 'vastcr/v1/forms' ),
					'site'       => array(
						'name'    => get_bloginfo( 'name' ),
						'tagline' => get_bloginfo( 'description' ),
						'url'     => home_url( '/' ),
						'logo'    => (string) wp_get_attachment_image_url( (int) get_theme_mod( 'custom_logo' ), 'full' ),
					),
					'embed'      => static fn( int $id ) => Project::POST_TYPE === get_post_type( $id ) ? self::render_project( $id ) : null,
				),
				$ctx
			)
		);
	}

	/**
	 * Font families referenced by the document.
	 *
	 * @return array<string,bool>
	 */
	public function collect_fonts(): array {
		$walk = function ( array $layers ) use ( &$walk ) {
			foreach ( $layers as $l ) {
				$family = $l['style']['fontFamily'] ?? null;
				if ( is_string( $family ) ) {
					$this->fonts[ $family ] = true;
				}
				if ( in_array( $l['type'], array( 'button', 'product-card' ), true ) && empty( $family ) ) {
					$this->fonts['Inter'] = true;
				}
				if ( 'group' === $l['type'] ) {
					$walk( $l['children'] ?? array() );
				}
			}
		};
		foreach ( $this->doc['scenes'] as $scene ) {
			$walk( $scene['layers'] ?? array() );
		}
		foreach ( FlowRenderer::fonts( $this->doc ) as $family ) {
			$this->fonts[ $family ] = true;
		}
		return $this->fonts;
	}

	/**
	 * Full markup.
	 */
	public function render(): string {
		$pres      = (string) ( $this->doc['settings']['presentation'] ?? 'scroll' );
		$max_width = (int) ( $this->doc['settings']['maxWidth'] ?? 0 );
		$scenes    = $this->doc['scenes'];
		if ( 'single' === $pres ) {
			$scenes = array( $scenes[0] );
		}

		$css   = $this->css( $scenes );
		$style = $max_width > 0 ? ' style="max-width:' . (int) $max_width . 'px"' : '';
		$label = (string) ( $this->doc['meta']['title'] ?? '' );

		$has_flow = (bool) array_filter( $scenes, static fn( $sc ) => 'flow' === ( $sc['layout'] ?? '' ) );
		$html     = '<div class="vx-root vx-pres-' . esc_attr( $pres ) . ( $has_flow ? ' vx-page' : '' ) . ' ' . esc_attr( $this->scope ) . '"' . $style . ' data-vx-root';
		foreach ( $this->root_attrs as $k => $v ) {
			$html .= ' ' . sanitize_key( $k ) . '="' . ( 'data-vx-beacon' === $k ? esc_url( $v ) : esc_attr( $v ) ) . '"';
		}
		$html       .= '>';
		$html       .= '<style>' . $css . '</style>'; // CSS is generated from validated numbers/colours only.
		$is_carousel = in_array( $pres, array( 'slider', 'video' ), true );
		if ( $is_carousel ) {
			$html .= '<div class="vx-slides" role="region" aria-roledescription="carousel" aria-label="' . esc_attr( $label ) . '">';
		}
		foreach ( $scenes as $i => $scene ) {
			$html .= $this->scene( $scene, $i, $is_carousel );
		}
		if ( $is_carousel ) {
			$html .= '</div>';
			if ( 'slider' === $pres && ! empty( $this->doc['settings']['controls'] ) && count( $scenes ) > 1 ) {
				$html .= $this->slider_controls( count( $scenes ) );
			}
		}
		$html .= '<script type="application/json" class="vx-data">' . wp_json_encode( $this->motion_payload( $scenes ), JSON_HEX_TAG | JSON_HEX_AMP ) . '</script>';
		$html .= '</div>';
		return $html;
	}

	/* ───────────────────────── CSS ───────────────────────── */

	/**
	 * cqw value relative to an artboard width.
	 *
	 * @param float $px    Pixels.
	 * @param float $width Artboard width.
	 */
	private static function cq( float $px, float $width ): string {
		return round( $px / $width * 100, 4 ) . 'cqw';
	}

	/**
	 * Resolved frame on an artboard (mirrors engine resolveFrame).
	 *
	 * @param array<string,mixed> $layer Layer.
	 * @param array<string,mixed> $ab    Artboard.
	 * @return array<string,float>
	 */
	private function frame( array $layer, array $ab ): array {
		$f = $layer['frame'];
		$o = $layer['overrides'][ $ab['id'] ] ?? array();
		unset( $o['fontSize'] );
		if ( $ab['id'] !== $this->base['id'] ) {
			$k = $ab['width'] / $this->base['width'];
			$f = array_merge(
				$f,
				array(
					'x' => $f['x'] * $k,
					'y' => $f['y'] * $k,
					'w' => $f['w'] * $k,
					'h' => $f['h'] * $k,
				)
			);
		}
		return array_merge(
			array(
				'rotation' => 0,
				'opacity'  => 1,
			),
			$f,
			$o
		);
	}

	/**
	 * Font size on an artboard (mirrors engine resolveFontSize).
	 *
	 * @param array<string,mixed> $layer Layer.
	 * @param float               $size  Base size.
	 * @param array<string,mixed> $ab    Artboard.
	 */
	private function font_size( array $layer, float $size, array $ab ): float {
		if ( isset( $layer['overrides'][ $ab['id'] ]['fontSize'] ) ) {
			return (float) $layer['overrides'][ $ab['id'] ]['fontSize'];
		}
		return $ab['id'] === $this->base['id'] ? $size : $size * ( $ab['width'] / $this->base['width'] );
	}

	/**
	 * Scene height on an artboard.
	 *
	 * @param array<string,mixed> $scene Scene.
	 * @param array<string,mixed> $ab    Artboard.
	 */
	private static function scene_height( array $scene, array $ab ): float {
		return (float) ( $scene['heights'][ $ab['id'] ] ?? $ab['height'] );
	}

	/**
	 * Scoped CSS rules for one artboard.
	 *
	 * @param array<int,array<string,mixed>> $scenes Scenes.
	 * @param array<string,mixed>            $ab     Artboard.
	 */
	private function artboard_rules( array $scenes, array $ab ): string {
		$s   = '.' . $this->scope;
		$w   = (float) $ab['width'];
		$css = '';
		foreach ( $scenes as $scene ) {
			if ( 'flow' === ( $scene['layout'] ?? '' ) ) {
				continue;
			}
			$css .= "$s .vx-s-{$scene['id']}{height:" . self::cq( self::scene_height( $scene, $ab ), $w ) . '}';
			$walk = function ( array $layers ) use ( &$walk, &$css, $s, $ab, $w ) {
				foreach ( $layers as $l ) {
					$f      = $this->frame( $l, $ab );
					$hidden = ! empty( $l['hidden'] ) || in_array( $ab['id'], (array) ( $l['hiddenOn'] ?? array() ), true );
					$rule   = $hidden ? 'display:none' : 'display:block;left:' . self::cq( $f['x'], $w ) . ';top:' . self::cq( $f['y'], $w ) . ';width:' . self::cq( $f['w'], $w ) . ';height:' . self::cq( $f['h'], $w ) . ';transform:' . ( $f['rotation'] ? 'rotate(' . round( $f['rotation'], 2 ) . 'deg)' : 'none' ) . ';opacity:' . (float) $f['opacity'];
					$css   .= "$s .vx-l-{$l['id']}{{$rule}}";
					$fs     = null;
					if ( 'text' === $l['type'] ) {
						$fs = (float) $l['style']['fontSize'];
					} elseif ( in_array( $l['type'], array( 'button', 'product-card' ), true ) ) {
						$fs = (float) ( $l['style']['fontSize'] ?? 18 );
					}
					if ( null !== $fs ) {
						$css .= "$s .vx-l-{$l['id']} .vx-fs{font-size:" . self::cq( $this->font_size( $l, $fs, $ab ), $w ) . '}';
					}
					if ( 'group' === $l['type'] ) {
						$walk( $l['children'] ?? array() );
					}
				}
			};
			$walk( $scene['layers'] ?? array() );
		}
		return $css;
	}

	/**
	 * Base rules + container queries for responsive artboards.
	 *
	 * @param array<int,array<string,mixed>> $scenes Scenes.
	 */
	private function css( array $scenes ): string {
		$css        = $this->artboard_rules( $scenes, $this->base );
		$responsive = array_filter( array_slice( $this->doc['artboards'], 1 ), static fn( $a ) => ! empty( $a['maxContainerWidth'] ) );
		usort( $responsive, static fn( $a, $b ) => $b['maxContainerWidth'] <=> $a['maxContainerWidth'] );
		foreach ( $responsive as $ab ) {
			$css .= '@container vx (max-width:' . (int) $ab['maxContainerWidth'] . 'px){' . $this->artboard_rules( $scenes, $ab ) . '}';
		}
		$bg = $this->doc['settings']['pageBackground'] ?? null;
		if ( is_string( $bg ) ) {
			$css .= '.' . $this->scope . '{background:' . $this->color( $bg ) . '}';
		}
		return $css . $this->flow->css( $scenes );
	}

	/**
	 * Validated colour (schema guarantees the format; re-check defensively).
	 *
	 * @param string $c Colour.
	 */
	private function color( string $c ): string {
		return preg_match( '/^(#[0-9a-fA-F]{3,8}|transparent|currentColor|var\(--vx-[a-z0-9-]+\))$/', $c ) ? $c : 'transparent';
	}

	/**
	 * Fill → CSS declarations.
	 *
	 * @param array<string,mixed>|null $fill Fill.
	 */
	private function fill_css( ?array $fill ): string {
		if ( ! $fill || 'none' === ( $fill['type'] ?? 'none' ) ) {
			return '';
		}
		switch ( $fill['type'] ) {
			case 'solid':
				return 'background:' . $this->color( $fill['color'] ) . ';';
			case 'gradient':
				$stops = implode( ', ', array_map( fn( $st ) => $this->color( $st['color'] ) . ' ' . round( $st['at'] * 100, 2 ) . '%', $fill['stops'] ) );
				return 'background:' . ( 'radial' === $fill['kind'] ? "radial-gradient(circle at center, $stops)" : 'linear-gradient(' . (float) $fill['angle'] . "deg, $stops)" ) . ';';
			case 'image':
				$src = $this->asset_src( $fill['assetId'] );
				if ( ! $src ) {
					return '';
				}
				$overlay = isset( $fill['overlay'] ) ? 'linear-gradient(' . $this->color( $fill['overlay'] ) . ', ' . $this->color( $fill['overlay'] ) . '), ' : '';
				return 'background-image:' . $overlay . 'url("' . esc_url( $src ) . '");background-size:' . ( 'contain' === ( $fill['fit'] ?? 'cover' ) ? 'contain' : 'cover' ) . ';background-position:' . round( ( $fill['focalX'] ?? 0.5 ) * 100, 2 ) . '% ' . round( ( $fill['focalY'] ?? 0.5 ) * 100, 2 ) . '%;background-repeat:no-repeat;';
		}
		return '';
	}

	/**
	 * Text style declarations (font-size is set per artboard on .vx-fs).
	 *
	 * @param array<string,mixed> $style Style.
	 */
	private function text_css( array $style ): string {
		$family                 = (string) ( $style['fontFamily'] ?? 'Inter' );
		$this->fonts[ $family ] = true;
		$cat                    = self::font_category( $family );
		$stack                  = "'" . str_replace( array( "'", '"', ';', '<', '>' ), '', $family ) . "', " . ( 'sans' === $cat ? "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', sans-serif" : "ui-serif, Georgia, 'Times New Roman', serif" );
		return 'font-family:' . $stack . ';font-weight:' . (int) ( $style['fontWeight'] ?? 400 ) . ';line-height:' . (float) ( $style['lineHeight'] ?? 1.2 ) . ';letter-spacing:' . round( (float) ( $style['letterSpacing'] ?? 0 ), 3 ) . 'em;color:' . $this->color( (string) ( $style['color'] ?? '#111111' ) ) . ';text-align:' . esc_attr( (string) ( $style['align'] ?? 'left' ) ) . ';text-transform:' . esc_attr( (string) ( $style['transform'] ?? 'none' ) ) . ';font-style:' . ( ! empty( $style['italic'] ) ? 'italic' : 'normal' ) . ';';
	}

	/**
	 * Font category from the bundled registry.
	 *
	 * @param string $family Family.
	 */
	private static function font_category( string $family ): string {
		if ( null === self::$font_categories ) {
			self::$font_categories = array();
			foreach ( Assets::font_registry() as $f ) {
				self::$font_categories[ $f['family'] ] = $f['category'];
			}
		}
		return self::$font_categories[ $family ] ?? 'sans';
	}

	/* ───────────────────────── Markup ───────────────────────── */

	/**
	 * One scene.
	 *
	 * @param array<string,mixed> $scene       Scene.
	 * @param int                 $index       Index.
	 * @param bool                $is_carousel Slider/video.
	 */
	private function scene( array $scene, int $index, bool $is_carousel ): string {
		if ( 'flow' === ( $scene['layout'] ?? '' ) ) {
			return $this->flow->section( $scene );
		}
		$label = isset( $scene['label'] ) ? (string) $scene['label'] : (string) $scene['name'];
		$attrs = 'class="vx-stage vx-s-' . esc_attr( $scene['id'] ) . '" data-scene="' . esc_attr( $scene['id'] ) . '"';
		if ( $is_carousel ) {
			$attrs .= ' role="group" aria-roledescription="slide" aria-label="' . esc_attr( ( $index + 1 ) . ' / ' . count( $this->doc['scenes'] ) ) . '"' . ( $index > 0 ? ' aria-hidden="true" inert' : ' data-active' );
		} else {
			$attrs .= ' aria-label="' . esc_attr( $label ) . '"';
		}
		$tag   = $is_carousel ? 'div' : 'section';
		$html  = "<$tag $attrs>";
		$bg    = $scene['background'] ?? array( 'type' => 'none' );
		$html .= '<div class="vx-bg" style="' . esc_attr( $this->fill_css( $bg ) ) . '" aria-hidden="true">';
		$src   = 'video' === ( $bg['type'] ?? '' ) ? $this->asset_src( $bg['assetId'] ) : null;
		if ( $src ) {
			$poster = isset( $bg['posterAssetId'] ) ? $this->asset_src( $bg['posterAssetId'] ) : null;
			$html  .= '<video src="' . esc_url( $src ) . '" muted loop playsinline autoplay preload="metadata"' . ( $poster ? ' poster="' . esc_url( $poster ) . '"' : '' ) . '></video>';
		}
		$html .= '</div>';
		foreach ( $scene['layers'] ?? array() as $layer ) {
			$html .= $this->layer( $layer );
		}
		return $html . "</$tag>";
	}

	/**
	 * One layer wrapper (+ content).
	 *
	 * @param array<string,mixed> $l Layer.
	 */
	private function layer( array $l ): string {
		$classes = 'vx-layer vx-t-' . sanitize_html_class( $l['type'] ) . ' vx-l-' . sanitize_html_class( $l['id'] );
		foreach ( (array) ( $l['animations'] ?? array() ) as $a ) {
			if ( 'in' === $a['kind'] ) {
				$classes .= ' vx-has-in';
				break;
			}
		}
		$style = '';
		if ( ! empty( $l['blendMode'] ) && 'normal' !== $l['blendMode'] ) {
			$style .= 'mix-blend-mode:' . esc_attr( $l['blendMode'] ) . ';';
		}
		$bw    = (float) $this->base['width'];
		$inner = '';
		if ( ! empty( $l['radius'] ) ) {
			$inner .= 'border-radius:' . self::cq( (float) $l['radius'], $bw ) . ';overflow:hidden;';
		}
		if ( ! empty( $l['shadow'] ) ) {
			$sh     = $l['shadow'];
			$inner .= 'box-shadow:' . self::cq( (float) $sh['x'], $bw ) . ' ' . self::cq( (float) $sh['y'], $bw ) . ' ' . self::cq( (float) $sh['blur'], $bw ) . ' ' . self::cq( (float) ( $sh['spread'] ?? 0 ), $bw ) . ' ' . $this->color( $sh['color'] ) . ';';
		}
		$decor = ! empty( $l['a11y']['decorative'] ) ? ' aria-hidden="true"' : '';
		$html  = '<div class="' . esc_attr( $classes ) . '" data-layer="' . esc_attr( $l['id'] ) . '"' . ( $style ? ' style="' . esc_attr( $style ) . '"' : '' ) . $decor . '>';
		$html .= '<div class="vx-a"' . ( $inner ? ' style="' . esc_attr( $inner ) . '"' : '' ) . '>' . $this->content( $l ) . '</div>';
		if ( ! empty( $l['link']['href'] ) ) {
			$label = $l['a11y']['label'] ?? $l['name'];
			$html .= '<a class="vx-link" href="' . esc_url( $l['link']['href'] ) . '"' . ( ! empty( $l['link']['newTab'] ) ? ' target="_blank" rel="noopener"' : '' ) . ' aria-label="' . esc_attr( (string) $label ) . '"></a>';
		}
		return $html . '</div>';
	}

	/**
	 * Asset URL.
	 *
	 * @param string $id Asset id.
	 */
	private function asset_src( string $id ): ?string {
		$a = $this->doc['assets'][ $id ] ?? null;
		return $a ? (string) $a['src'] : null;
	}

	/**
	 * Layer content by type.
	 *
	 * @param array<string,mixed> $l Layer.
	 */
	private function content( array $l ): string {
		$bw = (float) $this->base['width'];
		switch ( $l['type'] ) {
			case 'text':
				$tag   = in_array( $l['tag'] ?? 'p', array( 'h1', 'h2', 'h3', 'h4', 'p', 'span', 'blockquote' ), true ) ? $l['tag'] : 'p';
				$style = $this->text_css( $l['style'] ) . $this->fill_css( $l['background'] ?? null ) . ( ! empty( $l['padding'] ) ? 'padding:' . self::cq( (float) $l['padding'], $bw ) . ';' : '' );
				$out   = '<' . $tag . ' class="vx-text vx-fs" data-valign="' . esc_attr( $l['style']['verticalAlign'] ?? 'top' ) . '" style="' . esc_attr( $style ) . '">';
				foreach ( $l['paragraphs'] as $p ) {
					$out .= '<span>';
					foreach ( $p['runs'] as $r ) {
						$rs = '';
						if ( ! empty( $r['bold'] ) ) {
							$rs .= 'font-weight:700;';
						}
						if ( ! empty( $r['italic'] ) ) {
							$rs .= 'font-style:italic;';
						}
						if ( ! empty( $r['underline'] ) ) {
							$rs .= 'text-decoration:underline;';
						}
						if ( ! empty( $r['color'] ) ) {
							$rs .= 'color:' . $this->color( $r['color'] ) . ';';
						}
						$txt  = esc_html( (string) $r['text'] );
						$txt  = $rs ? '<span style="' . esc_attr( $rs ) . '">' . $txt . '</span>' : $txt;
						$out .= ! empty( $r['href'] ) ? '<a href="' . esc_url( $r['href'] ) . '">' . $txt . '</a>' : $txt;
					}
					$out .= '</span>';
				}
				return $out . '</' . $tag . '>';

			case 'image':
				return $this->img( $l['assetId'], (string) ( $l['alt'] ?? '' ), 'vx-img', 'object-fit:' . ( 'contain' === $l['fit'] ? 'contain' : 'cover' ) . ';object-position:' . round( $l['focalX'] * 100, 2 ) . '% ' . round( $l['focalY'] * 100, 2 ) . '%;' . $this->filter_css( $l['filter'] ?? null ), ! empty( $l['a11y']['decorative'] ) );

			case 'video':
				$src = $this->asset_src( $l['assetId'] );
				if ( ! $src ) {
					return '';
				}
				$poster = isset( $l['posterAssetId'] ) ? $this->asset_src( $l['posterAssetId'] ) : null;
				return '<video class="vx-video" src="' . esc_url( $src ) . '"' . ( ! empty( $l['muted'] ) ? ' muted' : '' ) . ( ! empty( $l['loop'] ) ? ' loop' : '' ) . ( ! empty( $l['autoplay'] ) ? ' autoplay' : '' ) . ( ! empty( $l['controls'] ) ? ' controls' : '' ) . ' playsinline preload="metadata"' . ( $poster ? ' poster="' . esc_url( $poster ) . '"' : '' ) . ' style="object-fit:' . ( 'contain' === $l['fit'] ? 'contain' : 'cover' ) . '"></video>';

			case 'shape':
				$fill   = $l['fill'];
				$stroke = $l['stroke'] ?? null;
				if ( 'rect' === $l['shape'] || ( 'ellipse' === $l['shape'] && 'solid' !== $fill['type'] ) ) {
					$st = $this->fill_css( $fill ) . ( 'ellipse' === $l['shape'] ? 'border-radius:50%;' : '' ) . ( $stroke ? 'box-shadow:inset 0 0 0 ' . self::cq( (float) $stroke['width'], $bw ) . ' ' . $this->color( $stroke['color'] ) . ';' : '' );
					return '<div class="vx-shape" style="' . esc_attr( $st ) . '"></div>';
				}
				$color = 'solid' === $fill['type'] ? $this->color( $fill['color'] ) : 'none';
				$sc    = $stroke ? $this->color( $stroke['color'] ) : 'none';
				$sw    = $stroke ? (float) $stroke['width'] : 0;
				$svg   = '<svg class="vx-shape" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">';
				if ( 'ellipse' === $l['shape'] ) {
					$svg .= '<ellipse cx="50" cy="50" rx="50" ry="50" fill="' . esc_attr( $color ) . '" stroke="' . esc_attr( $sc ) . '" stroke-width="' . $sw . '" vector-effect="non-scaling-stroke"/>';
				} elseif ( 'line' === $l['shape'] ) {
					$svg .= '<line x1="0" y1="50" x2="100" y2="50" stroke="' . esc_attr( $stroke ? $sc : $color ) . '" stroke-width="' . ( $stroke ? $sw : 2 ) . '" vector-effect="non-scaling-stroke"/>';
				} else {
					$svg .= '<path d="' . esc_attr( (string) ( $l['path'] ?? '' ) ) . '" fill="' . esc_attr( $color ) . '" stroke="' . esc_attr( $sc ) . '" stroke-width="' . $sw . '" vector-effect="non-scaling-stroke"/>';
				}
				return $svg . '</svg>';

			case 'button':
				$variant = $l['variant'] ?? 'solid';
				$bg      = $this->color( $l['background'] );
				$fg      = $this->color( $l['color'] );
				$st      = $this->text_css( array_merge( array( 'fontWeight' => 600 ), (array) ( $l['style'] ?? array() ) ) );
				$st     .= 'solid' === $variant ? "color:$fg;background:$bg;" : "color:$bg;background:transparent;";
				if ( 'outline' === $variant ) {
					$st .= 'box-shadow:inset 0 0 0 max(1px, ' . self::cq( 1.5, $bw ) . ") $bg;";
				}
				if ( 'link' === $variant ) {
					$st .= 'text-decoration:underline;';
				}
				$st .= 'border-radius:inherit;';
				return '<a class="vx-btn vx-fs" href="' . esc_url( $l['href'] ) . '"' . ( ! empty( $l['newTab'] ) ? ' target="_blank" rel="noopener"' : '' ) . ' style="' . esc_attr( $st ) . '">' . esc_html( $l['label'] ) . '</a>';

			case 'hotspot':
				$product = $this->product( $l['product'] ?? null );
				$href    = $product['url'] ?? ( $l['href'] ?? null );
				$title   = $product['title'] ?? ( $l['label'] ?? '' );
				$price   = $product['price'] ?? null;
				$tip     = '<span class="vx-hotspot__tip" role="tooltip"><b>' . esc_html( (string) $title ) . '</b>' . ( $price ? esc_html( $price ) : '' ) . '</span>';
				$dot     = '<span class="vx-hotspot__dot" style="background:' . esc_attr( $this->color( $l['dotColor'] ) ) . '"></span>';
				$aria    = esc_attr( trim( $title . ( $price ? ', ' . $price : '' ) ) );
				return $href ? '<a class="vx-hotspot" href="' . esc_url( $href ) . '" aria-label="' . $aria . '">' . $dot . $tip . '</a>' : '<span class="vx-hotspot" tabindex="0" aria-label="' . $aria . '">' . $dot . $tip . '</span>';

			case 'product-card':
				$p     = $this->product( $l['product'] );
				$show  = $l['show'];
				$theme = $l['theme'];
				$st    = $this->text_css( (array) ( $l['style'] ?? array() ) ) . 'background:' . $this->color( $theme['background'] ) . ';color:' . $this->color( $theme['color'] ) . ';';
				$out   = '<a class="vx-card vx-fs" href="' . esc_url( $p['url'] ?? '#' ) . '" style="' . esc_attr( $st ) . '">';
				if ( ! empty( $show['image'] ) ) {
					$out .= '<span class="vx-card__img">' . ( $p['image_html'] ?? '' ) . '</span>';
				}
				$out .= '<span class="vx-card__body">';
				if ( ! empty( $show['title'] ) ) {
					$out .= '<span class="vx-card__title">' . esc_html( (string) ( $p['title'] ?? '' ) ) . '</span>';
				}
				if ( ! empty( $show['price'] ) && ! empty( $p['price'] ) ) {
					$out .= '<span class="vx-card__price">' . ( ! empty( $p['regularPrice'] ) ? '<del>' . esc_html( $p['regularPrice'] ) . '</del>' : '' ) . esc_html( $p['price'] ) . '</span>';
				}
				if ( ! empty( $show['button'] ) ) {
					$out .= '<span class="vx-card__cta" style="color:' . esc_attr( $this->color( $theme['accent'] ) ) . '">' . esc_html( $l['buttonLabel'] ) . '</span>';
				}
				return $out . '</span></a>';

			case 'gallery':
				$out = '<div class="vx-gallery" data-layout="' . esc_attr( $l['layout'] ) . '" style="' . ( 'strip' === $l['layout'] ? '' : 'grid-template-columns:repeat(' . (int) $l['columns'] . ',1fr);' ) . 'gap:' . self::cq( (float) $l['gap'], $bw ) . '">';
				foreach ( $l['assetIds'] as $id ) {
					$out .= $this->img( $id, '', '', '', false );
				}
				return $out . '</div>';

			case 'group':
				$out = '<div class="vx-group"' . ( ! empty( $l['clip'] ) ? ' data-clip="true"' : '' ) . '>';
				foreach ( $l['children'] ?? array() as $child ) {
					$out .= $this->layer( $child );
				}
				return $out . '</div>';
		}
		return '';
	}

	/**
	 * Image filter CSS.
	 *
	 * @param array<string,float>|null $f Filter.
	 */
	private function filter_css( ?array $f ): string {
		if ( ! $f ) {
			return '';
		}
		return 'filter:brightness(' . (float) $f['brightness'] . ') contrast(' . (float) $f['contrast'] . ') saturate(' . (float) $f['saturate'] . ') grayscale(' . (float) $f['grayscale'] . ')' . ( ! empty( $f['blur'] ) ? ' blur(' . self::cq( (float) $f['blur'], (float) $this->base['width'] ) . ')' : '' ) . ';';
	}

	/**
	 * Responsive <img>. Uses WordPress srcset when the asset is a local attachment.
	 * The first image of the project gets fetchpriority=high (LCP); others lazy-load.
	 *
	 * @param string $asset_id   Asset id.
	 * @param string $alt        Alt text override.
	 * @param string $class_name Class.
	 * @param string $style      Inline style.
	 * @param bool   $decorative Decorative image.
	 */
	private function img( string $asset_id, string $alt, string $class_name, string $style, bool $decorative ): string {
		$a = $this->doc['assets'][ $asset_id ] ?? null;
		if ( ! $a ) {
			return '';
		}
		$alt            = $decorative ? '' : ( '' !== $alt ? $alt : (string) ( $a['alt'] ?? '' ) );
		$loading        = $this->lcp_done ? ' loading="lazy" decoding="async"' : ' fetchpriority="high" decoding="async"';
		$this->lcp_done = true;
		$srcset         = '';
		if ( ! empty( $a['wpId'] ) && wp_attachment_is_image( (int) $a['wpId'] ) ) {
			$set = wp_get_attachment_image_srcset( (int) $a['wpId'], 'full' );
			if ( $set ) {
				$srcset = ' srcset="' . esc_attr( $set ) . '" sizes="(max-width: 600px) 100vw, 60vw"';
			}
		}
		$dims = ! empty( $a['width'] ) && ! empty( $a['height'] ) ? ' width="' . (int) $a['width'] . '" height="' . (int) $a['height'] . '"' : '';
		return '<img' . ( $class_name ? ' class="' . esc_attr( $class_name ) . '"' : '' ) . ' src="' . esc_url( $a['src'] ) . '"' . $srcset . $dims . ' alt="' . esc_attr( $alt ) . '"' . $loading . ( $style ? ' style="' . esc_attr( $style ) . '"' : '' ) . '>';
	}

	/**
	 * Live product data (falls back to the stored snapshot).
	 *
	 * @param array<string,mixed>|null $ref Product reference.
	 * @return array<string,mixed>
	 */
	private function product( ?array $ref ): array {
		if ( ! $ref ) {
			return array();
		}
		$live = WooCatalog::get( (int) $ref['productId'] );
		$snap = $ref['snapshot'] ?? array();
		if ( $live ) {
			$image_html = $live['image'] ? wp_get_attachment_image(
				(int) $live['image']['wpId'],
				'large',
				false,
				array(
					'loading' => 'lazy',
					'alt'     => $live['image']['alt'] ? $live['image']['alt'] : $live['title'],
				)
			) : '';
			return array(
				'title'        => $live['title'],
				'price'        => $live['price'],
				'regularPrice' => $live['regularPrice'],
				'url'          => $live['url'],
				'image_html'   => $image_html,
			);
		}
		$img = ! empty( $snap['imageAssetId'] ) ? $this->img( $snap['imageAssetId'], (string) ( $snap['title'] ?? '' ), '', '', false ) : '';
		return array(
			'title'        => $snap['title'] ?? '',
			'price'        => $snap['price'] ?? null,
			'regularPrice' => $snap['regularPrice'] ?? null,
			'url'          => $snap['url'] ?? null,
			'image_html'   => $img,
		);
	}

	/**
	 * Slider arrows and dots (wired by the player).
	 *
	 * @param int $count Slides.
	 */
	private function slider_controls( int $count ): string {
		$out  = '<div class="vx-controls">';
		$out .= '<button type="button" class="vx-prev" aria-label="' . esc_attr__( 'Previous slide', 'vastcr' ) . '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg></button>';
		$out .= '<div class="vx-dots">';
		for ( $i = 0; $i < $count; $i++ ) {
			/* translators: %d: slide number. */
			$out .= '<button type="button" class="vx-dot" aria-label="' . esc_attr( sprintf( __( 'Go to slide %d', 'vastcr' ), $i + 1 ) ) . '"' . ( 0 === $i ? ' aria-current="true"' : '' ) . '></button>';
		}
		$out .= '</div><button type="button" class="vx-next" aria-label="' . esc_attr__( 'Next slide', 'vastcr' ) . '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></div>';
		return $out;
	}

	/**
	 * Motion data for the player: timing only, no text or URLs.
	 *
	 * @param array<int,array<string,mixed>> $scenes Scenes.
	 * @return array<string,mixed>
	 */
	private function motion_payload( array $scenes ): array {
		$out_scenes = array();
		foreach ( $scenes as $scene ) {
			if ( 'flow' === ( $scene['layout'] ?? '' ) ) {
				continue;
			}
			$layers = array();
			$walk   = function ( array $ls ) use ( &$walk, &$layers ) {
				foreach ( $ls as $l ) {
					if ( ! empty( $l['animations'] ) || ! empty( $l['parallax'] ) ) {
						$layers[] = array_filter(
							array(
								'id'       => $l['id'],
								'a'        => $l['animations'] ?? array(),
								'parallax' => $l['parallax'] ?? null,
							),
							static fn( $v ) => null !== $v
						);
					}
					if ( 'group' === $l['type'] ) {
						$walk( $l['children'] ?? array() );
					}
				}
			};
			$walk( $scene['layers'] ?? array() );
			$out_scenes[] = array(
				'id'         => $scene['id'],
				'duration'   => $scene['duration'],
				'trigger'    => $scene['trigger'] ?? 'enter',
				'transition' => $scene['transition'] ?? null,
				'layers'     => $layers,
			);
		}
		$audio = array();
		foreach ( (array) ( $this->doc['audio']['tracks'] ?? array() ) as $t ) {
			$src = $this->asset_src( $t['assetId'] );
			if ( $src && empty( $t['muted'] ) ) {
				$audio[] = array_merge( $t, array( 'src' => esc_url_raw( $src ) ) );
			}
		}
		// Studio-only export choices (formats, background music) never reach the website.
		$settings = (array) ( $this->doc['settings'] ?? array() );
		unset( $settings['export'] );
		return array(
			'v'        => 1,
			'base'     => (int) $this->base['width'],
			'settings' => $settings,
			'scenes'   => $out_scenes,
			'flow'     => FlowRenderer::motion_payload( $scenes ),
			'audio'    => $audio,
		);
	}
}
