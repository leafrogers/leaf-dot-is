import { expect, it, vi } from 'vitest';
import { readGrooklets } from './grooklet-store.js';

it('preserves poem line breaks and literal hyphens while rendering Markdown safely', async () => {
	const query = vi.fn().mockResolvedValue({
		rows: [
			{
				title: null,
				content:
					'On Sundays I commit to do\\\n\\- a thing for me\\\n\\- a thing for you',
				footnotes: {}
			},
			{ title: 'Another poem', content: '<script> & **bold**', footnotes: {} }
		]
	});
	expect(await readGrooklets(query)).toEqual({
		items: [
			{
				title: null,
				body: 'On Sundays I commit to do<br>- a thing for me<br>- a thing for you'
			},
			{
				title: 'Another poem',
				body: '&lt;script&gt; &amp; <strong>bold</strong>'
			}
		],
		footnotes: ''
	});
});

it('numbers named footnotes across entries, keeping their definitions separate', async () => {
	const query = vi.fn().mockResolvedValue({
		rows: [
			{ title: null, content: 'One[^note]', footnotes: { note: 'First' } },
			{ title: null, content: 'Two[^note]', footnotes: { note: 'Second' } }
		]
	});
	expect(await readGrooklets(query)).toEqual({
		items: [
			{ title: null, body: 'One[1]' },
			{ title: null, body: 'Two[2]' }
		],
		footnotes: '<ol><li>First</li><li>Second</li></ol>'
	});
});
