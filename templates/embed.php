<?php
/**
 * Document inside the iframe on another website. No wp_head() or wp_footer(): the theme's
 * styles, cookie banners, chat widgets and the admin bar do not belong in an embed.
 *
 * @package Vastcr
 *
 * @var int    $id           Project or page id.
 * @var string $vastcr_embed Rendered markup.
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?><!DOCTYPE html>
<html <?php language_attributes(); ?> data-vx-embed>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title><?php echo esc_html( wp_strip_all_tags( get_the_title( $id ) ) ); ?></title>
<?php // Links, checkout and add to cart open in the whole window, where the shop's cookies work. ?>
<base target="_top">
<style>html,body{margin:0;padding:0;background:transparent}body{display:flow-root}</style>
<?php
wp_print_styles( array( 'vastcr-stage' ) );
wp_print_script_tag(
	array(
		'type' => 'module',
		'src'  => add_query_arg( 'ver', \Vastcr\Hooks\ActionEnqueue::asset_version( 'player.js' ), VASTCR_URL . '/assets/build/player.js' ),
	)
);
?>
</head>
<body>
<?php echo $vastcr_embed; // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- rendered by Renderer from a validated document; every value is escaped there. ?>

</body>
</html>
