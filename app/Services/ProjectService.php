<?php
/**
 * Project use-cases shared by the Studio REST API and the Cloud API.
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Models\Page;
use Vastcr\Models\Project;
use Vastcr\Repositories\DocumentRepository;
use WP_Error;
use WP_Post;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Every method checks the CURRENT WordPress user's capabilities itself, so the same
 * guarantees hold whether the caller is Studio (cookie + nonce) or VASTCR Cloud
 * (signed request acting as the connection's bound user).
 */
class ProjectService {

	/**
	 * Loads a project the current user may edit.
	 *
	 * @param int $id Project ID.
	 * @return WP_Post|WP_Error
	 */
	public static function editable( int $id ) {
		$post = get_post( $id );
		if ( ! $post instanceof WP_Post || ! in_array( $post->post_type, Project::post_types(), true ) || 'trash' === $post->post_status ) {
			return new WP_Error( 'vastcr_not_found', __( 'Project not found.', 'vastcr' ), array( 'status' => 404 ) );
		}
		if ( ! current_user_can( 'edit_post', $id ) ) {
			return new WP_Error(
				'vastcr_forbidden',
				__( 'Your WordPress user cannot edit this project.', 'vastcr' ),
				array(
					'status'     => rest_authorization_required_code(),
					'capability' => 'edit_post',
				)
			);
		}
		return $post;
	}

	/**
	 * Lists projects visible to the current user.
	 *
	 * @param array<string,mixed> $args search, type, page, per_page.
	 * @return array<string,mixed>
	 */
	public static function list( array $args = array() ): array {
		$query_args = array(
			'post_type'      => Project::post_types(),
			'post_status'    => array( 'draft', 'publish' ),
			'posts_per_page' => min( 100, max( 1, (int) ( $args['per_page'] ?? 50 ) ) ),
			'paged'          => max( 1, (int) ( $args['page'] ?? 1 ) ),
			'post_parent'    => 0, // A/B variants are edited from their page.
			'orderby'        => 'modified',
			'order'          => 'DESC',
		);
		if ( ! empty( $args['search'] ) ) {
			$query_args['s'] = sanitize_text_field( (string) $args['search'] );
		}
		if ( ! empty( $args['type'] ) && in_array( $args['type'], Project::TYPES, true ) ) {
			$query_args['meta_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery.slow_db_query_meta_query -- small, indexed meta lookup on a private CPT.
				array(
					'key'   => '_vastcr_type',
					'value' => (string) $args['type'],
				),
			);
		}
		if ( ! current_user_can( 'edit_others_posts' ) ) {
			$query_args['author'] = get_current_user_id();
		}
		$query = new \WP_Query( $query_args );
		$items = array();
		foreach ( $query->posts as $post ) {
			$items[] = array_merge( self::summary( $post ), array( 'preview' => self::preview( $post->ID ) ) );
		}
		return array(
			'items' => $items,
			'total' => (int) $query->found_posts,
		);
	}

	/**
	 * Compact project description.
	 *
	 * @param WP_Post $post Post.
	 * @return array<string,mixed>
	 */
	public static function summary( WP_Post $post ): array {
		$row = DocumentRepository::get( $post->ID );
		return array(
			'id'                => $post->ID,
			'title'             => get_the_title( $post ),
			'type'              => (string) get_post_meta( $post->ID, '_vastcr_type', true ),
			'status'            => 'publish' === $post->post_status ? 'published' : 'draft',
			'revision'          => $row['revision'] ?? 0,
			'publishedRevision' => $row['published_revision'] ?? null,
			'hasUnpublished'    => $row && null !== $row['published_revision'] && $row['published_revision'] !== $row['revision'],
			'modified'          => get_post_modified_time( 'c', true, $post ),
			'author'            => get_the_author_meta( 'display_name', (int) $post->post_author ),
			'editUrl'           => admin_url( 'admin.php?page=vastcr#/project/' . $post->ID ),
			'shortcode'         => '[vastcr id="' . $post->ID . '"]',
			'scenes'            => isset( $row['doc']['scenes'] ) ? count( $row['doc']['scenes'] ) : 0,
			'isPage'            => Page::POST_TYPE === $post->post_type,
			'url'               => Page::POST_TYPE === $post->post_type ? (string) get_permalink( $post ) : null,
			'slug'              => Page::POST_TYPE === $post->post_type ? $post->post_name : null,
		);
	}

