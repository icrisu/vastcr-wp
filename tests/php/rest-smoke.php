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
$empty           = $fixture;
$empty['assets'] = array();
$empty_id        = $req( 'POST', '/projects', array( 'doc' => $empty ) )->get_data()['data']['id'] ?? 0;
$sent            = json_decode( wp_json_encode( $req( 'GET', "/projects/$empty_id" )->get_data()['data'] ) );
$check( 'no media: assets sent as {}', is_object( $sent->doc->assets ?? null ) );
$check( 'lists stay lists', is_array( $sent->doc->scenes ?? null ) && is_array( $sent->doc->audio->tracks ?? null ) );
$sent = json_decode( wp_json_encode( $req( 'GET', "/projects/$empty_id/revisions/1" )->get_data()['data'] ) );
$check( 'no media: revision assets sent as {}', is_object( $sent->doc->assets ?? null ) );
wp_delete_post( $empty_id, true );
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

// Embedding on other websites.
$embed = \Vastcr\Services\EmbedService::class;
$got   = $req( 'GET', "/projects/$id/embed" )->get_data()['data'] ?? array();
$check( 'embed off by default', false === ( $got['enabled'] ?? null ) && null === $embed::markup( $id ) );
$got = $req( 'PUT', "/projects/$id/embed", array( 'enabled' => true, 'domains' => array( 'https://www.Shop.com/page', 'shop.com', '*.example.org', 'localhost:3000' ) ) )->get_data()['data'] ?? array();
$check( 'embed domains cleaned', array( 'shop.com', '*.example.org', 'localhost:3000' ) === ( $got['domains'] ?? null ) );
$check( 'embed on renders', false !== strpos( (string) $embed::markup( $id ), 'data-vx-root' ) );
$check( 'embed snippet', false !== strpos( $got['snippet'], 'vastcr_embed=' . $id ) && false !== strpos( $got['snippet'], 'aspect-ratio:' ) && false !== strpos( $got['snippet'], 'build/embed.js' ) );
foreach ( array( 'not a site', "shop.com;script-src *", "shop.com\r\nX-Bad: 1", 'shop', "'none'", 'javascript:alert(1)' ) as $bad_domain ) {
	$check( 'embed rejects ' . wp_json_encode( $bad_domain ), 400 === $req( 'PUT', "/projects/$id/embed", array( 'domains' => array( $bad_domain ) ) )->get_status() );
}
$check( 'embed keeps domains after a bad save', 3 === count( $embed::settings( $id )['domains'] ) );
$check( 'embed header', "frame-ancestors 'self' http://shop.com https://shop.com http://www.shop.com https://www.shop.com" === $embed::frame_ancestors( array( 'shop.com' ) ) && 'frame-ancestors *' === $embed::frame_ancestors( array() ) );
$quoted                  = $doc;
$quoted['meta']['title'] = 'A "big" <sale> & more';
$quoted_id               = $req( 'POST', '/projects', array( 'doc' => $quoted ) )->get_data()['data']['id'] ?? 0;
$check( 'embed snippet escapes the title', 1 === preg_match( '/^<iframe src="[^"<>]+" title="[^"<>]*" loading="lazy" style="[^"<>]+"><\/iframe>\n<script async src="[^"<>]+"><\/script>$/', $embed::snippet( $quoted_id ) ) );
$req( 'PUT', "/projects/$quoted_id/embed", array( 'enabled' => true ) );
$check( 'embed needs a published project', null === $embed::markup( $quoted_id ) );
wp_delete_post( $quoted_id, true );
wp_set_current_user( $subscriber_id );
$check( 'subscriber cannot change embed', 403 === $req( 'PUT', "/projects/$id/embed", array( 'enabled' => false ) )->get_status() );
wp_set_current_user( $editor_id );
$check( 'other user cannot change embed', 200 !== $req( 'PUT', "/projects/$id/embed", array( 'enabled' => false ) )->get_status() );
wp_set_current_user( 1 );
$req( 'DELETE', "/projects/$id" );
$check( 'trashed project is not embedded', null === $embed::markup( $id ) );
wp_untrash_post( $id );

// Contributor-like editor restrictions: a user without edit_others cannot open admin's project.
wp_set_current_user( $editor_id );
$check( 'other user cannot read admin project', in_array( $req( 'GET', "/projects/$id" )->get_status(), array( 403, 401 ), true ) );
$check( 'other user cannot publish', 200 !== $req( 'POST', "/projects/$id/publish" )->get_status() );

// Cleanup.
wp_set_current_user( 1 );
wp_delete_post( $id, true );
$check( 'document rows deleted with post', null === \Vastcr\Repositories\DocumentRepository::get( $id ) );

// Content sources for the New project wizard.
$types = $req( 'GET', '/content/types' )->get_data()['data'] ?? null;
$check( 'content types listed', is_array( $types ) );
$check( 'content types exclude VASTCR and products', is_array( $types ) && ! array_intersect( array( 'vastcr_project', 'vastcr_page', 'product', 'attachment' ), array_column( $types, 'name' ) ) );
$get = function ( $route, $params ) {
	$r = new WP_REST_Request( 'GET', '/vastcr/v1' . $route );
	$r->set_query_params( $params );
	return rest_do_request( $r );
};
$check( 'entries reject unknown type', 400 === $get( '/content/entries', array( 'type' => 'vastcr_project' ) )->get_status() );
$made = array();
for ( $i = 0; $i < 3; $i++ ) {
	$made[] = wp_insert_post( array( 'post_title' => "Smoke entry $i", 'post_status' => 'publish', 'post_type' => 'post', 'post_content' => 'Body' ) );
}
$p1 = $get( '/content/entries', array( 'type' => 'post', 'search' => 'Smoke entry', 'limit' => 2 ) )->get_data()['data'] ?? array();
$check( 'entries page 1 has 2 and more', 2 === count( $p1['items'] ?? array() ) && true === ( $p1['hasMore'] ?? null ) );
$p2 = $get( '/content/entries', array( 'type' => 'post', 'search' => 'Smoke entry', 'limit' => 2, 'page' => 2 ) )->get_data()['data'] ?? array();
$check( 'entries page 2 has the rest', 1 === count( $p2['items'] ?? array() ) && false === ( $p2['hasMore'] ?? null ) );
$check( 'entry shape', isset( $p1['items'][0]['url'], $p1['items'][0]['excerpt'] ) && array_key_exists( 'gallery', $p1['items'][0] ) );
foreach ( $made as $m ) {
	wp_delete_post( $m, true );
}
$prod = $get( '/products', array( 'limit' => 1 ) )->get_data()['data'] ?? array();
$check( 'products report hasMore', array_key_exists( 'hasMore', $prod ) && array_key_exists( 'available', $prod ) );

echo implode( "\n", $results ) . "\n";
