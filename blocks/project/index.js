/* VASTCR Project block (editor). Uses WordPress-provided packages only; rendered on the server. */
( function ( wp ) {
	const { registerBlockType } = wp.blocks;
	const { createElement: el, useState, useEffect, Fragment } = wp.element;
	const { InspectorControls, useBlockProps } = wp.blockEditor;
	const { PanelBody, SelectControl, Placeholder, Spinner, ExternalLink } = wp.components;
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
			return el(
				Fragment,
				null,
				el( InspectorControls, null, el( PanelBody, { title: __( 'VASTCR', 'vastcr' ) }, picker, id ? el( ExternalLink, { href: 'admin.php?page=vastcr#/project/' + id }, __( 'Edit in VASTCR Studio', 'vastcr' ) ) : null ) ),
				el(
					'div',
					blockProps,
					! id
						? el( Placeholder, { icon: 'format-gallery', label: __( 'VASTCR Project', 'vastcr' ), instructions: __( 'Choose a project to embed. Only published projects are shown to visitors.', 'vastcr' ) }, null === items ? el( Spinner ) : picker )
						: el( ServerSideRender, { block: 'vastcr/project', attributes: { id: id }, urlQueryArgs: { vastcr_preview: 1 } } )
				)
			);
		},
		save: function () { return null; },
	} );
} )( window.wp );
