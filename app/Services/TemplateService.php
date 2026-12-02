<?php
/**
 * Local templates (saved from projects or imported packages).
 *
 * @package Vastcr
 */

namespace Vastcr\Services;

use Vastcr\Database\Schema;
use Vastcr\Repositories\DocumentRepository;
use Vastcr\Utils\Json;
use WP_Error;

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * Templates are versioned DATA packages (vastcr.template/1): a manifest plus a
 * validated document. Nothing executable is ever stored or run.
 */
class TemplateService {

	/**
	 * Lists templates.
	 *
	 * @return array<int,array<string,mixed>>
	 */
	public static function list(): array {
		global $wpdb;
		$rows = $wpdb->get_results( $wpdb->prepare( 'SELECT id, slug, name, type, source, version, manifest, created_at FROM %i ORDER BY created_at DESC LIMIT 200', Schema::table( 'templates' ) ), ARRAY_A ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
		return array_map(
			static function ( $r ) {
				$manifest = Json::decode( (string) $r['manifest'] ) ?? array();
				return array(
					'id'          => (int) $r['id'],
					'slug'        => $r['slug'],
					'name'        => $r['name'],
					'type'        => $r['type'],
					'source'      => $r['source'],
					'version'     => $r['version'],
					'description' => $manifest['description'] ?? null,
					'scenes'      => $manifest['scenes'] ?? null,
					'createdAt'   => $r['created_at'],
				);
			},
			(array) $rows
		);
	}

	/**
	 * Saves a project as a template.
	 *
	 * @param int    $project_id Project ID.
	 * @param string $name       Template name.
	 * @param string $description Optional description.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function save_from_project( int $project_id, string $name, string $description = '' ) {
		$post = ProjectService::editable( $project_id );
		if ( is_wp_error( $post ) ) {
			return $post;
		}
		$row = DocumentRepository::get( $project_id );
		if ( ! $row ) {
			return new WP_Error( 'vastcr_not_found', __( 'Project not found.', 'vastcr' ), array( 'status' => 404 ) );
		}
		$doc  = $row['doc'];
		$name = sanitize_text_field( '' !== $name ? $name : (string) $doc['meta']['title'] );
		return self::store( $name, $doc, 'user', array( 'description' => sanitize_text_field( $description ) ) );
	}

	/**
	 * Stores a template.
	 *
	 * @param string              $name   Name.
	 * @param array<string,mixed> $doc    Document.
	 * @param string              $source user|official|imported.
	 * @param array<string,mixed> $extra  Manifest extras.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function store( string $name, array $doc, string $source, array $extra = array() ) {
		$clean = DocumentValidator::validate( $doc );
		if ( is_wp_error( $clean ) ) {
			return $clean;
		}
		global $wpdb;
		$slug     = sanitize_title( $name ) . '-' . strtolower( wp_generate_password( 6, false, false ) );
		$manifest = array_merge(
			array(
				'schema'   => 'vastcr.template/1',
				'name'     => $name,
				'type'     => $clean['type'],
				'version'  => '1.0.0',
				'scenes'   => count( $clean['scenes'] ),
				'features' => array(),
			),
			$extra
		);
		$wpdb->insert( // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
			Schema::table( 'templates' ),
			array(
				'slug'       => $slug,
				'name'       => $name,
				'type'       => (string) $clean['type'],
				'source'     => sanitize_key( $source ),
				'version'    => (string) $manifest['version'],
				'manifest'   => Json::encode( $manifest ),
				'doc'        => Json::encode( $clean ),
				'created_by' => get_current_user_id(),
				'created_at' => current_time( 'mysql', true ),
			)
		);
		return array(
			'id'   => (int) $wpdb->insert_id,
			'slug' => $slug,
			'name' => $name,
		);
	}

	/**
	 * Creates a new draft project from a template.
	 *
	 * @param int    $template_id Template ID.
	 * @param string $title       Project title.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function create_project( int $template_id, string $title = '' ) {
		global $wpdb;
		$raw = $wpdb->get_var( $wpdb->prepare( 'SELECT doc FROM %i WHERE id = %d', Schema::table( 'templates' ), $template_id ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
		$doc = is_string( $raw ) ? Json::decode( $raw ) : null;
		if ( ! $doc ) {
			return new WP_Error( 'vastcr_not_found', __( 'Template not found.', 'vastcr' ), array( 'status' => 404 ) );
		}
		$doc['id'] = 'p_' . strtolower( wp_generate_password( 10, false, false ) );
		if ( '' !== $title ) {
			$doc['meta']['title'] = sanitize_text_field( $title );
		}
		return ProjectService::create( $doc, 'template' );
	}

	/**
	 * Imports an official template package (data only) and creates a draft from it.
	 * The package URL and its SHA-256 come from VASTCR Cloud's catalog over a signed
	 * request; the download uses WordPress's SSRF-safe HTTP API and is size-capped.
	 *
	 * @param string $package_url Package URL (https).
	 * @param string $sha256      Expected SHA-256 of the package.
	 * @param string $title       Project title.
	 * @return array<string,mixed>|WP_Error
	 */
	public static function import_official( string $package_url, string $sha256, string $title = '' ) {
		if ( ! current_user_can( 'edit_posts' ) || ! current_user_can( 'upload_files' ) ) {
			return new WP_Error(
				'vastcr_forbidden',
				__( 'Using templates needs permission to create content and upload media.', 'vastcr' ),
				array(
					'status'     => 403,
					'capability' => 'upload_files',
				)
			);
		}
		if ( 'https' !== wp_parse_url( $package_url, PHP_URL_SCHEME ) || ! preg_match( '/^[a-f0-9]{64}$/', $sha256 ) ) {
			return new WP_Error( 'vastcr_invalid_package', __( 'Invalid template package reference.', 'vastcr' ), array( 'status' => 400 ) );
		}
		$res = wp_safe_remote_get(
			$package_url,
			array(
				'timeout'             => 30,
				'limit_response_size' => 5 * MB_IN_BYTES,
			)
		);
		if ( is_wp_error( $res ) || 200 !== wp_remote_retrieve_response_code( $res ) ) {
			return new WP_Error( 'vastcr_package_unavailable', __( 'The template package could not be downloaded.', 'vastcr' ), array( 'status' => 502 ) );
		}
		$body = (string) wp_remote_retrieve_body( $res );
		if ( ! hash_equals( $sha256, hash( 'sha256', $body ) ) ) {
			return new WP_Error( 'vastcr_package_integrity', __( 'The template package failed its integrity check.', 'vastcr' ), array( 'status' => 422 ) );
		}
		$package = Json::decode( $body );
		if ( ! $package || 'vastcr.template/1' !== ( $package['manifest']['schema'] ?? '' ) || ! is_array( $package['document'] ?? null ) ) {
			return new WP_Error( 'vastcr_invalid_package', __( 'Not a VASTCR template package.', 'vastcr' ), array( 'status' => 422 ) );
		}
		$host     = (string) wp_parse_url( $package_url, PHP_URL_HOST );
		$imported = TransferService::import(
			$package['document'],
			'https://' . $host,
			array(
				'product_mapping' => 'none',
				'title'           => '' !== $title ? $title : (string) ( $package['manifest']['name'] ?? '' ),
			)
		);
		if ( is_wp_error( $imported ) ) {
			return $imported;
		}
		$row = DocumentRepository::get( (int) $imported['project']['id'] );
		if ( $row ) {
			self::store( (string) ( $package['manifest']['name'] ?? 'Official template' ), $row['doc'], 'official', array( 'description' => sanitize_text_field( (string) ( $package['manifest']['description'] ?? '' ) ) ) );
		}
		return $imported;
	}

	/**
	 * Deletes a template (requires delete capability for posts).
	 *
	 * @param int $template_id Template ID.
	 */
	public static function delete( int $template_id ): bool {
		global $wpdb;
		return (bool) $wpdb->delete( Schema::table( 'templates' ), array( 'id' => $template_id ), array( '%d' ) ); // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- custom table.
	}
}
