<?php
/**
 * Hook registry.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Explicit list of hook classes: easy to audit and debug.
 */
class HooksFactory {

	public const HOOK_CLASSES = array(
		ActionSchema::class,
		ActionCpt::class,
		ActionEmbed::class,
		ActionPages::class,
		ActionExperiments::class,
		ActionRest::class,
		ActionAdminMenu::class,
		ActionEnqueue::class,
		ActionBlocks::class,
		ActionShortcode::class,
		ActionProjectCleanup::class,
		ActionPrivacy::class,
	);

	/**
	 * Registers every hook class.
	 */
	public static function register_hooks(): void {
		foreach ( self::HOOK_CLASSES as $hook_class ) {
			$hook_class::register();
		}
	}
}
