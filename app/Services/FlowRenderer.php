<?php
/**
 * Flow (page section) renderer.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Line-by-line port of packages/engine/src/render/flow.ts. Output is compared byte for
 * byte with the TypeScript renderer by `npm run parity` (bin/flow-parity.ts), so keep
 * both files in step: same declaration order, same markup, same escaping.
 */
class FlowRenderer {

	/**
	 * Document.
	 *
	 * @var array<string,mixed>
	 */
	private array $doc;

	/**
	 * Context: scope, pageId, pageProductId, formAction, site, page, live (bool), embed (callable).
	 *
	 * @var array<string,mixed>
	 */
	private array $ctx;

	public const ICONS = array(
		'check'   => 'M20 6 9 17l-5-5',
		'x'       => 'M18 6 6 18M6 6l12 12',
		'star'    => 'm12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9Z',
		'heart'   => 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 12 5a5.5 5.5 0 0 0-10 3.5c0 2.3 1.5 4 3 5.5l7 7Z',
		'truck'   => 'M14 18V6H2v12h2m10 0H9m5 0h1m4 0h3v-5l-3-4h-5m-7 9a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
		'shield'  => 'M12 22s8-3 8-10V5l-8-3-8 3v7c0 7 8 10 8 10Z',
		'leaf'    => 'M11 20A7 7 0 0 1 4 13c0-5 4-9 16-9 0 12-4 16-9 16Zm0 0c0-5 3-8 6-10',
		'gift'    => 'M20 12v10H4V12M2 7h20v5H2zM12 22V7m0 0H7.5a2.5 2.5 0 1 1 0-5C11 2 12 7 12 7Zm0 0h4.5a2.5 2.5 0 1 0 0-5C13 2 12 7 12 7Z',
		'clock'   => 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Zm0-14v4l3 2',
		'arrow'   => 'M5 12h14m-6-6 6 6-6 6',
		'sparkle' => 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6',
		'plus'    => 'M12 5v14M5 12h14',
	);

	private const NATURAL_DISPLAY = array(
		'container'    => 'block',
		'stack'        => 'flex',
		'grid'         => 'grid',
		'text'         => 'block',
		'image'        => 'block',
		'video'        => 'block',
		'button'       => 'inline-flex',
		'product-card' => 'flex',
		'gallery'      => 'grid',
		'divider'      => 'block',
		'spacer'       => 'block',
		'embed'        => 'block',
		'form'         => 'flex',
		'accordion'    => 'block',
		'countdown'    => 'flex',
		'pricing'      => 'grid',
		'testimonial'  => 'flex',
		'icon-list'    => 'flex',
		'add-to-cart'  => 'flex',
		'section'      => 'block',
	);

	private const BOX_TYPES = array( 'container', 'stack', 'grid' );

	/**
	 * Constructor.
	 *
	 * @param array<string,mixed> $doc Document.
	 * @param array<string,mixed> $ctx Context (see $ctx).
	 */
	public function __construct( array $doc, array $ctx ) {
		$this->doc = $doc;
		$this->ctx = $ctx;
	}

	/* ───────────────────────── helpers ───────────────────────── */

	/**
	 * Number as text (mirrors JS String(n)).
	 *
	 * @param int|float $n Number.
	 */
	public static function num( $n ): string {
		if ( is_float( $n ) && floor( $n ) === $n && abs( $n ) < 1e15 ) {
			return (string) (int) $n;
		}
		return (string) $n;
	}

	/**
	 * Rounded percentage (two decimals).
	 *
	 * @param int|float $v 0..1.
	 */
	private static function pct( $v ): string {
		return self::num( round( (float) $v * 10000 ) / 100 );
	}

	/**
	 * CSS url().
	 *
	 * @param string $src URL.
	 */
	private static function css_url( string $src ): string {
		return 'url("' . str_replace( array( '"', '\\', '<', '>', "\n", "\r" ), '', $src ) . '")';
	}

	/**
	 * Length (px number or token var).
	 *
	 * @param mixed $v Value.
	 */
	private static function len( $v ): string {
		return is_string( $v ) ? $v : self::num( $v ) . 'px';
	}

	/**
	 * Font family stack.
	 *
	 * @param string $v Family or token var.
	 */
	private static function font_family( string $v ): string {
		if ( 0 === strpos( $v, 'var(' ) ) {
			return $v;
		}
		$first = trim( str_replace( array( "'", '"' ), '', explode( ',', $v )[0] ) );
		return "'" . $first . "', ui-sans-serif, system-ui, sans-serif";
	}

	/**
	 * Icon SVG.
	 *
	 * @param string $name Icon name.
	 */
	private static function icon( string $name ): string {
		$d = self::ICONS[ $name ] ?? self::ICONS['check'];
		return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' . $d . '"/></svg>';
	}

	/**
	 * Is a box node.
	 *
	 * @param array<string,mixed> $node Node.
	 */
	public static function is_box( array $node ): bool {
		return in_array( $node['type'] ?? '', self::BOX_TYPES, true );
	}

	/**
	 * Depth-first list of nodes.
	 *
	 * @param array<int,array<string,mixed>> $nodes Nodes.
	 * @return array<int,array<string,mixed>>
	 */
	public static function walk( array $nodes ): array {
		$out = array();
		foreach ( $nodes as $n ) {
			$out[] = $n;
			if ( self::is_box( $n ) ) {
				foreach ( self::walk( (array) ( $n['children'] ?? array() ) ) as $c ) {
					$out[] = $c;
				}
			}
		}
		return $out;
	}

