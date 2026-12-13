import { renderFootnotedPieces } from './curation-footnotes.js';
import { withDefinitions } from './curation-store.js';

/**
 * @param {(sql: string, values: any[]) => Promise<{rows: {title: string | null, content: string, footnotes: Record<string, string>}[]}>} query
 */
export const readGrooklets = async (query) => {
	const { rows } = await query(
		`SELECT e.title, e.content, e.footnotes
		FROM lis.curations c
		JOIN lis.curation_types t ON t.id = c.type_id
		JOIN lis.curation_items i ON i.curation_id = c.id
		JOIN lis.entries e ON e.id = i.entry_id
		WHERE t.url_slug = 'grooklets' AND c.url_slug = $1
			AND c.published_at <= CURRENT_TIMESTAMP
		ORDER BY i.position`,
		['grooklets']
	);
	const rendered = renderFootnotedPieces(rows.map(withDefinitions), {
		compact: true
	});
	return {
		items: rows.map(({ title }, index) => ({
			title,
			// Keep the public page's existing HTML for poem line breaks.
			body: rendered.contents[index].replaceAll('<br />', '<br>')
		})),
		footnotes: rendered.footnotes
	};
};
