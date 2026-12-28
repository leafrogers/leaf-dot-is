import { Pool } from 'postgres-pool';
import config from './config.js';
import { createCurationStore } from './curation-store.js';
import { readGrooklets } from './grooklet-store.js';
import { logger } from './logger.js';

const pool = new Pool({
	connectionString: config.PG_CONNECTION_STRING || '',
	connectionTimeoutMillis: 16_000,
	idleTimeoutMillis: 8_000,
	poolSize: 8
});

const supabaseWeeknotes = createCurationStore((sql, values) =>
	pool.query(sql, values)
);

/** @param {Pool} pool */
export const logPoolEvents = (pool) => {
	const activityEvents = /** @type {const} */ ([
		'connectionAddedToPool',
		'connectionIdle',
		'connectionRemovedFromIdlePool',
		'connectionRemovedFromPool',
		'connectionRequestDequeued',
		'connectionRequestQueued',
		'idleConnectionActivated'
	]);
	const recoveryEvents = /** @type {const} */ ([
		'queryDeniedForConnectionError',
		'queryDeniedForReadOnlyTransaction',
		'retryConnectionOnError',
		'waitingForDatabaseToStart'
	]);

	for (const poolEvent of activityEvents) {
		pool.on(poolEvent, () => {
			logger.debug({ event: 'DB_POOL_ACTIVITY', poolEvent });
		});
	}
	for (const poolEvent of recoveryEvents) {
		pool.on(poolEvent, () => {
			logger.warn({ event: 'DB_RECOVERY_ATTEMPT', poolEvent });
		});
	}
	pool.on('error', (error) => {
		logger.error({ event: 'DB_POOL_ERROR', error });
	});
};

logPoolEvents(pool);

export const listPublicWeeknotes = () => supabaseWeeknotes.list();

/** @param {string} slug */
export const getPublicWeeknote = (slug) => supabaseWeeknotes.get(slug);

export const fetchGrooklets = () =>
	readGrooklets((sql, values) => pool.query(sql, values));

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
		throw new Error('Error fetching me events', { cause: error });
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
		throw new Error('Error fetching me event types', { cause: error });
	}

	return meEventTypes;
};