	/**
	 * Responsive artboards widest first (mirrors engine breakpointOrder minus base).
	 *
	 * @param array<int,array<string,mixed>> $artboards Artboards.
	 * @return array<int,array<string,mixed>>
	 */
	public static function breakpoints( array $artboards ): array {
		$rest = array_values( array_filter( array_slice( $artboards, 1 ), static fn( $a ) => ! empty( $a['maxContainerWidth'] ) ) );
		usort( $rest, static fn( $a, $b ) => $b['maxContainerWidth'] <=> $a['maxContainerWidth'] );
		return $rest;
	}

	/* ───────────────────────── CSS ───────────────────────── */

	/**
	 * Fill → declarations.
	 *
	 * @param array<string,mixed>|null $fill Fill.
	 * @return string[]
	 */
	private function fill_decls( ?array $fill ): array {
		if ( null === $fill ) {
			return array();
		}
		switch ( $fill['type'] ?? '' ) {
			case 'none':
				return array( 'background:none' );
			case 'solid':
				return array( 'background:' . $fill['color'] );
			case 'gradient':
				$stops = implode( ', ', array_map( static fn( $s ) => $s['color'] . ' ' . self::pct( $s['at'] ) . '%', $fill['stops'] ) );
				return array( 'background:' . ( 'radial' === $fill['kind'] ? "radial-gradient(circle at center, $stops)" : 'linear-gradient(' . self::num( $fill['angle'] ?? 180 ) . "deg, $stops)" ) );
			case 'image':
				$src = $this->doc['assets'][ $fill['assetId'] ]['src'] ?? null;
				if ( ! $src ) {
					return array();
				}
				$overlay = isset( $fill['overlay'] ) ? 'linear-gradient(' . $fill['overlay'] . ', ' . $fill['overlay'] . '), ' : '';
				return array( 'background:' . $overlay . self::css_url( (string) $src ) . ' ' . self::pct( $fill['focalX'] ?? 0.5 ) . '% ' . self::pct( $fill['focalY'] ?? 0.5 ) . '% / ' . ( 'contain' === ( $fill['fit'] ?? 'cover' ) ? 'contain' : 'cover' ) . ' no-repeat' );
			case 'video':
				return isset( $fill['overlay'] ) ? array( 'background:' . $fill['overlay'] ) : array();
		}
		return array();
	}

	/**
	 * Style → declarations (same order as the TS renderer).
	 *
	 * @param array<string,mixed>|null $s    Style.
	 * @param string                   $type Node type.
	 * @return string[]
	 */
	public function style_decls( ?array $s, string $type ): array {
		if ( ! $s ) {
			return array();
		}
		$d   = array();
		$has = static fn( $k ) => array_key_exists( $k, $s );
		if ( $has( 'width' ) ) {
			$w = $s['width'];
			if ( is_int( $w ) || is_float( $w ) ) {
				$d[] = 'width:min(' . self::num( $w ) . 'px, 100%)';
				$d[] = 'flex:none';
			} elseif ( 'fill' === $w ) {
				array_push( $d, 'width:100%', 'flex:1 1 0', 'min-width:0' );
			} elseif ( 'fit' === $w ) {
				array_push( $d, 'width:fit-content', 'flex:none' );
			} else {
				$d[] = 'width:auto';
			}
		}
		if ( $has( 'maxWidth' ) ) {
			$d[] = 'max-width:' . self::len( $s['maxWidth'] );
		}
		if ( $has( 'minHeight' ) ) {
			$d[] = 'min-height:' . ( 'screen' === $s['minHeight'] ? 'var(--vx-screen, 100svh)' : self::num( $s['minHeight'] ) . 'px' );
		}
		if ( $has( 'aspectRatio' ) ) {
			$d[] = 'aspect-ratio:' . self::num( $s['aspectRatio'] );
		}
		foreach ( array(
			'paddingTop'    => 'padding-top',
			'paddingRight'  => 'padding-right',
			'paddingBottom' => 'padding-bottom',
			'paddingLeft'   => 'padding-left',
			'marginTop'     => 'margin-top',
			'marginBottom'  => 'margin-bottom',
		) as $k => $prop ) {
			if ( $has( $k ) ) {
				$d[] = $prop . ':' . self::len( $s[ $k ] );
			}
		}
		if ( $has( 'direction' ) ) {
			$d[] = 'flex-direction:' . $s['direction'];
		}
		if ( $has( 'gap' ) ) {
			$d[] = 'gap:' . self::len( $s['gap'] );
		}
		if ( $has( 'columns' ) ) {
			$d[] = 'grid-template-columns:repeat(' . self::num( $s['columns'] ) . ', minmax(0, 1fr))';
		}
		if ( $has( 'align' ) ) {
			$d[] = 'align-items:' . $s['align'];
		}
		if ( $has( 'justify' ) ) {
			$j   = $s['justify'];
			$d[] = 'justify-content:' . ( 'between' === $j ? 'space-between' : ( 'around' === $j ? 'space-around' : $j ) );
		}
		if ( $has( 'wrap' ) ) {
			$d[] = 'flex-wrap:' . ( $s['wrap'] ? 'wrap' : 'nowrap' );
		}
		if ( $has( 'span' ) ) {
			$d[] = 'grid-column:span ' . self::num( $s['span'] );
		}
		if ( $has( 'background' ) ) {
			$d = array_merge( $d, $this->fill_decls( $s['background'] ) );
		}
		if ( $has( 'color' ) ) {
			$d[] = 'color:' . $s['color'];
		}
		if ( $has( 'radius' ) ) {
			$d[] = 'border-radius:' . self::len( $s['radius'] );
		}
		if ( $has( 'border' ) ) {
			$d[] = 'border:' . self::num( $s['border']['width'] ) . 'px ' . ( $s['border']['style'] ?? 'solid' ) . ' ' . $s['border']['color'];
		}
		if ( $has( 'shadow' ) ) {
			$sh  = $s['shadow'];
			$d[] = 'box-shadow:' . ( is_string( $sh ) ? $sh : self::num( $sh['x'] ) . 'px ' . self::num( $sh['y'] ) . 'px ' . self::num( $sh['blur'] ) . 'px ' . self::num( $sh['spread'] ?? 0 ) . 'px ' . $sh['color'] );
		}
		if ( $has( 'opacity' ) ) {
			$d[] = 'opacity:' . self::num( $s['opacity'] );
		}
		if ( $has( 'fontFamily' ) ) {
			$d[] = 'font-family:' . self::font_family( (string) $s['fontFamily'] );
		}
		if ( $has( 'fontSize' ) ) {
			$d[] = 'font-size:' . ( is_string( $s['fontSize'] ) ? $s['fontSize'] : self::num( $s['fontSize'] ) . 'px' );
		}
		if ( $has( 'fontWeight' ) ) {
			$d[] = 'font-weight:' . self::num( $s['fontWeight'] );
		}
		if ( $has( 'lineHeight' ) ) {
			$d[] = 'line-height:' . self::num( $s['lineHeight'] );
		}
		if ( $has( 'letterSpacing' ) ) {
			$d[] = 'letter-spacing:' . self::num( $s['letterSpacing'] ) . 'em';
		}
		if ( $has( 'textAlign' ) ) {
			$d[] = 'text-align:' . $s['textAlign'];
		}
		if ( $has( 'transform' ) ) {
			$d[] = 'text-transform:' . $s['transform'];
		}
		if ( $has( 'italic' ) ) {
			$d[] = 'font-style:' . ( $s['italic'] ? 'italic' : 'normal' );
		}
		if ( $has( 'hidden' ) ) {
			$d[] = 'display:' . ( $s['hidden'] ? 'none' : ( self::NATURAL_DISPLAY[ $type ] ?? 'block' ) );
		}
		return $d;
	}

