<?php
/**
 * A/B experiments on VASTCR pages.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Database\Schema;
use Vastcr\Models\Page;
use Vastcr\Models\Project;
use Vastcr\Repositories\DocumentRepository;
use WP_Error;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * One experiment per page, stored in post meta. Variant B, C, D are private child
 * projects (post_parent = page) holding their own document; variant A is the page.
 *
 * Visitors are assigned server-side with a sticky first-party cookie (no personal data);
 * counts are aggregated per day in the vastcr_stats table.
 */
class ExperimentService {

	public const META    = '_vastcr_experiment';
	public const COOKIE  = 'vx_ab_';
	public const GOALS   = array( 'click', 'form', 'scroll', 'add_to_cart', 'purchase' );
	public const LETTERS = array( 'a', 'b', 'c', 'd' );

	/**
	 * Experiment of a page or null.
	 *
	 * @param int $page_id Page id.
	 * @return array<string,mixed>|null
	 */
	public static function get( int $page_id ): ?array {
		$e = get_post_meta( $page_id, self::META, true );
		return is_array( $e ) && ! empty( $e['id'] ) ? $e : null;
	}

	/**
	 * Saves the experiment.
	 *
	 * @param int                 $page_id Page id.
	 * @param array<string,mixed> $e       Experiment.
	 */
	private static function put( int $page_id, array $e ): void {
		update_post_meta( $page_id, self::META, $e );
	}

	/**
	 * Whether a test is running on the page.
	 *
	 * @param int $page_id Page id.
	 */
	public static function running( int $page_id ): bool {
		$e = self::get( $page_id );
		return $e && 'running' === $e['status'];
	}

	/**
	 * Likely a crawler (served the original, never counted).
	 */
	public static function is_bot(): bool {
		$ua = isset( $_SERVER['HTTP_USER_AGENT'] ) ? strtolower( sanitize_text_field( wp_unslash( $_SERVER['HTTP_USER_AGENT'] ) ) ) : '';
		return '' === $ua || (bool) preg_match( '/bot|crawl|spider|slurp|preview|facebookexternalhit|embedly|lighthouse|headless|curl|wget|python|monitor/', $ua );
	}

	/**
	 * Variant for the current visitor (sets the sticky cookie on first visit) with its
	 * published document. Null when no test runs (render the page normally).
	 *
	 * @param int $page_id Page id.
	 * @return array{experiment:string,variant:string,doc:array<string,mixed>}|null
	 */
	public static function assign( int $page_id ): ?array {
		$e = self::get( $page_id );
		if ( ! $e || 'running' !== $e['status'] ) {
			return null;
		}
		$variants = array_values( array_filter( (array) $e['variants'], static fn( $v ) => (int) $v['weight'] > 0 ) );
		if ( ! $variants ) {
			return null;
		}
		$cookie = self::COOKIE . $e['id'];
		$chosen = null;
		$bot    = self::is_bot();
		if ( $bot ) {
			return null; // Crawlers always get the original page, untracked and without experiment markup.
		}
		if ( ! $bot && isset( $_COOKIE[ $cookie ] ) ) {
			$want = sanitize_key( wp_unslash( $_COOKIE[ $cookie ] ) );
			foreach ( $variants as $v ) {
				if ( $v['id'] === $want ) {
					$chosen = $v;
				}
			}
		}
		$new = false;
		if ( ! $chosen ) {
			if ( $bot ) {
				$chosen = $e['variants'][0];
			} else {
				$total = array_sum( array_map( static fn( $v ) => (int) $v['weight'], $variants ) );
				$roll  = wp_rand( 1, max( 1, $total ) );
				foreach ( $variants as $v ) {
					$roll -= (int) $v['weight'];
					if ( $roll <= 0 ) {
						$chosen = $v;
						break;
					}
				}
				$chosen = $chosen ?? $variants[0];
				$new    = true;
				if ( ! headers_sent() ) {
					setcookie(
						$cookie,
						$chosen['id'],
						array(
							'expires'  => time() + 60 * DAY_IN_SECONDS,
							'path'     => COOKIEPATH ? COOKIEPATH : '/',
							'secure'   => is_ssl(),
							'httponly' => false,
							'samesite' => 'Lax',
						)
					);
					$_COOKIE[ $cookie ] = $chosen['id'];
				}
			}
		}
		$doc = empty( $chosen['docId'] ) ? DocumentRepository::get_published( $page_id ) : DocumentRepository::get_published( (int) $chosen['docId'] );
		if ( ! is_array( $doc ) ) {
			$doc = DocumentRepository::get_published( $page_id );
		}
		if ( ! is_array( $doc ) ) {
			return null;
		}
		if ( ! $bot ) {
			self::count( $e['id'], $chosen['id'], 'view' );
			if ( $new ) {
				self::count( $e['id'], $chosen['id'], 'visitor' );
			}
		}
		return array(
			'experiment' => (string) $e['id'],
			'variant'    => (string) $chosen['id'],
			'doc'        => $doc,
		);
	}