	/**
	 * Trimmed document for thumbnails: first scene on the base artboard only.
	 *
	 * @param int $id Project ID.
	 * @return array<string,mixed>|null
	 */
	public static function preview( int $id ): ?array {
		$row = DocumentRepository::get( $id );
		if ( ! $row || empty( $row['doc']['scenes'] ) ) {
			return null;
		}
		$doc              = $row['doc'];
		$doc['scenes']    = array( $doc['scenes'][0] );
		$doc['artboards'] = array( $doc['artboards'][0] );
		$doc['audio']     = array( 'tracks' => array() );
		return $doc;
	}

	/**
	 * Creates a project from a document.
	 *
	 * @param mixed  $doc    Document.
	 * @param string $source Source.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function create( $doc, string $source ) {
		if ( ! current_user_can( 'edit_posts' ) ) {
			return new WP_Error(
				'vastcr_forbidden',
				__( 'Your WordPress user cannot create projects.', 'vastcr' ),
				array(
					'status'     => rest_authorization_required_code(),
					'capability' => 'edit_posts',
				)
			);
		}
		$clean = DocumentValidator::validate( $doc );
		if ( is_wp_error( $clean ) ) {
			return $clean;
		}
		$id = DocumentRepository::create( $clean, $source );
		if ( is_wp_error( $id ) ) {
			return $id;
		}
		return self::get( $id );
	}

	/**
	 * Full project with document.
	 *
	 * @param int $id Project ID.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function get( int $id ) {
		$post = self::editable( $id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$row = DocumentRepository::get( $id );
		if ( ! $row ) {
			return new WP_Error( 'vastcr_not_found', __( 'Project document missing.', 'vastcr' ), array( 'status' => 404 ) );
		}
		return array_merge(
			self::summary( $post ),
			array(
				'doc'         => $row['doc'],
				'publishedAt' => $row['published_at'],
				'canPublish'  => current_user_can( 'publish_posts' ),
			)
		);
	}

	/**
	 * Saves a document with optimistic concurrency.
	 *
	 * @param int      $id       Project ID.
	 * @param mixed    $doc      Document.
	 * @param int|null $revision Expected revision.
	 * @param string   $source   Source.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function save( int $id, $doc, ?int $revision, string $source ) {
		$post = self::editable( $id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$clean = DocumentValidator::validate( $doc );
		if ( is_wp_error( $clean ) ) {
			return $clean;
		}
		$new = DocumentRepository::save( $id, $clean, $revision, $source );
		if ( is_wp_error( $new ) ) {
			return $new;
		}
		return array(
			'id'       => $id,
			'revision' => $new,
		);
	}

	/**
	 * Publishes (requires publish_posts in addition to edit_post).
	 *
	 * @param int $id Project ID.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function publish( int $id ) {
		$post = self::editable( $id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		if ( ! current_user_can( 'publish_posts' ) ) {
			return new WP_Error(
				'vastcr_forbidden',
				__( 'Your WordPress user cannot publish.', 'vastcr' ),
				array(
					'status'     => rest_authorization_required_code(),
					'capability' => 'publish_posts',
				)
			);
		}
		$rev = DocumentRepository::publish( $id );
		if ( is_wp_error( $rev ) ) {
			return $rev;
		}
		return array(
			'id'                => $id,
			'publishedRevision' => $rev,
			'shortcode'         => '[vastcr id="' . $id . '"]',
		);
	}

	/**
	 * Moves a project to the trash.
	 *
	 * @param int $id Project ID.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function trash( int $id ) {
		$post = self::editable( $id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		if ( ! current_user_can( 'delete_post', $id ) ) {
			return new WP_Error(
				'vastcr_forbidden',
				__( 'Your WordPress user cannot delete this project.', 'vastcr' ),
				array(
					'status'     => rest_authorization_required_code(),
					'capability' => 'delete_post',
				)
			);
		}
		wp_trash_post( $id );
		return array(
			'id'      => $id,
			'trashed' => true,
		);
	}
}