	/**
	 * Declarations from block properties.
	 *
	 * @param array<string,mixed> $node Node.
	 * @return array{0:string[],1:array{0:string,1:string[]}|null}
	 */
	private function block_decls( array $node ): array {
		switch ( $node['type'] ) {
			case 'gallery':
				return array( 'strip' === ( $node['layout'] ?? 'grid' ) ? array() : array( 'grid-template-columns:repeat(' . self::num( $node['columns'] ?? 3 ) . ', minmax(0, 1fr))' ), null );
			case 'spacer':
				return array( array( 'height:' . self::len( $node['height'] ?? 48 ) ), null );
			case 'image':
				return array( array(), array( 'img', array( 'object-fit:' . ( 'contain' === ( $node['fit'] ?? 'cover' ) ? 'contain' : 'cover' ), 'object-position:' . self::pct( $node['focalX'] ?? 0.5 ) . '% ' . self::pct( $node['focalY'] ?? 0.5 ) . '%' ) ) );
			case 'pricing':
				return array( array( 'grid-template-columns:repeat(' . count( (array) $node['tiers'] ) . ', minmax(0, 1fr))' ), null );
		}
		return array( array(), null );
	}

	/**
	 * Rule or ''.
	 *
	 * @param string   $sel   Selector.
	 * @param string[] $decls Declarations.
	 */
	private static function rule( string $sel, array $decls ): string {
		return $decls ? $sel . '{' . implode( ';', $decls ) . '}' : '';
	}

	/**
	 * Token declarations (mirrors engine tokenCss + font stacks).
	 *
	 * @param array<string,mixed>|null $tokens Tokens.
	 */
	public static function token_css( ?array $tokens ): string {
		if ( ! $tokens ) {
			return '';
		}
		$out = array();
		foreach ( array( 'color', 'font', 'text', 'space', 'radius', 'shadow' ) as $g ) {
			$rec = $tokens[ $g ] ?? null;
			if ( ! is_array( $rec ) ) {
				continue;
			}
			$keys = array_map( 'strval', array_keys( $rec ) );
			sort( $keys, SORT_STRING );
			foreach ( $keys as $key ) {
				$v = $rec[ $key ];
				if ( 'shadow' === $g ) {
					$css = self::num( $v['x'] ) . 'px ' . self::num( $v['y'] ) . 'px ' . self::num( $v['blur'] ) . 'px ' . self::num( $v['spread'] ?? 0 ) . 'px ' . $v['color'];
				} elseif ( 'font' === $g ) {
					$css = self::font_family( (string) $v );
				} elseif ( is_int( $v ) || is_float( $v ) ) {
					$css = self::num( $v ) . 'px';
				} else {
					$css = (string) $v;
				}
				$out[] = '--vx-' . $g . '-' . $key . ':' . $css;
			}
		}
		return implode( ';', $out );
	}

