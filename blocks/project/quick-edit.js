/*
 * VASTCR Quick Edit (block editor). Change a project's words, links and pictures without
 * opening Studio. Only content changes: layout, motion and effects stay exactly as designed.
 * Uses WordPress-provided packages only. Saves through the projects REST route, which
 * validates the whole document and checks the revision (no silent overwrites).
 */
( function ( wp ) {
	const { createElement: el, useState, useEffect, Fragment } = wp.element;
	const { Modal, Button, TextControl, TextareaControl, Spinner, Notice, SelectControl } = wp.components;
	const { MediaUpload, MediaUploadCheck } = wp.blockEditor;
	const { __, sprintf } = wp.i18n;

	/** Every layer of a list, groups included, in reading order. */
	function walk( layers, out ) {
		( layers || [] ).forEach( function ( l ) {
			out.push( l );
			if ( 'group' === l.type ) {
				walk( l.children, out );
			}
		} );
		return out;
	}

	/** Content a person can safely change: text, buttons, images, ticker lines. Decorative layers are skipped. */
	function editable( l ) {
		if ( l.hidden || ( l.a11y && l.a11y.decorative && 'image' !== l.type ) ) {
			return false;
		}
		return 'text' === l.type || 'button' === l.type || 'image' === l.type || ( 'effect' === l.type && l.fx && 'marquee' === l.fx.kind );
	}

	function sceneList( doc ) {
		const list = ( doc.scenes || [] ).filter( function ( s ) {
			return 'flow' !== s.layout;
		} );
		if ( doc.globals && doc.globals.layers && doc.globals.layers.length ) {
			list.push( Object.assign( {}, doc.globals, { name: __( 'On every slide', 'vastcr' ) } ) );
		}
		return list;
	}

	function Field( props ) {
		const l = props.layer;
		const change = props.onChange;
		const label = l.name || l.type;
		if ( 'text' === l.type ) {
			// One field per run keeps bold/colour/link formatting where it was.
			return el(
				'div',
				{ className: 'vastcr-qe__field' },
				el( 'p', { className: 'vastcr-qe__label' }, label ),
				l.paragraphs.map( function ( p, pi ) {
					return p.runs.map( function ( r, ri ) {
						const Control = r.text.length > 60 ? TextareaControl : TextControl;
						return el( Control, {
							key: pi + '-' + ri,
							__nextHasNoMarginBottom: true,
							__next40pxDefaultSize: true,
							label: p.runs.length > 1 ? sprintf( /* translators: %d: part number */ __( 'Part %d', 'vastcr' ), ri + 1 ) : l.paragraphs.length > 1 ? sprintf( /* translators: %d: line number */ __( 'Line %d', 'vastcr' ), pi + 1 ) : '',
							hideLabelFromVision: 1 === p.runs.length && 1 === l.paragraphs.length,
							value: r.text,
							onChange: function ( v ) {
								change( function ( layer ) {
									layer.paragraphs[ pi ].runs[ ri ].text = v.slice( 0, 5000 );
								} );
							},
						} );
					} );
				} )
			);
		}
		if ( 'button' === l.type ) {
			return el(
				'div',
				{ className: 'vastcr-qe__field' },
				el( 'p', { className: 'vastcr-qe__label' }, label ),
				el( TextControl, { __nextHasNoMarginBottom: true, __next40pxDefaultSize: true, label: __( 'Button text', 'vastcr' ), value: l.label, onChange: function ( v ) { change( function ( layer ) { layer.label = v.slice( 0, 120 ) || layer.label; } ); } } ),
				el( TextControl, { __nextHasNoMarginBottom: true, __next40pxDefaultSize: true, label: __( 'Link', 'vastcr' ), value: l.href, help: __( 'https://…, /page, #section, mailto: or tel:', 'vastcr' ), onChange: function ( v ) { change( function ( layer ) { layer.href = v; } ); } } )
			);
		}
		if ( 'image' === l.type ) {
			const a = props.doc.assets[ l.assetId ];
			return el(
				'div',
				{ className: 'vastcr-qe__field vastcr-qe__image' },
				a ? el( 'img', { src: a.src, alt: '' } ) : null,
				el(
					'div',
					null,
					el( 'p', { className: 'vastcr-qe__label' }, label ),
					el(
						MediaUploadCheck,
						null,
						el( MediaUpload, {
							allowedTypes: [ 'image' ],
							onSelect: function ( m ) {
								change( function ( layer, doc ) {
									const id = 'wp' + m.id;
									doc.assets[ id ] = { id: id, kind: 'image', src: m.url, wpId: m.id, width: m.width || undefined, height: m.height || undefined, alt: ( m.alt || '' ).slice( 0, 500 ) };
									layer.assetId = id;
									layer.alt = ( m.alt || '' ).slice( 0, 500 );
								} );
							},
							render: function ( o ) {
								return el( Button, { variant: 'secondary', onClick: o.open }, __( 'Replace image', 'vastcr' ) );
							},
						} )
					),
					el( TextControl, { __nextHasNoMarginBottom: true, __next40pxDefaultSize: true, label: __( 'Alternative text', 'vastcr' ), value: l.alt || '', onChange: function ( v ) { change( function ( layer ) { layer.alt = v.slice( 0, 500 ); } ); } } )
				)
			);
		}
		// Ticker (marquee effect).
		return el(
			'div',
			{ className: 'vastcr-qe__field' },
			el( 'p', { className: 'vastcr-qe__label' }, label ),
			el( TextareaControl, {
				__nextHasNoMarginBottom: true,
				label: __( 'Messages, one per line', 'vastcr' ),
				value: l.fx.items.join( '\n' ),
				onChange: function ( v ) {
					change( function ( layer ) {
						const items = v.split( '\n' ).map( function ( x ) { return x.slice( 0, 300 ); } ).filter( function ( x ) { return x.trim(); } ).slice( 0, 20 );
						if ( items.length ) {
							layer.fx.items = items;
						}
					} );
				},
			} )
		);
	}

	/** Finds a layer by id anywhere in the document (scenes and global layers). */
	function findLayer( doc, id ) {
		const all = walk( ( doc.globals && doc.globals.layers ) || [], [] );
		( doc.scenes || [] ).forEach( function ( s ) { walk( s.layers, all ); } );
		return all.find( function ( l ) { return l.id === id; } );
	}

	function QuickEdit( props ) {
		const [ state, setState ] = useState( null ); // { doc, revision, status }
		const [ error, setError ] = useState( '' );
		const [ sceneIndex, setSceneIndex ] = useState( 0 );
		const [ dirty, setDirty ] = useState( false );
		const [ busy, setBusy ] = useState( false );

		useEffect( function () {
			wp.apiFetch( { path: '/vastcr/v1/projects/' + props.id } ).then(
				function ( r ) { setState( { doc: r.data.doc, revision: r.data.revision, status: r.data.status } ); },
				function ( e ) { setError( e.message || __( 'The project could not be loaded.', 'vastcr' ) ); }
			);
		}, [ props.id ] );

		const change = function ( layerId ) {
			return function ( mutate ) {
				setState( function ( s ) {
					const doc = JSON.parse( JSON.stringify( s.doc ) );
					const layer = findLayer( doc, layerId );
					if ( layer ) {
						mutate( layer, doc );
					}
					return Object.assign( {}, s, { doc: doc } );
				} );
				setDirty( true );
			};
		};

		const save = function ( publish ) {
			setBusy( true );
			setError( '' );
			wp.apiFetch( { path: '/vastcr/v1/projects/' + props.id, method: 'PUT', data: { doc: state.doc, revision: state.revision } } )
				.then( function ( r ) {
					return publish ? wp.apiFetch( { path: '/vastcr/v1/projects/' + props.id + '/publish', method: 'POST' } ).then( function () { return r; } ) : r;
				} )
				.then(
					function () {
						setBusy( false );
						props.onSaved();
					},
					function ( e ) {
						setBusy( false );
						setError( 'vastcr_conflict' === e.code ? __( 'Someone changed this project in the meantime. Close and open Quick Edit again to get the latest version.', 'vastcr' ) : e.message || __( 'Saving failed.', 'vastcr' ) );
					}
				);
		};

		let body;
		if ( ! state ) {
			body = error ? el( Notice, { status: 'error', isDismissible: false }, error ) : el( Spinner );
		} else {
			const scenes = sceneList( state.doc );
			const scene = scenes[ Math.min( sceneIndex, scenes.length - 1 ) ];
			const fields = scene ? walk( scene.layers, [] ).filter( editable ) : [];
			body = el(
				Fragment,
				null,
				error ? el( Notice, { status: 'error', isDismissible: false }, error ) : null,
				scenes.length > 1
					? el( SelectControl, {
						__nextHasNoMarginBottom: true,
						__next40pxDefaultSize: true,
						label: __( 'Slide', 'vastcr' ),
						value: sceneIndex,
						options: scenes.map( function ( s, i ) { return { label: ( i + 1 ) + '. ' + s.name, value: i }; } ),
						onChange: function ( v ) { setSceneIndex( parseInt( v, 10 ) || 0 ); },
					} )
					: null,
				fields.length
					? fields.map( function ( l ) {
						return el( Field, { key: l.id, layer: l, doc: state.doc, onChange: change( l.id ) } );
					} )
					: el( 'p', null, __( 'Nothing to change on this slide. Layout and motion are edited in Studio.', 'vastcr' ) ),
				el(
					'div',
					{ className: 'vastcr-qe__foot' },
					el( Button, { variant: 'link', href: 'admin.php?page=vastcr#/project/' + props.id, target: '_blank' }, __( 'Open Studio', 'vastcr' ) ),
					el( 'span', { style: { flex: 1 } } ),
					el( Button, { variant: 'secondary', disabled: ! dirty || busy, onClick: function () { save( false ); } }, __( 'Save draft', 'vastcr' ) ),
					el( Button, { variant: 'primary', disabled: ! dirty || busy, isBusy: busy, onClick: function () { save( true ); } }, __( 'Save and publish', 'vastcr' ) )
				)
			);
		}
		return el( Modal, { title: __( 'Quick Edit', 'vastcr' ), onRequestClose: props.onClose, className: 'vastcr-qe', size: 'medium' }, body );
	}

	window.vastcrQuickEdit = QuickEdit;
} )( window.wp );
