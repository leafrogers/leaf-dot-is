import { JSDOM } from 'jsdom';
import { parse } from 'node-html-parser';
import { Pool } from 'postgres-pool';
import supertest from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { queryResult, weeknote } from '../../../test/fixtures.js';
import app from '../../app.js';
import config from '../../config.js';
import { logger } from '../../logger.js';

const request = supertest(app);
const query = vi.spyOn(Pool.prototype, 'query');
const originalProduction = config.IS_PRODUCTION;

beforeEach(() => {
	query.mockReset().mockResolvedValue(queryResult([weeknote()]));
	vi.spyOn(logger, 'debug').mockReturnValue();
	vi.spyOn(logger, 'error').mockReturnValue();
});

afterEach(() => {
	config.IS_PRODUCTION = originalProduction;
});

it('renders the requested weeknote with its body, publication date, title and navigation', async () => {
	const { text } = await request
		.get('/writing/weeknotes/a-quiet-week')
		.expect(200);
	const page = parse(text);
	expect(query.mock.lastCall?.[1]).toEqual(['a-quiet-week', false]);
	expect(page.querySelector('h1')?.textContent).toBe('A quiet week');
	expect(page.querySelector('title')?.textContent).toBe(
		'A quiet week — leaf.is'
	);
	expect(page.querySelector('main')?.textContent).toContain(
		'A walk beside the river.'
	);
	expect(page.querySelector('.published')?.textContent).toBe('Sat 3rd Jan ’26');
	for (const path of ['/', '/writing', '/writing/weeknotes']) {
		expect(page.querySelector(`nav a[href="${path}"]`)).not.toBeNull();
	}
	expect(page.querySelector('a[href="#top"]')).not.toBeNull();
});

it('preserves Markdown markup, escaped text and preformatted whitespace', async () => {
	const doc = weeknote();
	const code = 'const title = "Fish & chips";\n  return title;\n\n';
	doc.intro = `**Fish** & chips <today>\n\n\`\`\`js\n${code}\`\`\``;
	query.mockResolvedValueOnce(queryResult([doc]));
	const { text } = await request
		.get('/writing/weeknotes/a-quiet-week')
		.expect(200);
	const page = parse(text);
	expect(page.querySelector('main p strong')?.textContent).toBe('Fish');
	expect(page.querySelector('main p')?.textContent).toBe(
		'Fish & chips <today>'
	);
	expect(page.querySelector('main today')).toBeNull();
	const document = new JSDOM(text);
	try {
		expect(
			document.window.document.querySelector('pre code')?.textContent
		).toBe(code);
	} finally {
		document.window.close();
	}
});

it('connects heading and body footnote references to their notes and return links', async () => {
	const doc = weeknote();
	doc.title = 'A quiet week[^title]';
	doc.title_footnotes = { title: 'First note' };
	doc.intro = 'A walk[^walk].';
	doc.intro_footnotes = { walk: 'Second note' };
	query.mockResolvedValueOnce(queryResult([doc]));
	const { text } = await request
		.get('/writing/weeknotes/a-quiet-week')
		.expect(200);
	const page = parse(text);
	expect(page.querySelector('title')?.textContent).toBe(
		'A quiet week — leaf.is'
	);
	for (const number of [1, 2]) {
		expect(
			page.querySelector(`#footnote-source-${number}`)?.getAttribute('href')
		).toBe(`#footnote-${number}`);
		expect(page.querySelector(`#footnote-${number}`)?.textContent).toContain(
			number === 1 ? 'First note' : 'Second note'
		);
		expect(
			page.querySelector(`#footnote-${number} a`)?.getAttribute('href')
		).toBe(`#footnote-source-${number}`);
	}
	expect(
		page.querySelector('.footnotes-heading .visually-hidden')?.textContent
	).toBe('Footnotes');
	expect(
		page.querySelector('.valediction')?.nextElementSibling?.classNames
	).toContain('footnotes-heading');
});

it('returns the public 404 when no published curation matches', async () => {
	query.mockResolvedValueOnce(queryResult([]));
	const { text } = await request.get('/writing/weeknotes/missing').expect(404);
	expect(text).toContain('Page not found.');
});

it('returns an uncached public 500 for database failures', async () => {
	config.IS_PRODUCTION = true;
	query.mockRejectedValueOnce(new Error('Private database failure'));
	const { text, headers } = await request
		.get('/writing/weeknotes/a-quiet-week')
		.expect(500);
	expect(text).toContain('Something went wrong.');
	expect(text).not.toContain('Private database failure');
	expect(headers['cache-control']).toContain('no-store');
});
