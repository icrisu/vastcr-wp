<?php
/**
 * Project document persistence.
 *
 * @package Vastcr
 */

namespace Vastcr\Repositories;

use Vastcr\Database\Schema;
use Vastcr\Models\Page;
use Vastcr\Models\Project;
use Vastcr\Utils\Json;
use WP_Error;
use WP_Post;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Reads and writes documents with optimistic concurrency (revision numbers),
 * keeps a bounded revision history and a frozen "published" snapshot.
 */
class DocumentRepository {

	public const KEEP_REVISIONS = 30;

	/**
	 * Creates a project post + its first document.
	 *
	 * @param array<string,mixed> $doc    Validated document.
	 * @param string              $source studio|cloud|template.
	 * @return int|WP_Error Project ID.
	 */
	public static function create( array $doc, string $source = 'studio' ) {
		$post_id = wp_insert_post(
			array(
				'post_type'   => 'page' === ( $doc['type'] ?? '' ) ? Page::POST_TYPE : Project::POST_TYPE,
				'post_status' => 'draft',
				'post_title'  => sanitize_text_field( (string) ( $doc['meta']['title'] ?? __( 'Untitled project', 'vastcr' ) ) ),
				'post_author' => get_current_user_id(),
			),
			true
		);
		if ( is_wp_error( $post_id ) ) {
			return $post_id;
		}
		update_post_meta( $post_id, '_vastcr_type', sanitize_key( (string) ( $doc['type'] ?? 'landing' ) ) );
		self::insert_row( $post_id, $doc, $source );
		return $post_id;
	}

