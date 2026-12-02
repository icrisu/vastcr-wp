<?php
/**
 * Flow parity helper: renders a fixture with FlowRenderer (no live Woo data).
 * Run through bin/flow-parity.ts: wp eval-file tests/php/flow-render.php in.json out.json
 */

// phpcs:ignoreFile
defined( 'ABSPATH' ) || exit;
use Vastcr\Services\DocumentValidator;
use Vastcr\Services\FlowRenderer;

$in    = json_decode( file_get_contents( $args[0] ), true );
$doc   = $in['doc'];
$ctx   = array_merge( $in['ctx'], array( 'live' => false ) );
$check = DocumentValidator::validate( $doc );
$r     = new FlowRenderer( $doc, $ctx );
$html  = array();
foreach ( $doc['scenes'] as $scene ) {
	$html[] = $r->section( $scene );
}
file_put_contents(
	$args[1],
	wp_json_encode(
		array(
			'css'    => $r->css( $doc['scenes'] ),
			'html'   => implode( "\n", $html ),
			'valid'  => ! is_wp_error( $check ),
			'issues' => is_wp_error( $check ) ? $check->get_error_data() : null,
		)
	)
);
