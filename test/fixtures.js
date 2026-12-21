/** @returns {import('../server/curation-store.js').Curation} */
export const weeknote = () => ({
	url_slug: 'a-quiet-week',
	published_at: '2026-01-03T12:00:00Z',
	title: 'A quiet week',
	title_footnotes: {},
	intro: 'A walk beside the river.',
	intro_footnotes: {},
	additional_content: null,
	additional_content_footnotes: {},
	sections: [],
	entries: []
});

/** @param {object[]} rows */
export const queryResult = (rows) => ({
	command: 'SELECT',
	fields: [],
	oid: 0,
	rowCount: rows.length,
	rows
});