	/**
	 * Increments a daily counter.
	 *
	 * @param string $exp     Experiment id.
	 * @param string $variant Variant id.
	 * @param string $metric  view|visitor|goal:<id>|revenue.
	 * @param int    $by      Amount.
	 */
	public static function count( string $exp, string $variant, string $metric, int $by = 1 ): void {
		global $wpdb;
		$wpdb->query( // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- aggregated counters, custom table.
			$wpdb->prepare(
				'INSERT INTO %i (exp_id, variant, day, metric, count) VALUES (%s, %s, %s, %s, %d) ON DUPLICATE KEY UPDATE count = count + VALUES(count)',
				Schema::table( 'stats' ),
				substr( $exp, 0, 40 ),
				substr( $variant, 0, 8 ),
				gmdate( 'Y-m-d' ),
				substr( $metric, 0, 60 ),
				$by
			)
		);
	}

	/**
	 * Records a goal beacon (validated against the running experiment and the cookie).
	 *
	 * @param string $exp     Experiment id.
	 * @param string $variant Variant id.
	 * @param string $goal    Goal id.
	 */
	public static function track( string $exp, string $variant, string $goal ): bool {
		if ( self::is_bot() ) {
			return false;
		}
		$page_id = self::page_of( $exp );
		$e       = $page_id ? self::get( $page_id ) : null;
		if ( ! $e || 'running' !== $e['status'] ) {
			return false;
		}
		$cookie = self::COOKIE . $exp;
		if ( ! isset( $_COOKIE[ $cookie ] ) || sanitize_key( wp_unslash( $_COOKIE[ $cookie ] ) ) !== $variant ) {
			return false;
		}
		if ( ! in_array( $goal, array_column( (array) $e['goals'], 'id' ), true ) ) {
			return false;
		}
		// Light rate limit per visitor fingerprint (hashed, never stored raw).
		$ip  = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : '';
		$key = 'vastcr_t_' . substr( md5( $ip . '|' . $exp ), 0, 20 );
		$n   = (int) get_transient( $key );
		if ( $n > 60 ) {
			return false;
		}
		set_transient( $key, $n + 1, MINUTE_IN_SECONDS );
		self::count( $exp, $variant, 'goal:' . $goal );
		return true;
	}

	/**
	 * Page id of an experiment id.
	 *
	 * @param string $exp Experiment id.
	 */
	public static function page_of( string $exp ): int {
		$found = get_posts(
			array(
				'post_type'      => Page::POST_TYPE,
				'post_status'    => 'any',
				'posts_per_page' => 1,
				'fields'         => 'ids',
				'meta_key'       => '_vastcr_experiment_id', // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_key -- single indexed lookup.
				'meta_value'     => $exp, // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_value
			)
		);
		return $found ? (int) $found[0] : 0;
	}

