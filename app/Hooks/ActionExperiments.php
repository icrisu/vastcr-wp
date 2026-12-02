<?php
/**
 * A/B test goals that happen outside the page (WooCommerce purchases).
 *
 * @package Vastcr
 */

namespace Vastcr\Hooks;

use Vastcr\Services\ExperimentService;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Stores the visitor's experiment variants on new orders, then credits purchase goals
 * and revenue once the order is paid (classic and block checkout).
 */
class ActionExperiments implements IHook {

	/**
	 * Hooks.
	 */
	public static function register(): void {
		add_action( 'woocommerce_checkout_order_created', array( self::class, 'tag_order' ) );
		add_action( 'woocommerce_store_api_checkout_order_processed', array( self::class, 'tag_order' ) );
		add_action( 'woocommerce_payment_complete', array( ExperimentService::class, 'credit_order' ) );
		add_action( 'woocommerce_order_status_processing', array( ExperimentService::class, 'credit_order' ) );
		add_action( 'woocommerce_order_status_completed', array( ExperimentService::class, 'credit_order' ) );
	}

	/**
	 * Remembers the variants on the order.
	 *
	 * @param mixed $order WC_Order.
	 */
	public static function tag_order( $order ): void {
		if ( ! is_object( $order ) || ! method_exists( $order, 'update_meta_data' ) ) {
			return;
		}
		$ab = ExperimentService::visitor_experiments();
		if ( $ab ) {
			$order->update_meta_data( '_vastcr_ab', $ab );
			$order->save();
		}
	}
}
