import { createClient as createPrismicClient, filter } from '@prismicio/client';
import { Pool } from 'postgres-pool';
import config from './config.js';
import { createCurationStore } from './curation-store.js';
import { toWeeknoteViewModel } from './helpers.js';

/**
 * @type {PrismicClient}
 */
let prismicClient;

const pool = new Pool({
	connectionString: config.PG_CONNECTION_STRING || '',
	connectionTimeoutMillis: 16_000,
	idleTimeoutMillis: 8_000,
	poolSize: 8
});

export const supabaseWeeknotes = createCurationStore((sql, values) =>
	pool.query(sql, values)
);

[
	'connectionAddedToPool',
	'connectionIdle',
	'connectionRemovedFromIdlePool',
	'connectionRemovedFromPool',
	'connectionRequestDequeued',
	'connectionRequestQueued',
	'error',
	'idleConnectionActivated',
	'queryDeniedForConnectionError',
	'queryDeniedForReadOnlyTransaction',
	'retryConnectionOnError',
	'waitingForDatabaseToStart'
].forEach((event) => {
	// @ts-expect-error
	pool.on(event, (something) => {
		console.log(
			`IN ${event}`,
			JSON.stringify(
				something,
				// eslint-disable-next-line max-nested-callbacks
				(_, v) => (typeof v === 'bigint' ? v.toString() : v),
				2
			)
		);
	});
});

const getPrismicClient = () => {
	if (!prismicClient) {
		prismicClient = createPrismicClient(config.PRISMIC_REPO_NAME || '', {
			accessToken: config.PRISMIC_ACCESS_TOKEN
		});
	}

	return prismicClient;
};

/**
 * @param {Object} _
 * @param {string[]} _.tags
 */
export const fetchWeeknotes = ({ tags }) => {
	return getPrismicClient().getAllByType('weeknotes', {
		predicates: [filter.any('document.tags', tags)],
		orderings: { field: 'my.weeknotes.date', direction: 'desc' }
	});
};

/**
 * @param {WeeknoteDbDoc['uid']} weeknoteUid
 */
export const fetchWeeknote = async (weeknoteUid) => {
	try {
		return await getPrismicClient().getByUID('weeknotes', weeknoteUid);
	} catch (error) {
		if (
			error instanceof Error &&
			error.message === 'No documents were returned'
		) {
			return null;
		}

		throw error;
	}
};

/** Public readers return the same view model from either source.
 * Prismic remains an explicit operational rollback, never an error fallback.
 */
export const listPublicWeeknotes = async () => {
	if (config.WEEKNOTES_SOURCE === 'prismic') {
		return (await fetchWeeknotes({ tags: ['live'] }))
			.filter((note) => !note.tags.includes('draft'))
			.map(toWeeknoteViewModel);
	}
	return supabaseWeeknotes.list();
};

/** @param {string} slug */
export const getPublicWeeknote = async (slug) => {
	if (config.WEEKNOTES_SOURCE === 'prismic') {
		const note = await fetchWeeknote(slug);
		return note?.tags.includes('live') && !note.tags.includes('draft')
			? toWeeknoteViewModel(note)
			: null;
	}
	return supabaseWeeknotes.get(slug);
};

/**
 * @returns {Promise<Grooklet[]>}
 */
export const fetchGrooklets = async () => {
	let grooklets = [];

	try {
		const result = await pool.query(`select * from lis.grooklets`);
		grooklets = result.rows;
	} catch (error) {
		// @ts-expect-error
		throw new Error(`Error fetching grooklets: ${error.message}`);
	}

	return grooklets;
};

/**
 * @param {string} [eventType]
 */
export const fetchMeEvents = async (eventType) => {
	let meEvents = [];

	try {
		const result = await pool.query(
			`
			select grouping_threshold as "groupingThreshold",title,title_parent as "titleParent",type,type_short as "typeShort",timestamp
			from lis.me_events
			join lis.me_event_types on type_id = lis.me_event_types.id
			and timestamp <= current_timestamp
			${eventType ? '' : `and timestamp >= current_timestamp at time zone 'UTC' - interval '6 days'`}
			${eventType ? 'where type_short = $1' : ''}
			and verb = 'inhaling'
			order by timestamp desc
			limit 200
		`,
			eventType ? [eventType] : []
		);
		meEvents = result.rows;
	} catch (error) {
		// @ts-expect-error
		throw new Error(`Error fetching me events: ${error.message}`);
	}

	return meEvents;
};

export const fetchMeEventTypes = async () => {
	let meEventTypes = [];

	try {
		const result = await pool.query(`
			select type,type_short as "typeShort"
			from lis.me_event_types
			where verb = 'inhaling'
			order by type asc
		`);
		meEventTypes = result.rows;
	} catch (error) {
		throw new Error(
			`Error fetching me event types: ${error instanceof Error ? error.message : error}`
		);
	}

	return meEventTypes;
};