	/**
	 * Inserts the first document row of a post (project, page or experiment variant).
	 *
	 * @param int                 $post_id Post (or variant) id.
	 * @param array<string,mixed> $doc     Validated document.
	 * @param string              $source  Source.
	 */
	public static function insert_row( int $post_id, array $doc, string $source = 'studio' ): void {
		global $wpdb;
		$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery -- custom table.
			Schema::table( 'documents' ),
			array(
				'project_id'     => $post_id,
				'revision'       => 1,
				'schema_version' => (string) $doc['schema'],
				'doc'            => Json::encode( $doc ),
				'updated_by'     => get_current_user_id(),
				'updated_at'     => current_time( 'mysql', true ),
			),
			array( '%d', '%d', '%s', '%s', '%d', '%s' )
		);
		self::add_revision( $post_id, 1, $doc, $source );
	}

	/**
	 * Loads the current document row.
	 *
	 * @param int $project_id Project ID.
	 * @return array{doc: array<string,mixed>, revision: int, published_revision: ?int, published_at: ?string, updated_at: string}|null
	 */
	public static function get( int $project_id ): ?array {
		global $wpdb;
		$table = Schema::table( 'documents' );
		$row   = $wpdb->get_row( $wpdb->prepare( 'SELECT revision, doc, published_revision, published_at, updated_at FROM %i WHERE project_id = %d', $table, $project_id ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
		if ( ! $row ) {
			return null;
		}
		$doc = Json::decode( (string) $row['doc'] );
		if ( null === $doc ) {
			return null;
		}
		return array(
			'doc'                => $doc,
			'revision'           => (int) $row['revision'],
			'published_revision' => null !== $row['published_revision'] ? (int) $row['published_revision'] : null,
			'published_at'       => $row['published_at'],
			'updated_at'         => (string) $row['updated_at'],
		);
	}

	/**
	 * The published snapshot used by the frontend (null when never published).
	 *
	 * @param int $project_id Project ID.
	 * @return array<string,mixed>|null
	 */
	public static function get_published( int $project_id ): ?array {
		global $wpdb;
		$table = Schema::table( 'documents' );
		$raw   = $wpdb->get_var( $wpdb->prepare( 'SELECT published_doc FROM %i WHERE project_id = %d', $table, $project_id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
		return is_string( $raw ) && '' !== $raw ? Json::decode( $raw ) : null;
	}

	/**
	 * Saves a new revision if $expected_revision matches (optimistic concurrency).
	 *
	 * @param int                 $project_id        Project ID.
	 * @param array<string,mixed> $doc               Validated document.
	 * @param int|null            $expected_revision Revision the client edited (null = no check).
	 * @param string              $source            studio|cloud|template.
	 * @return int|WP_Error New revision.
	 */
	public static function save( int $project_id, array $doc, ?int $expected_revision, string $source = 'studio' ) {
		global $wpdb;
		$table   = Schema::table( 'documents' );
		$current = self::get( $project_id );
		if ( ! $current ) {
			return new WP_Error( 'vastcr_not_found', __( 'Project not found.', 'vastcr' ), array( 'status' => 404 ) );
		}
		if ( null !== $expected_revision && $expected_revision !== $current['revision'] ) {
			return new WP_Error(
				'vastcr_conflict',
				__( 'This project was changed elsewhere. Reload it and try again.', 'vastcr' ),
				array(
					'status'   => 409,
					'revision' => $current['revision'],
				)
			);
		}
		$next = $current['revision'] + 1;
		// Conditional update closes the race between the check above and the write.
		$updated = $wpdb->query( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
			$wpdb->prepare(
				'UPDATE %i SET revision = %d, schema_version = %s, doc = %s, updated_by = %d, updated_at = %s WHERE project_id = %d AND revision = %d',
				$table,
				$next,
				(string) $doc['schema'],
				Json::encode( $doc ),
				get_current_user_id(),
				current_time( 'mysql', true ),
				$project_id,
				$current['revision']
			)
		);
		if ( 1 !== $updated ) {
			return new WP_Error( 'vastcr_conflict', __( 'This project was changed elsewhere. Reload it and try again.', 'vastcr' ), array( 'status' => 409 ) );
		}
		$title = sanitize_text_field( (string) ( $doc['meta']['title'] ?? '' ) );
		$post  = get_post( $project_id );
		if ( $post instanceof WP_Post && '' !== $title && $post->post_title !== $title ) {
			wp_update_post(
				array(
					'ID'         => $project_id,
					'post_title' => $title,
				)
			);
		}
		update_post_meta( $project_id, '_vastcr_type', sanitize_key( (string) ( $doc['type'] ?? 'landing' ) ) );
		self::add_revision( $project_id, $next, $doc, $source );
		return $next;
	}

	/**
	 * Freezes the current document as the published version.
	 *
	 * @param int $project_id Project ID.
	 * @return int|WP_Error Published revision.
	 */
	public static function publish( int $project_id ) {
		$current = self::get( $project_id );
		if ( ! $current ) {
			return new WP_Error( 'vastcr_not_found', __( 'Project not found.', 'vastcr' ), array( 'status' => 404 ) );
		}
		global $wpdb;
		$wpdb->update( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
			Schema::table( 'documents' ),
			array(
				'published_revision' => $current['revision'],
				'published_doc'      => Json::encode( $current['doc'] ),
				'published_at'       => current_time( 'mysql', true ),
			),
			array( 'project_id' => $project_id ),
			array( '%d', '%s', '%s' ),
			array( '%d' )
		);
		wp_update_post(
			array(
				'ID'          => $project_id,
				'post_status' => 'publish',
			)
		);
		wp_cache_delete( 'vastcr_render_' . $project_id, 'vastcr' );
		do_action( 'vastcr_project_published', $project_id, $current['revision'] );
		return $current['revision'];
	}

	/**
	 * Removes the published snapshot (the embed renders nothing for visitors).
	 *
	 * @param int $project_id Project ID.
	 */
	public static function unpublish( int $project_id ): void {
		global $wpdb;
		$wpdb->update( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
			Schema::table( 'documents' ),
			array(
				'published_revision' => null,
				'published_doc'      => null,
				'published_at'       => null,
			),
			array( 'project_id' => $project_id )
		);
		wp_update_post(
			array(
				'ID'          => $project_id,
				'post_status' => 'draft',
			)
		);
	}

	/**
	 * Revision list (newest first).
	 *
	 * @param int $project_id Project ID.
	 * @return array<int,array{revision:int,source:string,created_at:string,created_by:int}>
	 */
	public static function revisions( int $project_id ): array {
		global $wpdb;
		$table = Schema::table( 'revisions' );
		$rows  = $wpdb->get_results( $wpdb->prepare( 'SELECT revision, source, created_at, created_by FROM %i WHERE project_id = %d ORDER BY revision DESC', $table, $project_id ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
		return array_map(
			static fn( $r ) => array(
				'revision'   => (int) $r['revision'],
				'source'     => (string) $r['source'],
				'created_at' => (string) $r['created_at'],
				'created_by' => (int) $r['created_by'],
			),
			(array) $rows
		);
	}

	/**
	 * One stored revision document.
	 *
	 * @param int $project_id Project ID.
	 * @param int $revision   Revision.
	 * @return array<string,mixed>|null
	 */
	public static function revision_doc( int $project_id, int $revision ): ?array {
		global $wpdb;
		$table = Schema::table( 'revisions' );
		$raw   = $wpdb->get_var( $wpdb->prepare( 'SELECT doc FROM %i WHERE project_id = %d AND revision = %d', $table, $project_id, $revision ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
		return is_string( $raw ) ? Json::decode( $raw ) : null;
	}

	/**
	 * Deletes all rows of a project (called when the post is deleted).
	 *
	 * @param int $project_id Project ID.
	 */
	public static function delete( int $project_id ): void {
		global $wpdb;
		$wpdb->delete( Schema::table( 'documents' ), array( 'project_id' => $project_id ), array( '%d' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
		$wpdb->delete( Schema::table( 'revisions' ), array( 'project_id' => $project_id ), array( '%d' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery
	}

	/**
	 * Stores a revision and prunes old ones.
	 *
	 * @param int                 $project_id Project ID.
	 * @param int                 $revision   Revision.
	 * @param array<string,mixed> $doc        Document.
	 * @param string              $source     Source.
	 */
	private static function add_revision( int $project_id, int $revision, array $doc, string $source ): void {
		global $wpdb;
		$table = Schema::table( 'revisions' );
		$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery
			$table,
			array(
				'project_id' => $project_id,
				'revision'   => $revision,
				'doc'        => Json::encode( $doc ),
				'source'     => sanitize_key( $source ),
				'created_by' => get_current_user_id(),
				'created_at' => current_time( 'mysql', true ),
			),
			array( '%d', '%d', '%s', '%s', '%d', '%s' )
		);
		$wpdb->query( $wpdb->prepare( 'DELETE FROM %i WHERE project_id = %d AND revision <= %d', $table, $project_id, $revision - self::KEEP_REVISIONS ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
	}
}
