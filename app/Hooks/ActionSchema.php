<?php
/**
 * Runs table upgrades after plugin updates.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Database\Schema;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Activation hooks do not run on plugin updates, so check the schema version on load.
 */
class ActionSchema implements IHook {
	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( 'plugins_loaded', array( Schema::class, 'maybe_upgrade' ) );
	}
}
