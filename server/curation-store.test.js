import { expect, it } from 'vitest';
import { renderCuration } from './curation-store.js';

/** @returns {import('./curation-store.js').Curation} */
const fixture = () => ({
	url_slug: 'test',
	published_at: '2025-06-01T00:00:00Z',
	title: 'Title[^a]',
	title_footnotes: { a: 'Title note' },
	intro: 'Intro[^a]',
	intro_footnotes: { a: 'Intro note' },
	additional_content: 'Extra[^a]',
	additional_content_footnotes: { a: 'Extra note' },
	sections: [
		{ entry_type_id: 10, heading: 'Overheard', position: 2 },
		{ entry_type_id: 14, heading: 'Thoughts', position: 1 }
	],
	entries: [
		{
			type_id: 10,
			position: 1,
			content: 'Heard[^a]',
			footnotes: { a: 'Heard note' }
		},
		{
			type_id: 14,
			position: 2,
			content: 'Thought[^a]',
			footnotes: { a: 'Thought note' }
		}
	]
});

it('uses section order and owner-local footnotes in global reading order', () => {
	const rendered = renderCuration(fixture());
	expect(rendered.titleAsText).toBe('Title[1]');
	expect(rendered.bodyAsHtml).toBe(
		'<h2>Preamble</h2><p>Intro[2]</p><h2>Thoughts</h2><ul><li>Thought[3]</li></ul><h2>Overheard</h2><ul><li>Heard[4]</li></ul><p>Extra[5]</p><h2>Footnotes</h2><ol><li>Title note</li><li>Intro note</li><li>Thought note</li><li>Heard note</li><li>Extra note</li></ol>'
	);
	expect(rendered.date.toISOString()).toBe('2025-06-01T00:00:00.000Z');
});

it('reflects live entry edits and removals without stale text or numbering', () => {
	const note = fixture();
	note.entries = note.entries.filter((entry) => entry.type_id === 10);
	note.entries[0].content = 'Edited[^a]';
	note.entries[0].footnotes.a = 'Edited note';
	const rendered = renderCuration(note);
	expect(rendered.bodyAsHtml).toContain('<li>Edited[3]</li>');
	expect(rendered.bodyAsHtml).toContain('<li>Edited note</li>');
	expect(rendered.bodyAsHtml).not.toContain('<h2>Thoughts</h2>');
});

it('escapes heading text and authored HTML', () => {
	const note = fixture();
	note.sections[0].heading = '<script>&';
	note.entries[0].content = '<script>bad</script>[^a]';
	expect(renderCuration(note).bodyAsHtml).toContain(
		'<h2>&lt;script&gt;&amp;</h2>'
	);
	expect(renderCuration(note).bodyAsHtml).not.toContain('<script>');
});

it('refuses unmapped entries and unused definitions', () => {
	const note = fixture();
	note.entries[0].type_id = 99;
	expect(() => renderCuration(note)).toThrow('Unmapped entry type');
	note.entries = [];
	note.title_footnotes.unused = 'Keep this';
	expect(() => renderCuration(note)).toThrow('Unreferenced footnote');
});