	/**
	 * Flow CSS for the given scenes.
	 *
	 * @param array<int,array<string,mixed>> $scenes Scenes.
	 */
	public function css( array $scenes ): string {
		$s      = '.' . $this->ctx['scope'];
		$css    = '';
		$tokens = self::token_css( $this->doc['tokens'] ?? null );
		if ( '' !== $tokens ) {
			$css .= $s . '{' . $tokens . '}';
		}
		$flow = array_values( array_filter( $scenes, static fn( $x ) => 'flow' === ( $x['layout'] ?? '' ) && isset( $x['flow'] ) ) );
		if ( ! $flow ) {
			return $css;
		}
		foreach ( $flow as $scene ) {
			$f    = $scene['flow'];
			$css .= self::rule( "$s .vx-n-{$scene['id']}", $this->style_decls( $f['style'] ?? null, 'section' ) );
			foreach ( self::walk( (array) $f['children'] ) as $node ) {
				list( $self, $child ) = $this->block_decls( $node );
				$css                 .= self::rule( "$s .vx-n-{$node['id']}", array_merge( $self, $this->style_decls( $node['style'] ?? null, $node['type'] ) ) );
				if ( $child ) {
					$css .= self::rule( "$s .vx-n-{$node['id']}>{$child[0]}", $child[1] );
				}
			}
		}
		foreach ( self::breakpoints( (array) $this->doc['artboards'] ) as $ab ) {
			$inner = '';
			foreach ( $flow as $scene ) {
				$f      = $scene['flow'];
				$inner .= self::rule( "$s .vx-n-{$scene['id']}", $this->style_decls( $f['overrides'][ $ab['id'] ] ?? null, 'section' ) );
				foreach ( self::walk( (array) $f['children'] ) as $node ) {
					$inner .= self::rule( "$s .vx-n-{$node['id']}", $this->style_decls( $node['overrides'][ $ab['id'] ] ?? null, $node['type'] ) );
				}
			}
			if ( '' !== $inner ) {
				$css .= '@container vx (max-width:' . self::num( $ab['maxContainerWidth'] ) . 'px){' . $inner . '}';
			}
		}
		return $css;
	}

	/* ───────────────────────── data ───────────────────────── */

	/**
	 * Live product (when enabled) as a ProductView array, or null.
	 *
	 * @param int $id Product id.
	 * @return array<string,mixed>|null
	 */
	private function live_product( int $id ): ?array {
		if ( empty( $this->ctx['live'] ) || ! $id ) {
			return null;
		}
		static $cache = array();
		if ( ! array_key_exists( $id, $cache ) ) {
			$p            = WooCatalog::get( $id );
			$cache[ $id ] = $p ? array(
				'id'               => (int) $p['id'],
				'title'            => (string) $p['title'],
				'price'            => $p['price'] ?? null,
				'regularPrice'     => $p['regularPrice'] ?? null,
				'url'              => $p['url'] ?? null,
				'addToCartUrl'     => isset( $p['url'] ) ? add_query_arg( 'add-to-cart', (int) $p['id'], (string) $p['url'] ) : null,
				'image'            => ! empty( $p['image'] ) ? array(
					'src'    => (string) $p['image']['src'],
					'alt'    => (string) ( $p['image']['alt'] ?? '' ),
					'width'  => (int) ( $p['image']['width'] ?? 0 ),
					'height' => (int) ( $p['image']['height'] ?? 0 ),
				) : null,
				'shortDescription' => $p['shortDescription'] ?? null,
				'description'      => $p['description'] ?? null,
				'sku'              => $p['sku'] ?? null,
			) : null;
		}
		return $cache[ $id ];
	}

	/**
	 * Product (live, else snapshot).
	 *
	 * @param array<string,mixed>|null $ref Product reference.
	 * @return array<string,mixed>|null
	 */
	private function product_of( ?array $ref ): ?array {
		if ( ! $ref ) {
			return null;
		}
		$live = $this->live_product( (int) $ref['productId'] );
		if ( $live ) {
			return $live;
		}
		$s = $ref['snapshot'] ?? null;
		if ( ! $s ) {
			return null;
		}
		$img = isset( $s['imageAssetId'] ) ? ( $this->doc['assets'][ $s['imageAssetId'] ] ?? null ) : null;
		return array(
			'id'           => (int) $ref['productId'],
			'title'        => (string) $s['title'],
			'price'        => $s['price'] ?? null,
			'regularPrice' => $s['regularPrice'] ?? null,
			'url'          => $s['url'] ?? null,
			'addToCartUrl' => null,
			'image'        => $img ? array(
				'src'    => (string) $img['src'],
				'alt'    => (string) ( $img['alt'] ?? $s['title'] ),
				'width'  => $img['width'] ?? null,
				'height' => $img['height'] ?? null,
			) : null,
		);
	}

	/**
	 * Resolves a binding (null = keep stored content).
	 *
	 * @param array<string,mixed>|null $b Binding.
	 */
	public function resolve_binding( ?array $b ): ?string {
		if ( ! $b ) {
			return null;
		}
		$field = (string) $b['field'];
		if ( 'site' === $b['source'] ) {
			$site = $this->ctx['site'] ?? null;
			if ( ! $site ) {
				return null;
			}
			$map = array(
				'name'    => 'name',
				'title'   => 'name',
				'tagline' => 'tagline',
				'url'     => 'url',
				'logo'    => 'logo',
			);
			return isset( $map[ $field ] ) ? ( $site[ $map[ $field ] ] ?? null ) : null;
		}
		if ( 'page' === $b['source'] ) {
			$page = $this->ctx['page'] ?? null;
			if ( ! $page ) {
				return null;
			}
			return in_array( $field, array( 'title', 'excerpt', 'url' ), true ) ? ( $page[ $field ] ?? null ) : null;
		}
		$id = (int) ( $b['ref'] ?? ( $this->ctx['pageProductId'] ?? 0 ) );
		$p  = $id ? $this->live_product( $id ) : null;
		if ( ! $p ) {
			return null;
		}
		switch ( $field ) {
			case 'title':
			case 'name':
				return $p['title'];
			case 'price':
			case 'salePrice':
				return $p['price'];
			case 'regularPrice':
				return $p['regularPrice'] ?? $p['price'];
			case 'image':
				return $p['image']['src'] ?? null;
			case 'url':
				return $p['url'];
			case 'addToCartUrl':
				return $p['addToCartUrl'];
			case 'shortDescription':
			case 'excerpt':
				return $p['shortDescription'] ?? null;
			case 'description':
				return $p['description'] ?? null;
			case 'sku':
				return $p['sku'] ?? null;
		}
		return null;
	}

