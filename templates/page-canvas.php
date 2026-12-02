<?php
/**
 * Canvas template for VASTCR pages: the theme's <head> assets and footer hooks, but no
 * theme header, footer or content wrappers. Part of the plugin (not generated).
 *
 * @package Vastcr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}
?><!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo( 'charset' ); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<?php wp_head(); ?>
</head>
<body <?php body_class( 'vastcr-canvas' ); ?>>
<?php wp_body_open(); ?>
<main id="vastcr-main" class="vastcr-canvas__main">
<?php echo \Vastcr\Services\PageService::prepared(); // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- rendered by Renderer from a validated document; every value is escaped there. ?>
</main>
<?php wp_footer(); ?>
</body>
</html>
