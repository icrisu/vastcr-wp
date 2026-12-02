<?php
/**
 * REST smoke test. Run: wp eval-file tests/php/rest-smoke.php <editor_id> <subscriber_id>
 * Prints PASS/FAIL lines. Not shipped (tests/ is in .distignore).
 */

// phpcs:ignoreFile
$results = array();
$check   = function ( $name, $cond ) use ( &$results ) {
	$results[] = ( $cond ? 'PASS ' : 'FAIL ' ) . $name;
};
$fixture = json_decode( file_get_contents( __DIR__ . '/../fixtures/blank-lookbook.json' ), true );
$req     = function ( $method, $route, $body = null ) {
	$r = new WP_REST_Request( $method, '/vastcr/v1' . $route );
	if ( null !== $body ) {
		$r->set_header( 'content-type', 'application/json' );
		$r->set_body( wp_json_encode( $body ) );
	}
	return rest_do_request( $r );
};

list( $editor_id, $subscriber_id ) = array( (int) $args[0], (int) $args[1] );

// Subscriber: denied everywhere.
wp_set_current_user( $subscriber_id );
$check( 'subscriber cannot list', 403 === $req( 'GET', '/projects' )->get_status() );
$check( 'subscriber cannot create', 403 === $req( 'POST', '/projects', array( 'doc' => $fixture ) )->get_status() );

// Admin: create, read, save with revision, conflict, publish.
wp_set_current_user( 1 );
$res = $req( 'POST', '/projects', array( 'doc' => $fixture ) );
$check( 'admin create 201', 201 === $res->get_status() );
$id   = $res->get_data()['data']['id'] ?? 0;
$got  = $req( 'GET', "/projects/$id" )->get_data()['data'];
$check( 'stored text sanitised (no tags)', 'Autumn Edit' === $got['doc']['scenes'][0]['layers'][0]['paragraphs'][0]['runs'][0]['text'] );
$doc  = $got['doc'];
$doc['meta']['title'] = 'Renamed';
$save = $req( 'PUT', "/projects/$id", array( 'doc' => $doc, 'revision' => 1 ) );
$check( 'save rev 2', 2 === ( $save->get_data()['data']['revision'] ?? 0 ) );
$check( 'stale save 409', 409 === $req( 'PUT', "/projects/$id", array( 'doc' => $doc, 'revision' => 1 ) )->get_status() );
$bad = $doc;
$bad['scenes'][0]['layers'][0]['link'] = array( 'href' => 'javascript:alert(1)' );
$check( 'invalid doc 422', 422 === $req( 'PUT', "/projects/$id", array( 'doc' => $bad, 'revision' => 2 ) )->get_status() );
$check( 'publish ok', 200 === $req( 'POST', "/projects/$id/publish" )->get_status() );
$check( 'title synced to post', 'Renamed' === get_the_title( $id ) );
$check( 'revisions listed', 2 === count( $req( 'GET', "/projects/$id/revisions" )->get_data()['data'] ) );

// Contributor-like editor restrictions: a user without edit_others cannot open admin's project.
wp_set_current_user( $editor_id );
$check( 'other user cannot read admin project', in_array( $req( 'GET', "/projects/$id" )->get_status(), array( 403, 401 ), true ) );
$check( 'other user cannot publish', 200 !== $req( 'POST', "/projects/$id/publish" )->get_status() );

// Cleanup.
wp_set_current_user( 1 );
wp_delete_post( $id, true );
$check( 'document rows deleted with post', null === \Vastcr\Repositories\DocumentRepository::get( $id ) );

echo implode( "\n", $results ) . "\n";