	/* ───────────────────────── markup ───────────────────────── */

	/**
	 * Paragraph runs.
	 *
	 * @param array<int,array<string,mixed>> $paragraphs Paragraphs.
	 */
	private static function runs_html( array $paragraphs ): string {
		$out = '';
		foreach ( $paragraphs as $p ) {
			$out .= '<span class="vx-p">';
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
					$rs .= 'color:' . $r['color'] . ';';
				}
				$t = esc_html( (string) $r['text'] );
				if ( '' !== $rs ) {
					$t = '<span style="' . esc_attr( $rs ) . '">' . $t . '</span>';
				}
				$out .= ! empty( $r['href'] ) ? '<a href="' . esc_url( $r['href'] ) . '">' . $t . '</a>' : $t;
			}
			$out .= '</span>';
		}
		return $out;
	}

	/**
	 * Common attributes.
	 *
	 * @param array<string,mixed> $node Node.
	 * @param string              $cls  Type class.
	 */
	private static function attrs( array $node, string $cls ): string {
		$a = ' class="vx-f vx-f-' . $cls . ' vx-n-' . $node['id'] . ( ! empty( $node['motion'] ) ? ' vx-f-in' : '' ) . '" data-node="' . $node['id'] . '"';
		if ( ! empty( $node['anchor'] ) ) {
			$a .= ' id="' . $node['anchor'] . '"';
		}
		if ( ! empty( $node['a11y']['label'] ) ) {
			$a .= ' aria-label="' . esc_attr( $node['a11y']['label'] ) . '"';
		}
		if ( ! empty( $node['a11y']['decorative'] ) ) {
			$a .= ' aria-hidden="true"';
		}
		return $a;
	}

	/**
	 * <img>.
	 *
	 * @param string     $src    URL.
	 * @param string     $alt    Alt.
	 * @param mixed|null $width  Width.
	 * @param mixed|null $height Height.
	 */
	private static function img_tag( string $src, string $alt, $width = null, $height = null ): string {
		return '<img src="' . esc_url( $src ) . '" alt="' . esc_attr( $alt ) . '"' . ( $width && $height ? ' width="' . self::num( $width ) . '" height="' . self::num( $height ) . '"' : '' ) . ' loading="lazy" decoding="async">';
	}

	/**
	 * Optional link wrapper.
	 *
	 * @param array<string,mixed> $node Node.
	 * @return array{0:string,1:string}
	 */
	private static function link_open( array $node ): array {
		if ( empty( $node['link'] ) ) {
			return array( '', '' );
		}
		return array( '<a class="vx-f-link" href="' . esc_url( $node['link']['href'] ) . '"' . ( ! empty( $node['link']['newTab'] ) ? ' target="_blank" rel="noopener"' : '' ) . '>', '</a>' );
	}

	/**
	 * One node.
	 *
	 * @param array<string,mixed> $node Node.
	 */
	public function node( array $node ): string {
		$assets = (array) ( $this->doc['assets'] ?? array() );
		if ( self::is_box( $node ) ) {
			$inner = '';
			foreach ( (array) $node['children'] as $c ) {
				$inner .= $this->node( $c );
			}
			if ( ! empty( $node['link'] ) ) {
				$inner .= '<a class="vx-f-cover" href="' . esc_url( $node['link']['href'] ) . '"' . ( ! empty( $node['link']['newTab'] ) ? ' target="_blank" rel="noopener"' : '' ) . '><span class="vx-sr">' . esc_html( (string) ( $node['a11y']['label'] ?? ( $node['name'] ?? '' ) ) ) . '</span></a>';
			}
			return '<div' . self::attrs( $node, $node['type'] ) . '>' . $inner . '</div>';
		}
		switch ( $node['type'] ) {
			case 'text':
				$bound           = $this->resolve_binding( $node['bind'] ?? null );
				$body            = null !== $bound ? '<span class="vx-p">' . esc_html( $bound ) . '</span>' : self::runs_html( $node['paragraphs'] );
				list( $lo, $lc ) = self::link_open( $node );
				$tag             = in_array( $node['tag'] ?? 'p', array( 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'blockquote' ), true ) ? $node['tag'] : 'p';
				return '<' . $tag . self::attrs( $node, 'text' ) . '>' . $lo . $body . $lc . '</' . $tag . '>';

			case 'image':
				$asset = $assets[ $node['assetId'] ?? '' ] ?? null;
				$src   = (string) ( $asset['src'] ?? '' );
				$alt   = ! empty( $node['a11y']['decorative'] ) ? '' : (string) ( ! empty( $node['alt'] ) ? $node['alt'] : ( $asset['alt'] ?? '' ) );
				$w     = $asset['width'] ?? null;
				$h     = $asset['height'] ?? null;
				if ( ! empty( $node['bind'] ) ) {
					$p = 'product' === $node['bind']['source'] ? $this->live_product( (int) ( $node['bind']['ref'] ?? ( $this->ctx['pageProductId'] ?? 0 ) ) ) : null;
					if ( $p && ! empty( $p['image'] ) ) {
						$src = $p['image']['src'];
						$alt = (string) ( ! empty( $node['alt'] ) ? $node['alt'] : ( '' !== $p['image']['alt'] ? $p['image']['alt'] : $p['title'] ) );
						$w   = $p['image']['width'];
						$h   = $p['image']['height'];
					} else {
						$v = $this->resolve_binding( $node['bind'] );
						if ( $v ) {
							$src = $v;
						}
					}
				}
				if ( '' === $src ) {
					return '';
				}
				list( $lo, $lc ) = self::link_open( $node );
				return '<div' . self::attrs( $node, 'image' ) . '>' . $lo . self::img_tag( $src, $alt, $w, $h ) . $lc . '</div>';

			case 'video':
				$src = $assets[ $node['assetId'] ]['src'] ?? null;
				if ( ! $src ) {
					return '';
				}
				$poster = isset( $node['posterAssetId'] ) ? ( $assets[ $node['posterAssetId'] ]['src'] ?? null ) : null;
				return '<div' . self::attrs( $node, 'video' ) . '><video src="' . esc_url( $src ) . '"' . ( ! empty( $node['muted'] ) ? ' muted' : '' ) . ( ! empty( $node['loop'] ) ? ' loop' : '' ) . ( ! empty( $node['autoplay'] ) ? ' autoplay' : '' ) . ( ! empty( $node['controls'] ) ? ' controls' : '' ) . ' playsinline preload="metadata"' . ( $poster ? ' poster="' . esc_url( $poster ) . '"' : '' ) . '></video></div>';

			case 'button':
				$bound = $this->resolve_binding( $node['bind'] ?? null );
				$href  = $bound ?? $node['href'];
				return '<a' . self::attrs( $node, 'button' ) . ' href="' . esc_url( $href ) . '" data-variant="' . esc_attr( $node['variant'] ?? 'solid' ) . '"' . ( ! empty( $node['newTab'] ) ? ' target="_blank" rel="noopener"' : '' ) . '>' . esc_html( $node['label'] ) . '</a>';

			case 'product-card':
				$p    = $this->product_of( $node['product'] );
				$show = $node['show'];
				$out  = '<a' . self::attrs( $node, 'card' ) . ' href="' . esc_url( $p['url'] ?? '#' ) . '">';
				if ( ! empty( $show['image'] ) ) {
					$out .= '<span class="vx-f-card__img">' . ( ! empty( $p['image'] ) ? self::img_tag( $p['image']['src'], '' !== $p['image']['alt'] ? $p['image']['alt'] : $p['title'], $p['image']['width'], $p['image']['height'] ) : '' ) . '</span>';
				}
				$out .= '<span class="vx-f-card__body">';
				if ( ! empty( $show['title'] ) ) {
					$out .= '<span class="vx-f-card__title">' . esc_html( (string) ( $p['title'] ?? '' ) ) . '</span>';
				}
				if ( ! empty( $show['price'] ) && ! empty( $p['price'] ) ) {
					$out .= '<span class="vx-f-card__price">' . ( ! empty( $p['regularPrice'] ) ? '<del>' . esc_html( $p['regularPrice'] ) . '</del> ' : '' ) . esc_html( $p['price'] ) . '</span>';
				}
				if ( ! empty( $show['button'] ) ) {
					$out .= '<span class="vx-f-card__cta">' . esc_html( $node['buttonLabel'] ) . '</span>';
				}
				return $out . '</span></a>';

			case 'gallery':
				$out = '<div' . self::attrs( $node, 'gallery' ) . ' data-layout="' . esc_attr( $node['layout'] ) . '">';
				foreach ( $node['assetIds'] as $id ) {
					$a = $assets[ $id ] ?? null;
					if ( $a ) {
						$out .= self::img_tag( $a['src'], (string) ( $a['alt'] ?? '' ), $a['width'] ?? null, $a['height'] ?? null );
					}
				}
				return $out . '</div>';

			case 'divider':
				return '<hr' . self::attrs( $node, 'divider' ) . '>';

			case 'spacer':
				return '<div' . self::attrs( $node, 'spacer' ) . ' aria-hidden="true"></div>';

			case 'embed':
				$html = isset( $this->ctx['embed'] ) && is_callable( $this->ctx['embed'] ) ? call_user_func( $this->ctx['embed'], (int) $node['projectId'] ) : null;
				return '<div' . self::attrs( $node, 'embed' ) . ' data-project="' . self::num( $node['projectId'] ) . '">' . ( $html ?? '' ) . '</div>';

			case 'form':
				$sent = isset( $this->ctx['sentForm'] ) && $this->ctx['sentForm'] === $node['id'];
				$out  = '<form' . self::attrs( $node, 'form' ) . ' method="post" action="' . esc_url( (string) ( $this->ctx['formAction'] ?? '#' ) ) . '" data-vx-form="' . $node['id'] . '"' . ( $sent ? ' data-state="sent"' : '' ) . '>';
				foreach ( $node['fields'] as $f ) {
					$name = 'f_' . $f['id'];
					$req  = ! empty( $f['required'] ) ? ' required' : '';
					$ph   = ! empty( $f['placeholder'] ) ? ' placeholder="' . esc_attr( $f['placeholder'] ) . '"' : '';
					if ( 'checkbox' === $f['kind'] ) {
						$out .= '<label class="vx-f-check"><input type="checkbox" name="' . $name . '" value="1"' . $req . '> <span>' . esc_html( $f['label'] ) . '</span></label>';
					} elseif ( 'textarea' === $f['kind'] ) {
						$out .= '<label class="vx-f-field"><span>' . esc_html( $f['label'] ) . '</span><textarea name="' . $name . '" rows="4"' . $req . $ph . '></textarea></label>';
					} else {
						$out .= '<label class="vx-f-field"><span>' . esc_html( $f['label'] ) . '</span><input type="' . esc_attr( $f['kind'] ) . '" name="' . $name . '"' . ( 'email' === $f['kind'] ? ' autocomplete="email"' : '' ) . $req . $ph . '></label>';
					}
				}
				$out .= '<input type="hidden" name="vx_form" value="' . $node['id'] . '">';
				if ( ! empty( $this->ctx['pageId'] ) ) {
					$out .= '<input type="hidden" name="vx_page" value="' . self::num( $this->ctx['pageId'] ) . '">';
				}
				$out .= '<input class="vx-hp" type="text" name="vx_hp" value="" tabindex="-1" autocomplete="off" aria-hidden="true">';
				$out .= '<button type="submit" class="vx-f-button" data-variant="solid">' . esc_html( $node['submitLabel'] ) . '</button>';
				$out .= '<p class="vx-f-form__ok" role="status"' . ( $sent ? '' : ' hidden' ) . '>' . esc_html( $node['successMessage'] ) . '</p>';
				return $out . '</form>';

			case 'accordion':
				$out = '<div' . self::attrs( $node, 'accordion' ) . '>';
				foreach ( $node['items'] as $it ) {
					$out .= '<details class="vx-f-acc"' . ( ! empty( $node['allowMultiple'] ) ? '' : ' name="acc-' . $node['id'] . '"' ) . '><summary>' . esc_html( $it['title'] ) . self::icon( 'plus' ) . '</summary><div class="vx-f-acc__body">' . self::runs_html( $it['body'] ) . '</div></details>';
				}
				return $out . '</div>';

			case 'countdown':
				$show  = $node['show'] ?? array(
					'days'    => true,
					'hours'   => true,
					'minutes' => true,
					'seconds' => true,
				);
				$units = array(
					array( 'days', 'd', 'Days' ),
					array( 'hours', 'h', 'Hours' ),
					array( 'minutes', 'm', 'Minutes' ),
					array( 'seconds', 's', 'Seconds' ),
				);
				$out   = '<div' . self::attrs( $node, 'countdown' ) . ' data-until="' . esc_attr( $node['until'] ) . '"' . ( ! empty( $node['expiredText'] ) ? ' data-expired="' . esc_attr( $node['expiredText'] ) . '"' : '' ) . ' role="timer">';
				foreach ( $units as $u ) {
					if ( ! empty( $show[ $u[0] ] ) ) {
						$out .= '<span class="vx-f-cd"><b data-u="' . $u[1] . '">--</b><small>' . $u[2] . '</small></span>';
					}
				}
				return $out . '<time class="vx-sr" datetime="' . esc_attr( $node['until'] ) . '">' . esc_html( $node['until'] ) . '</time></div>';

			case 'pricing':
				$out = '<div' . self::attrs( $node, 'pricing' ) . '>';
				foreach ( $node['tiers'] as $t ) {
					$out .= '<div class="vx-f-tier"' . ( ! empty( $t['highlight'] ) ? ' data-highlight="true"' : '' ) . '>';
					$out .= '<p class="vx-f-tier__name">' . esc_html( $t['name'] ) . '</p>';
					$out .= '<p class="vx-f-tier__price"><b>' . esc_html( $t['price'] ) . '</b>' . ( ! empty( $t['period'] ) ? '<small>' . esc_html( $t['period'] ) . '</small>' : '' ) . '</p>';
					if ( ! empty( $t['description'] ) ) {
						$out .= '<p class="vx-f-tier__desc">' . esc_html( $t['description'] ) . '</p>';
					}
					if ( ! empty( $t['features'] ) ) {
						$out .= '<ul>';
						foreach ( $t['features'] as $f ) {
							$out .= '<li>' . self::icon( 'check' ) . '<span>' . esc_html( $f ) . '</span></li>';
						}
						$out .= '</ul>';
					}
					if ( ! empty( $t['cta'] ) ) {
						$out .= '<a class="vx-f-button" data-variant="' . ( ! empty( $t['highlight'] ) ? 'solid' : 'outline' ) . '" href="' . esc_url( $t['cta']['href'] ) . '">' . esc_html( $t['cta']['label'] ) . '</a>';
					}
					$out .= '</div>';
				}
				return $out . '</div>';

			case 'testimonial':
				$out = '<figure' . self::attrs( $node, 'testimonial' ) . '>';
				if ( isset( $node['rating'] ) ) {
					$full = (int) round( (float) $node['rating'] );
					$out .= '<span class="vx-f-stars" role="img" aria-label="' . esc_attr( self::num( $node['rating'] ) . ' / 5' ) . '">' . str_repeat( '★', $full ) . str_repeat( '☆', 5 - $full ) . '</span>';
				}
				$out .= '<blockquote>' . self::runs_html( $node['quote'] ) . '</blockquote><figcaption>';
				$av   = isset( $node['avatarAssetId'] ) ? ( $assets[ $node['avatarAssetId'] ] ?? null ) : null;
				if ( $av ) {
					$out .= self::img_tag( $av['src'], '', 48, 48 );
				}
				$out .= '<span><b>' . esc_html( $node['author'] ) . '</b>' . ( ! empty( $node['role'] ) ? '<small>' . esc_html( $node['role'] ) . '</small>' : '' ) . '</span></figcaption>';
				return $out . '</figure>';

			case 'icon-list':
				$out = '<ul' . self::attrs( $node, 'icon-list' ) . '>';
				foreach ( $node['items'] as $it ) {
					$out .= '<li>' . self::icon( (string) ( $it['icon'] ?? $node['icon'] ) ) . '<span>' . esc_html( $it['text'] ) . '</span></li>';
				}
				return $out . '</ul>';

			case 'add-to-cart':
				$p   = $this->product_of( $node['product'] );
				$out = '<form' . self::attrs( $node, 'add-to-cart' ) . ' method="post" action="' . esc_url( $p['url'] ?? '#' ) . '">';
				if ( ! empty( $node['showPrice'] ) && ! empty( $p['price'] ) ) {
					$out .= '<span class="vx-f-atc__price">' . ( ! empty( $p['regularPrice'] ) ? '<del>' . esc_html( $p['regularPrice'] ) . '</del> ' : '' ) . esc_html( $p['price'] ) . '</span>';
				}
				if ( ! empty( $node['quantity'] ) ) {
					$out .= '<input class="vx-f-atc__qty" type="number" name="quantity" value="1" min="1" step="1" inputmode="numeric" aria-label="' . esc_attr__( 'Quantity', 'vastcr' ) . '">';
				}
				$out .= '<button type="submit" name="add-to-cart" value="' . self::num( $node['product']['productId'] ) . '" class="vx-f-button" data-variant="solid" data-vx-goal="add_to_cart">' . esc_html( $node['label'] ) . '</button>';
				return $out . '</form>';
		}
		return '';
	}

	/**
	 * One flow section.
	 *
	 * @param array<string,mixed> $scene Scene.
	 */
	public function section( array $scene ): string {
		$f = $scene['flow'] ?? null;
		if ( ! $f ) {
			return '';
		}
		$tag   = in_array( $f['tag'] ?? 'section', array( 'section', 'header', 'footer', 'main', 'aside', 'nav' ), true ) ? ( $f['tag'] ?? 'section' ) : 'section';
		$label = (string) ( $scene['label'] ?? $scene['name'] );
		$out   = '<' . $tag . ' class="vx-flow vx-n-' . $scene['id'] . '" data-scene="' . $scene['id'] . '" data-node="' . $scene['id'] . '"' . ( ! empty( $f['anchor'] ) ? ' id="' . $f['anchor'] . '"' : '' ) . ( 'section' === $tag ? ' aria-label="' . esc_attr( $label ) . '"' : '' ) . '>';
		$bg    = $f['style']['background'] ?? null;
		if ( is_array( $bg ) && 'video' === ( $bg['type'] ?? '' ) ) {
			$src    = $this->doc['assets'][ $bg['assetId'] ]['src'] ?? null;
			$poster = isset( $bg['posterAssetId'] ) ? ( $this->doc['assets'][ $bg['posterAssetId'] ]['src'] ?? null ) : null;
			if ( $src ) {
				$out .= '<div class="vx-flow__bg" aria-hidden="true"><video src="' . esc_url( $src ) . '" muted loop playsinline autoplay preload="metadata"' . ( $poster ? ' poster="' . esc_url( $poster ) . '"' : '' ) . '></video></div>';
			}
		}
		foreach ( (array) $f['children'] as $n ) {
			$out .= $this->node( $n );
		}
		return $out . '</' . $tag . '>';
	}

	/**
	 * Entrance motion payload.
	 *
	 * @param array<int,array<string,mixed>> $scenes Scenes.
	 * @return array<int,array<string,mixed>>
	 */
	public static function motion_payload( array $scenes ): array {
		$out = array();
		foreach ( $scenes as $scene ) {
			if ( 'flow' !== ( $scene['layout'] ?? '' ) || empty( $scene['flow'] ) ) {
				continue;
			}
			foreach ( self::walk( (array) $scene['flow']['children'] ) as $n ) {
				if ( ! empty( $n['motion'] ) ) {
					$out[] = array(
						'id' => $n['id'],
						'm'  => $n['motion'],
					);
				}
			}
		}
		return $out;
	}

	/**
	 * Font families used by flow content and font tokens.
	 *
	 * @param array<string,mixed> $doc Document.
	 * @return string[]
	 */
	public static function fonts( array $doc ): array {
		$set   = array();
		$clean = static fn( $v ) => trim( str_replace( array( "'", '"' ), '', explode( ',', (string) $v )[0] ) );
		foreach ( (array) ( $doc['tokens']['font'] ?? array() ) as $v ) {
			$set[ $clean( $v ) ] = true;
		}
		foreach ( (array) $doc['scenes'] as $scene ) {
			if ( empty( $scene['flow'] ) ) {
				continue;
			}
			foreach ( self::walk( (array) $scene['flow']['children'] ) as $n ) {
				$styles = array_merge( array( $n['style'] ?? array() ), array_values( (array) ( $n['overrides'] ?? array() ) ) );
				foreach ( $styles as $st ) {
					$f = $st['fontFamily'] ?? null;
					if ( is_string( $f ) && 0 !== strpos( $f, 'var(' ) ) {
						$set[ $clean( $f ) ] = true;
					}
				}
			}
		}
		return array_keys( $set );
	}
}