	/**
	 * Creates an experiment with the original (A) and a copy of it (B).
	 *
	 * @param int                 $page_id Page id.
	 * @param array<string,mixed> $input   name, goals, primaryGoal.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function create( int $page_id, array $input ) {
		$post = ProjectService::editable( $page_id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		if ( Page::POST_TYPE !== $post->post_type ) {
			return new WP_Error( 'vastcr_not_page', __( 'A/B tests run on pages.', 'vastcr' ), array( 'status' => 400 ) );
		}
		$cur = self::get( $page_id );
		if ( $cur && in_array( $cur['status'], array( 'draft', 'running', 'paused' ), true ) ) {
			return new WP_Error( 'vastcr_experiment_exists', __( 'This page already has an A/B test.', 'vastcr' ), array( 'status' => 409 ) );
		}
		$goals = self::clean_goals( $input['goals'] ?? array() );
		if ( ! $goals ) {
			$goals = array(
				array(
					'id'    => 'g_click',
					'type'  => 'click',
					'label' => __( 'Any button click', 'vastcr' ),
				),
			);
		}
		$e = array(
			'id'          => 'e' . strtolower( wp_generate_password( 9, false, false ) ),
			'name'        => sanitize_text_field( (string) ( $input['name'] ?? __( 'A/B test', 'vastcr' ) ) ),
			'status'      => 'draft',
			'variants'    => array(
				array(
					'id'     => 'a',
					'name'   => __( 'Original', 'vastcr' ),
					'docId'  => 0,
					'weight' => 50,
				),
			),
			'goals'       => $goals,
			'primaryGoal' => $goals[0]['id'],
			'createdAt'   => gmdate( 'c' ),
			'startedAt'   => null,
			'endedAt'     => null,
			'winner'      => null,
		);
		update_post_meta( $page_id, '_vastcr_experiment_id', $e['id'] );
		self::put( $page_id, $e );
		$res = self::add_variant( $page_id, 'a' );
		return is_wp_error( $res ) ? $res : self::get( $page_id );
	}

	/**
	 * Adds a variant cloned from another (up to 4 variants).
	 *
	 * @param int    $page_id Page id.
	 * @param string $from    Variant id to copy.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function add_variant( int $page_id, string $from = 'a' ) {
		$e = self::get( $page_id );
		if ( ! $e || 'draft' !== $e['status'] ) {
			return new WP_Error( 'vastcr_experiment_state', __( 'Variants can be added before the test starts.', 'vastcr' ), array( 'status' => 409 ) );
		}
		if ( count( $e['variants'] ) >= 4 ) {
			return new WP_Error( 'vastcr_experiment_full', __( 'A test can have at most 4 variants.', 'vastcr' ), array( 'status' => 400 ) );
		}
		$source = null;
		foreach ( $e['variants'] as $v ) {
			if ( $v['id'] === $from ) {
				$source = $v;
			}
		}
		$row = DocumentRepository::get( $source && ! empty( $source['docId'] ) ? (int) $source['docId'] : $page_id );
		if ( ! $row ) {
			return new WP_Error( 'vastcr_not_found', __( 'Page document missing.', 'vastcr' ), array( 'status' => 404 ) );
		}
		$letter               = self::LETTERS[ count( $e['variants'] ) ];
		$name                 = sprintf( /* translators: %s: variant letter. */ __( 'Variant %s', 'vastcr' ), strtoupper( $letter ) );
		$doc                  = $row['doc'];
		$doc['meta']['title'] = get_the_title( $page_id ) . ' — ' . $name;
		$vid                  = wp_insert_post(
			array(
				'post_type'   => Project::POST_TYPE,
				'post_status' => 'draft',
				'post_parent' => $page_id,
				'post_title'  => $doc['meta']['title'],
				'post_author' => get_current_user_id(),
			),
			true
		);
		if ( is_wp_error( $vid ) ) {
			return $vid;
		}
		update_post_meta( $vid, '_vastcr_type', 'page' );
		update_post_meta( $vid, '_vastcr_variant_of', $page_id );
		DocumentRepository::insert_row( (int) $vid, $doc, 'experiment' );
		$e['variants'][] = array(
			'id'     => $letter,
			'name'   => $name,
			'docId'  => (int) $vid,
			'weight' => 50,
		);
		self::put( $page_id, self::even_weights( $e ) );
		return self::get( $page_id );
	}

	/**
	 * Equal traffic split.
	 *
	 * @param array<string,mixed> $e Experiment.
	 * @return array<string,mixed>
	 */
	private static function even_weights( array $e ): array {
		$n = count( $e['variants'] );
		foreach ( $e['variants'] as $i => $v ) {
			$e['variants'][ $i ]['weight'] = (int) floor( 100 / $n ) + ( $i < 100 % $n ? 1 : 0 );
		}
		return $e;
	}

	/**
	 * Sanitises goals.
	 *
	 * @param mixed $goals Raw goals.
	 * @return array<int,array<string,mixed>>
	 */
	private static function clean_goals( $goals ): array {
		$out = array();
		foreach ( array_slice( (array) $goals, 0, 8 ) as $g ) {
			if ( ! is_array( $g ) || ! in_array( $g['type'] ?? '', self::GOALS, true ) ) {
				continue;
			}
			$out[] = array_filter(
				array(
					'id'     => preg_match( '/^[a-z0-9_-]{1,40}$/i', (string) ( $g['id'] ?? '' ) ) ? (string) $g['id'] : 'g_' . strtolower( wp_generate_password( 6, false, false ) ),
					'type'   => $g['type'],
					'label'  => sanitize_text_field( (string) ( $g['label'] ?? $g['type'] ) ),
					'nodeId' => isset( $g['nodeId'] ) && preg_match( '/^[A-Za-z0-9_-]{1,64}$/', (string) $g['nodeId'] ) ? (string) $g['nodeId'] : null,
					'depth'  => isset( $g['depth'] ) ? min( 100, max( 10, (int) $g['depth'] ) ) : null,
				),
				static fn( $v ) => null !== $v
			);
		}
		return $out;
	}

	/**
	 * Updates name, goals, primary goal and weights.
	 *
	 * @param int                 $page_id Page id.
	 * @param array<string,mixed> $input   Patch.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function update( int $page_id, array $input ) {
		$post = ProjectService::editable( $page_id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$e = self::get( $page_id );
		if ( ! $e ) {
			return new WP_Error( 'vastcr_not_found', __( 'No A/B test on this page.', 'vastcr' ), array( 'status' => 404 ) );
		}
		if ( isset( $input['name'] ) ) {
			$e['name'] = sanitize_text_field( (string) $input['name'] );
		}
		if ( isset( $input['goals'] ) && 'draft' === $e['status'] ) {
			$goals = self::clean_goals( $input['goals'] );
			if ( $goals ) {
				$e['goals'] = $goals;
			}
		}
		if ( isset( $input['primaryGoal'] ) && in_array( $input['primaryGoal'], array_column( $e['goals'], 'id' ), true ) ) {
			$e['primaryGoal'] = (string) $input['primaryGoal'];
		}
		if ( ! in_array( $e['primaryGoal'], array_column( $e['goals'], 'id' ), true ) ) {
			$e['primaryGoal'] = $e['goals'][0]['id'];
		}
		if ( isset( $input['weights'] ) && is_array( $input['weights'] ) ) {
			foreach ( $e['variants'] as $i => $v ) {
				if ( isset( $input['weights'][ $v['id'] ] ) ) {
					$e['variants'][ $i ]['weight'] = min( 100, max( 0, (int) $input['weights'][ $v['id'] ] ) );
				}
			}
		}
		if ( isset( $input['variantNames'] ) && is_array( $input['variantNames'] ) ) {
			foreach ( $e['variants'] as $i => $v ) {
				if ( isset( $input['variantNames'][ $v['id'] ] ) ) {
					$e['variants'][ $i ]['name'] = mb_substr( sanitize_text_field( (string) $input['variantNames'][ $v['id'] ] ), 0, 60 );
				}
			}
		}
		self::put( $page_id, $e );
		return $e;
	}

	/**
	 * Starts (publishes the page and every variant), pauses or resumes.
	 *
	 * @param int    $page_id Page id.
	 * @param string $action  start|pause.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function set_status( int $page_id, string $action ) {
		$post = ProjectService::editable( $page_id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		if ( ! current_user_can( 'publish_posts' ) ) {
			return new WP_Error( 'vastcr_forbidden', __( 'Your WordPress user cannot publish.', 'vastcr' ), array( 'status' => rest_authorization_required_code() ) );
		}
		$e = self::get( $page_id );
		if ( ! $e || 'completed' === $e['status'] ) {
			return new WP_Error( 'vastcr_experiment_state', __( 'No active A/B test on this page.', 'vastcr' ), array( 'status' => 409 ) );
		}
		if ( 'start' === $action ) {
			if ( count( $e['variants'] ) < 2 ) {
				return new WP_Error( 'vastcr_experiment_variants', __( 'Add at least one variant before starting.', 'vastcr' ), array( 'status' => 400 ) );
			}
			foreach ( $e['variants'] as $v ) {
				$res = DocumentRepository::publish( empty( $v['docId'] ) ? $page_id : (int) $v['docId'] );
				if ( is_wp_error( $res ) ) {
					return $res;
				}
				if ( ! empty( $v['docId'] ) ) {
					// Variants stay private posts; publish() made them public.
					wp_update_post(
						array(
							'ID'          => (int) $v['docId'],
							'post_status' => 'private',
						)
					);
				}
			}
			$e['status']    = 'running';
			$e['startedAt'] = $e['startedAt'] ?? gmdate( 'c' );
		} else {
			$e['status'] = 'paused';
		}
		self::put( $page_id, $e );
		return $e;
	}

	/**
	 * Ends the test: the winning variant's document becomes the page (new revision,
	 * published); other variants are moved to the trash.
	 *
	 * @param int    $page_id Page id.
	 * @param string $winner  Variant id.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function declare_winner( int $page_id, string $winner ) {
		$post = ProjectService::editable( $page_id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$e = self::get( $page_id );
		if ( ! $e ) {
			return new WP_Error( 'vastcr_not_found', __( 'No A/B test on this page.', 'vastcr' ), array( 'status' => 404 ) );
		}
		$win = null;
		foreach ( $e['variants'] as $v ) {
			if ( $v['id'] === $winner ) {
				$win = $v;
			}
		}
		if ( ! $win ) {
			return new WP_Error( 'vastcr_bad_variant', __( 'Unknown variant.', 'vastcr' ), array( 'status' => 400 ) );
		}
		if ( ! empty( $win['docId'] ) ) {
			$row  = DocumentRepository::get( (int) $win['docId'] );
			$page = DocumentRepository::get( $page_id );
			if ( ! $row || ! $page ) {
				return new WP_Error( 'vastcr_not_found', __( 'Variant document missing.', 'vastcr' ), array( 'status' => 404 ) );
			}
			$doc                  = $row['doc'];
			$doc['id']            = $page['doc']['id'];
			$doc['meta']['title'] = $page['doc']['meta']['title'];
			$saved                = DocumentRepository::save( $page_id, $doc, null, 'experiment' );
			if ( is_wp_error( $saved ) ) {
				return $saved;
			}
			DocumentRepository::publish( $page_id );
		}
		foreach ( $e['variants'] as $v ) {
			if ( ! empty( $v['docId'] ) ) {
				wp_trash_post( (int) $v['docId'] );
			}
		}
		$e['status']  = 'completed';
		$e['winner']  = $winner;
		$e['endedAt'] = gmdate( 'c' );
		self::put( $page_id, $e );
		return $e;
	}

	/**
	 * Removes a draft or completed experiment (variants are trashed).
	 *
	 * @param int $page_id Page id.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function delete( int $page_id ) {
		$post = ProjectService::editable( $page_id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$e = self::get( $page_id );
		if ( $e ) {
			foreach ( $e['variants'] as $v ) {
				if ( ! empty( $v['docId'] ) && 'trash' !== get_post_status( (int) $v['docId'] ) ) {
					wp_trash_post( (int) $v['docId'] );
				}
			}
		}
		delete_post_meta( $page_id, self::META );
		delete_post_meta( $page_id, '_vastcr_experiment_id' );
		return array( 'deleted' => true );
	}

	/**
	 * Totals and daily series per variant and metric.
	 *
	 * @param string $exp Experiment id.
	 * @return array{totals:array<string,array<string,int>>,daily:array<int,array<string,mixed>>}
	 */
	public static function stats( string $exp ): array {
		global $wpdb;
		$rows   = $wpdb->get_results( $wpdb->prepare( 'SELECT variant, day, metric, count FROM %i WHERE exp_id = %s ORDER BY day ASC', Schema::table( 'stats' ), $exp ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
		$totals = array();
		$daily  = array();
		foreach ( (array) $rows as $r ) {
			$totals[ $r['variant'] ][ $r['metric'] ] = ( $totals[ $r['variant'] ][ $r['metric'] ] ?? 0 ) + (int) $r['count'];
			$daily[]                                 = array(
				'variant' => $r['variant'],
				'day'     => $r['day'],
				'metric'  => $r['metric'],
				'count'   => (int) $r['count'],
			);
		}
		return array(
			'totals' => $totals,
			'daily'  => $daily,
		);
	}

	/**
	 * Credits a WooCommerce order to the visitor's running experiments (purchase goals
	 * and revenue). Called once per order when it is paid.
	 *
	 * @param int $order_id Order id.
	 */
	public static function credit_order( int $order_id ): void {
		if ( ! function_exists( 'wc_get_order' ) ) {
			return;
		}
		$order = wc_get_order( $order_id );
		if ( ! $order || $order->get_meta( '_vastcr_ab_counted' ) ) {
			return;
		}
		$ab = $order->get_meta( '_vastcr_ab' );
		if ( ! is_array( $ab ) || ! $ab ) {
			return;
		}
		foreach ( $ab as $exp => $variant ) {
			$page_id = self::page_of( (string) $exp );
			$e       = $page_id ? self::get( $page_id ) : null;
			if ( ! $e || ! in_array( $e['status'], array( 'running', 'paused' ), true ) ) {
				continue;
			}
			foreach ( $e['goals'] as $g ) {
				if ( 'purchase' === $g['type'] ) {
					self::count( (string) $exp, (string) $variant, 'goal:' . $g['id'] );
				}
			}
			self::count( (string) $exp, (string) $variant, 'revenue', (int) round( (float) $order->get_total() * 100 ) );
		}
		$order->update_meta_data( '_vastcr_ab_counted', 1 );
		$order->save();
	}

	/**
	 * Running experiments the current visitor takes part in (from cookies).
	 *
	 * @return array<string,string> experiment id => variant id.
	 */
	public static function visitor_experiments(): array {
		$out = array();
		foreach ( $_COOKIE as $k => $v ) {
			if ( is_string( $k ) && 0 === strpos( $k, self::COOKIE ) && is_string( $v ) ) {
				$exp = sanitize_key( substr( $k, strlen( self::COOKIE ) ) );
				if ( '' !== $exp ) {
					$out[ $exp ] = sanitize_key( wp_unslash( $v ) );
				}
			}
		}
		return array_slice( $out, 0, 10, true );
	}
}
