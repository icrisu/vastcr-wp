<?php
/**
 * Hook class contract.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Every hook class registers its WordPress actions/filters in register().
 */
interface IHook {
	/**
	 * Adds the actions/filters.
	 */
	public static function register(): void;
}
