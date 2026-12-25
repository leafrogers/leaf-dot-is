import { expect, it } from 'vitest';
import { renderFootnotedPieces } from './curation-footnotes.js';

it('renders compact links with safe relations and optional stored targets', () => {
	const source = '[Targeted](https://example.com) and [ordinary](/writing).';
	const result = renderFootnotedPieces([source], {
		compact: true,
		targets: new Map([['https://example.com', '_blank']])
	});
	expect(result.contents).toEqual([
		'<a href="https://example.com" target="_blank" rel="noopener noreferrer">Targeted</a> and <a href="/writing" rel="noopener noreferrer">ordinary</a>.'
	]);
	expect(renderFootnotedPieces([source], { compact: true }).contents).toEqual([
		'<a href="https://example.com" rel="noopener noreferrer">Targeted</a> and <a href="/writing" rel="noopener noreferrer">ordinary</a>.'
	]);
});

it('numbers multiple and repeated footnotes across independently owned title, intro and thoughts', () => {
	const result = renderFootnotedPieces([
		'Title[^aside]\n\n[^aside]: Title note.',
		'Intro[^second] then[^first], again[^second].\n\n[^first]: First definition.\n[^second]: **Second** definition.',
		'Thought[^aside].\n\n[^aside]: Different note.'
	]);
	expect(result.contents).toEqual([
		'<p>Title[1]</p>\n',
		'<p>Intro[2] then[3], again[2].</p>\n',
		'<p>Thought[4].</p>\n'
	]);
	expect(result.footnotes).toBe(
		'<ol><li><p>Title note.</p>\n</li>\n<li><p><strong>Second</strong> definition.</p>\n</li>\n<li><p>First definition.</p>\n</li>\n<li><p>Different note.</p>\n</li>\n</ol>'
	);
});

it('renumbers after reordering or removing a thought and reads edited definitions', () => {
	const first = 'First[^a].\n\n[^a]: Old note.';
	const second = 'Second[^b].\n\n[^b]: Updated note.';
	expect(renderFootnotedPieces([second, first]).contents).toEqual([
		'<p>Second[1].</p>\n',
		'<p>First[2].</p>\n'
	]);
	const removed = renderFootnotedPieces([second]);
	expect(removed.contents).toEqual(['<p>Second[1].</p>\n']);
	expect(removed.footnotes).toContain('Updated note.');
	expect(removed.footnotes).not.toContain('Old note.');
});

it('keeps missing references literal and prevents cross-piece resolution', () => {
	expect(
		renderFootnotedPieces([
			'Missing[^aside]',
			'Present[^aside]\n\n[^aside]: Own note.'
		]).contents
	).toEqual(['<p>Missing[^aside]</p>\n', '<p>Present[1]</p>\n']);
});

it('refuses unused or duplicate definitions rather than silently losing their text', () => {
	expect(() => renderFootnotedPieces(['Text\n\n[^unused]: Keep me.'])).toThrow(
		'Unreferenced footnote needs review'
	);
	expect(() =>
		renderFootnotedPieces(['Text[^a]\n\n[^a]: First\n\n[^a]: Second'])
	).toThrow('Duplicate footnote definition');
});

it('supports Markdown and multiple paragraphs inside a footnote while escaping HTML', () => {
	const result = renderFootnotedPieces([
		'Thought[^a]\n\n[^a]: *Aside* <script>bad</script>\n\n    Another paragraph.'
	]);
	expect(result.footnotes).toContain('<em>Aside</em>');
	expect(result.footnotes).toContain('&lt;script&gt;bad&lt;/script&gt;');
	expect(result.footnotes).toContain('<p>Another paragraph.</p>');
});

it('follows nested references before continuing across owners and nesting levels', () => {
	const result = renderFootnotedPieces(
		[
			'Title[^a]\n\n[^a]: First[^nested].\n\n[^nested]: Nested[^deep].\n\n[^deep]: Deep.',
			'Thought[^a], repeated[^a].\n\n[^a]: Other[^nested].\n\n[^nested]: Other nested.'
		],
		{ compact: true }
	);
	expect(result.contents).toEqual(['Title[1]', 'Thought[4], repeated[4].']);
	expect(result.footnotes).toBe(
		'<ol><li>First[2].</li><li>Nested[3].</li><li>Deep.</li><li>Other[5].</li><li>Other nested.</li></ol>'
	);
});
