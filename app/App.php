<?php
/**
 * Plugin bootstrap.
 *
 * @package Vastcr
 */

namespace Vastcr;

use Vastcr\Database\Schema;
use Vastcr\Hooks\HooksFactory;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Wires activation and registers every hook class.
 */
class App {

	/**
	 * Registers lifecycle hooks. Uninstall is handled by uninstall.php.
	 *
	 * @param string $file Main plugin file.
	 */
	public static function init( string $file ): void {
		register_activation_hook( $file, array( self::class, 'on_activate' ) );
	}

	/**
	 * Registers all hooks.
	 */
	public static function run(): void {
		HooksFactory::register_hooks();
	}

	/**
	 * Creates/updates the custom tables.
	 */
	public static function on_activate(): void {
		Schema::install();
	}
}
