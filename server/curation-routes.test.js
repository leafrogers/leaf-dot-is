import { Pool } from 'postgres-pool';
import supertest from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import app from './app.js';
import config from './config.js';
import { logger } from './logger.js';

const request = supertest(app);
const originalPermalink = config.PERMALINK_BASE_URL;
const originalProduction = config.IS_PRODUCTION;
const query = vi.spyOn(Pool.prototype, 'query');

const curation = () => ({
	url_slug: 'a-quiet-week',
	published_at: '2026-01-03T12:00:00Z',
	title: 'A quiet week[^title]',
	title_footnotes: { title: 'A title note' },
	intro: 'A preamble.',
	intro_footnotes: {},
	additional_content: null,
	additional_content_footnotes: {},
	sections: [{ entry_type_id: 14, heading: 'Thoughts', position: 1 }],
	entries: [
		{ type_id: 14, position: 1, content: 'A live thought.', footnotes: {} }
	]
});

beforeEach(() => {
	config.PERMALINK_BASE_URL = 'https://www.example.test';
	config.IS_PRODUCTION = true;
	query.mockReset().mockResolvedValue({
		command: 'SELECT',
		fields: [],
		oid: 0,
		rowCount: 1,
		rows: [curation()]
	});
	vi.spyOn(logger, 'debug').mockReturnValue();
	vi.spyOn(logger, 'error').mockReturnValue();
});

afterEach(() => {
	config.PERMALINK_BASE_URL = originalPermalink;
	config.IS_PRODUCTION = originalProduction;
});

it('reads published curations for pages, the listing and RSS', async () => {
	const page = await request.get('/writing/weeknotes/a-quiet-week').expect(200);
	expect(page.text).toContain('A live thought.');
	expect(page.text).toContain('A title note');
	expect(page.text).toContain('Sat 3rd Jan ’26');
	expect(query.mock.lastCall?.[1]).toEqual(['a-quiet-week', false]);
	for (const path of ['/writing/weeknotes', '/writing/weeknotes.rss']) {
		const { text } = await request.get(path).expect(200);
		expect(text).toContain('A quiet week');
		expect(query.mock.lastCall?.[1]).toEqual([null, false]);
	}
	expect(
		query.mock.calls.every(([sql]) =>
			sql.includes('c.published_at <= CURRENT_TIMESTAMP')
		)
	).toBe(true);
});

it('serves the writing navigation without querying the database', async () => {
	const { text } = await request.get('/writing').expect(200);
	expect(text).toContain('<h1>Writing</h1>');
	expect(text).toContain('/writing/weeknotes');
	expect(query).not.toHaveBeenCalled();
});

it('returns 404 for SQL-excluded drafts, future notes and missing slugs in every environment', async () => {
	query.mockResolvedValue({
		command: 'SELECT',
		fields: [],
		oid: 0,
		rowCount: 0,
		rows: []
	});
	for (const production of [true, false]) {
		config.IS_PRODUCTION = production;
		for (const slug of ['draft', 'future', 'missing']) {
			await request.get(`/writing/weeknotes/${slug}`).expect(404);
			expect(query.mock.lastCall?.[1]).toEqual([slug, false]);
		}
	}
});

it('returns uncached errors on every public reader', async () => {
	query.mockRejectedValue(new Error('Private database failure'));
	for (const path of [
		'/writing/weeknotes',
		'/writing/weeknotes.rss',
		'/writing/weeknotes/a-quiet-week'
	]) {
		const { text, headers } = await request.get(path).expect(500);
		expect(text).not.toContain('Private database failure');
		expect(headers['cache-control']).toContain('no-store');
	}
});
