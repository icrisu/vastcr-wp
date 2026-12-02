<?php
/**
 * REST route registration.
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Controllers\Rest\ProjectsController;
use Vastcr\Controllers\Rest\StudioController;
use Vastcr\Controllers\Rest\ConnectionController;
use Vastcr\Controllers\Rest\CloudController;
use Vastcr\Controllers\Rest\TemplatesController;
use Vastcr\Controllers\Rest\PagesController;
use Vastcr\Controllers\Rest\ThemeController;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Registers the vastcr/v1 namespace.
 */
class ActionRest implements IHook {

	public const CONTROLLERS = array(
		ProjectsController::class,
		StudioController::class,
		ConnectionController::class,
		CloudController::class,
		TemplatesController::class,
		PagesController::class,
		ThemeController::class,
	);

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action(
			'rest_api_init',
			static function () {
				foreach ( self::CONTROLLERS as $controller ) {
					if ( class_exists( $controller ) ) {
						$controller::register_routes();
					}
				}
			}
		);
	}
}
