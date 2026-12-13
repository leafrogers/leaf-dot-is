import assert from 'node:assert/strict';
import { renderFootnotedPieces } from './curation-footnotes.js';

/** @typedef {{content: string, footnotes: Record<string, string>}} Writing */
/** @typedef {{entry_type_id: number, heading: string, position: number}} Section */
/** @typedef {Writing & {type_id: number, position: number}} Entry */
/** @typedef {{title: string, title_footnotes: Record<string,string>, intro: string | null, intro_footnotes: Record<string,string>, additional_content: string | null, additional_content_footnotes: Record<string,string>, published_at: string | Date | null, url_slug: string, sections: Section[], entries: Entry[]}} Curation */

/** @param {Writing} writing */
export const withDefinitions = ({ content, footnotes }) =>
	content +
	Object.entries(footnotes)
		.map(
			([label, definition]) =>
				`\n\n[^${label}]: ${definition.replace(/\n/g, '\n    ')}`
		)
		.join('');

/** @param {string} html */
const inline = (html) => {
	assert(
		html.startsWith('<p>') && html.endsWith('</p>'),
		'Expected inline writing'
	);
	return html.slice(3, -4);
};

/** Render stored records without migration provenance or Prismic data.
 * @param {Curation} curation
 */
export const renderCuration = (curation) => {
	assert(
		curation.published_at,
		'Draft needs a publication date before public rendering'
	);
	// Curation types define section headings and order; items order entries within
	// each section. Additional editorial content always follows these sections.
	const sections = [...curation.sections].sort(
		(a, b) => a.position - b.position
	);
	const entries = [...curation.entries].sort((a, b) => a.position - b.position);
	for (const entry of entries) {
		assert(
			sections.some((section) => section.entry_type_id === entry.type_id),
			'Unmapped entry type needs a curation section rule'
		);
		assert(typeof entry.content === 'string', 'Entry needs Markdown content');
	}
	const writings = [
		{ content: curation.title, footnotes: curation.title_footnotes },
		{ content: curation.intro || '', footnotes: curation.intro_footnotes },
		...sections.flatMap((section) =>
			entries.filter((entry) => entry.type_id === section.entry_type_id)
		),
		{
			content: curation.additional_content || '',
			footnotes: curation.additional_content_footnotes
		}
	];
	const rendered = renderFootnotedPieces(writings.map(withDefinitions), {
		compact: true,
		blocks: true
	});
	const title = inline(rendered.contents[0]);
	let body = curation.intro ? `<h2>Preamble</h2>${rendered.contents[1]}` : '';
	let index = 2;
	for (const { section, included } of sections.map((section) => ({
		section,
		included: entries.filter((entry) => entry.type_id === section.entry_type_id)
	}))) {
		if (included.length) {
			body += `<h2>${section.heading.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</h2><ul>`;
			body += included
				.map(() => `<li>${inline(rendered.contents[index++])}</li>`)
				.join('');
			body += '</ul>';
		}
	}
	body += rendered.contents.at(-1);
	// Existing weeknotes show this heading even when the note list is empty.
	body += `<h2>Footnotes</h2>${rendered.footnotes}`;
	return {
		titleAsText: title,
		bodyAsHtml: body,
		date: new Date(curation.published_at),
		uid: curation.url_slug
	};
};

/** Read the note, rules and current entries in one consistent SQL statement.
 * @param {(sql: string, values: any[]) => Promise<{rows: Curation[]}>} query
 */
export const createCurationStore = (query) => {
	// A null publication date means draft; future dates stay private too.
	/** @param {string | null} slug @param {boolean} includeDrafts */
	const read = async (slug, includeDrafts) =>
		(
			await query(
				`
		SELECT c.*, COALESCE((
			SELECT jsonb_agg(jsonb_build_object('entry_type_id', s.entry_type_id,
				'heading', s.heading, 'position', s.position) ORDER BY s.position)
			FROM lis.curation_sections s WHERE s.curation_type_id = c.type_id
		), '[]'::jsonb) AS sections, COALESCE((
			SELECT jsonb_agg(jsonb_build_object('content', e.content,
				'footnotes', e.footnotes, 'type_id', e.type_id, 'position', i.position) ORDER BY i.position)
			FROM lis.curation_items i JOIN lis.entries e ON e.id = i.entry_id
			WHERE i.curation_id = c.id
		), '[]'::jsonb) AS entries
		FROM lis.curations c JOIN lis.curation_types t ON t.id = c.type_id
		WHERE t.url_slug = 'weeknotes' AND ($1::text IS NULL OR c.url_slug = $1)
			AND ($2::boolean OR c.published_at <= CURRENT_TIMESTAMP)
		ORDER BY c.published_at DESC NULLS LAST, c.id DESC
	`,
				[slug, includeDrafts]
			)
		).rows;
	return {
		list: async () => (await read(null, false)).map(renderCuration),
		/** @param {string} slug */
		get: async (slug) => {
			const [record] = await read(slug, false);
			return record ? renderCuration(record) : null;
		},
		// Incomplete drafts can be inspected without discarding unused definitions.
		/** @param {string} slug */
		inspect: async (slug) => (await read(slug, true))[0] || null
	};
};
