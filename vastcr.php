<?php
/**
 * Plugin Name:       VASTCR — AI Creative Studio
 * Plugin URI:        https://vastcr.com
 * Description:       A premium visual creative studio for WordPress: design animated lookbooks, landing pages, sliders, social creatives and product ads, and let AI agents create them for you.
 * Version:           0.1.0
 * Requires at least: 6.5
 * Requires PHP:      8.1
 * Author:            VASTCR
 * Author URI:        https://vastcr.com
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       vastcr
 * Domain Path:       /languages
 *
 * @package Vastcr
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'VASTCR_VERSION', '0.1.0' );
define( 'VASTCR_FILE', __FILE__ );
define( 'VASTCR_PATH', plugin_dir_path( __FILE__ ) );
define( 'VASTCR_URL', plugins_url( '', __FILE__ ) );

if ( ! file_exists( VASTCR_PATH . 'vendor/autoload.php' ) ) {
	add_action(
		'admin_notices',
		static function () {
			echo '<div class="notice notice-error"><p>' . esc_html__( 'VASTCR is missing its autoloader. Please reinstall the plugin.', 'vastcr' ) . '</p></div>';
		}
	);
	return;
}

require VASTCR_PATH . 'vendor/autoload.php';

\Vastcr\App::init( __FILE__ );
\Vastcr\App::run();
