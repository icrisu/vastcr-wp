/* VASTCR Project block (editor). Uses WordPress-provided packages only; rendered on the server. */
( function ( wp ) {
	const { registerBlockType } = wp.blocks;
	const { createElement: el, useState, useEffect, Fragment } = wp.element;
	const { InspectorControls, BlockControls, useBlockProps } = wp.blockEditor;
	const { PanelBody, SelectControl, Placeholder, Spinner, ExternalLink, ToolbarGroup, ToolbarButton, Button } = wp.components;
	const { __ } = wp.i18n;
	const ServerSideRender = wp.serverSideRender;

	function useProjects() {
		const [ items, setItems ] = useState( null );
		useEffect( function () {
			wp.apiFetch( { path: '/vastcr/v1/projects?per_page=100' } ).then(
				function ( r ) { setItems( r.data.items ); },
				function () { setItems( [] ); }
			);
		}, [] );
		return items;
	}

	registerBlockType( 'vastcr/project', {
		edit: function ( props ) {
			const items = useProjects();
			const blockProps = useBlockProps();
			const id = props.attributes.id;
			const [ editing, setEditing ] = useState( false );
			// Bumped after Quick Edit saves, so the server preview re-renders.
			const [ version, setVersion ] = useState( 0 );
			const QuickEdit = window.vastcrQuickEdit;
			const options = [ { label: __( 'Select a project…', 'vastcr' ), value: 0 } ].concat(
				( items || [] ).map( function ( p ) {
					return { label: p.title + ( 'published' === p.status ? '' : ' (' + __( 'not published', 'vastcr' ) + ')' ), value: p.id };
				} )
			);
			const picker = el( SelectControl, {
				label: __( 'Project', 'vastcr' ),
				value: id,
				options: options,
				onChange: function ( v ) { props.setAttributes( { id: parseInt( v, 10 ) || 0 } ); },
			} );
			const quick = id && QuickEdit ? el( 'p', null, el( Button, { variant: 'secondary', onClick: function () { setEditing( true ); } }, __( 'Quick Edit text and images', 'vastcr' ) ) ) : null;
			return el(
				Fragment,
				null,
				id && QuickEdit ? el( BlockControls, null, el( ToolbarGroup, null, el( ToolbarButton, { icon: 'edit', label: __( 'Quick Edit', 'vastcr' ), onClick: function () { setEditing( true ); } }, __( 'Quick Edit', 'vastcr' ) ) ) ) : null,
				el( InspectorControls, null, el( PanelBody, { title: __( 'VASTCR', 'vastcr' ) }, picker, quick, id ? el( ExternalLink, { href: 'admin.php?page=vastcr#/project/' + id }, __( 'Edit in VASTCR Studio', 'vastcr' ) ) : null ) ),
				editing ? el( QuickEdit, { id: id, onClose: function () { setEditing( false ); }, onSaved: function () { setEditing( false ); setVersion( version + 1 ); } } ) : null,
				el(
					'div',
					blockProps,
					! id
						? el( Placeholder, { icon: 'format-gallery', label: __( 'VASTCR Project', 'vastcr' ), instructions: __( 'Choose a project to embed. Only published projects are shown to visitors.', 'vastcr' ) }, null === items ? el( Spinner ) : picker )
						: el( ServerSideRender, { key: version, block: 'vastcr/project', attributes: { id: id }, urlQueryArgs: { vastcr_preview: 1, v: version } } )
				)
			);
		},
		save: function () { return null; },
	} );
} )( window.wp );
