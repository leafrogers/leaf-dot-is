import { Client } from '@prismicio/client';
import { Pool } from 'postgres-pool';
import supertest from 'supertest';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { weeknote } from '../test/fixtures.js';
import app from './app.js';
import config from './config.js';

const request = supertest(app);
const originalPermalink = config.PERMALINK_BASE_URL;
const originalSource = config.WEEKNOTES_SOURCE;
const originalProduction = config.IS_PRODUCTION;
const query = vi.spyOn(Pool.prototype, 'query');
const getAllByType = vi.spyOn(Client.prototype, 'getAllByType');
const getByUID = vi.spyOn(Client.prototype, 'getByUID');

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
	config.WEEKNOTES_SOURCE = 'supabase';
	config.IS_PRODUCTION = true;
	query.mockReset().mockResolvedValue({
		command: 'SELECT',
		fields: [],
		oid: 0,
		rowCount: 1,
		rows: [curation()]
	});
	getAllByType.mockReset();
	getByUID.mockReset();
	vi.spyOn(console, 'debug').mockReturnValue();
	vi.spyOn(console, 'error').mockReturnValue();
});

afterEach(() => {
	config.PERMALINK_BASE_URL = originalPermalink;
	config.WEEKNOTES_SOURCE = originalSource;
	config.IS_PRODUCTION = originalProduction;
});

it('reads published curations for pages, the listing and RSS without calling Prismic', async () => {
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
	expect(getAllByType).not.toHaveBeenCalled();
	expect(getByUID).not.toHaveBeenCalled();
});

it('serves the writing navigation without querying either content service', async () => {
	const { text } = await request.get('/writing').expect(200);
	expect(text).toContain('<h1>Writing</h1>');
	expect(text).toContain('/writing/weeknotes');
	expect(query).not.toHaveBeenCalled();
	expect(getAllByType).not.toHaveBeenCalled();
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

it('returns uncached errors on every public reader instead of falling back to Prismic', async () => {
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
	expect(getAllByType).not.toHaveBeenCalled();
	expect(getByUID).not.toHaveBeenCalled();
});

it('keeps draft-tagged documents private when explicitly rolling readers back to Prismic', async () => {
	config.WEEKNOTES_SOURCE = 'prismic';
	const draft = weeknote();
	draft.tags = ['live', 'draft'];
	getAllByType.mockResolvedValue([draft]);
	getByUID.mockResolvedValue(draft);
	const listing = await request.get('/writing/weeknotes').expect(200);
	expect(listing.text).not.toContain('A quiet week');
	await request.get('/writing/weeknotes/a-quiet-week').expect(404);
	expect(query).not.toHaveBeenCalled();
});
