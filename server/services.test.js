import { Pool } from 'postgres-pool';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from './logger.js';
import { fetchMeEvents, fetchMeEventTypes, logPoolEvents } from './services.js';

const query = vi.spyOn(Pool.prototype, 'query');

beforeEach(() => {
	query.mockReset().mockResolvedValue({
		command: 'SELECT',
		fields: [],
		oid: 0,
		rowCount: 0,
		rows: []
	});
});

describe('Inhaling database queries', () => {
	it('restricts the unfiltered feed to the recent past, newest first, with a 200 event cap', async () => {
		await expect(fetchMeEvents()).resolves.toEqual([]);

		expect(query).toHaveBeenCalledWith(
			expect.stringMatching(/timestamp <= current_timestamp/),
			[]
		);
		const sql = query.mock.calls[0][0];
		expect(sql).toContain(
			"timestamp >= current_timestamp at time zone 'UTC' - interval '6 days'"
		);
		expect(sql).toMatch(/order by timestamp desc\s+limit 200/);
		expect(sql).not.toContain('where type_short');
		expect(sql).toContain("and verb = 'inhaling'");
	});

	it.each(['listened', "unknown' OR '1'='1"])(
		'passes category %s as a parameter rather than SQL',
		async (category) => {
			await expect(fetchMeEvents(category)).resolves.toEqual([]);

			expect(query).toHaveBeenCalledWith(
				expect.stringContaining('where type_short = $1'),
				[category]
			);
			const sql = query.mock.calls[0][0];
			expect(sql).not.toContain(category);
			expect(sql).not.toContain("interval '6 days'");
			expect(sql).toContain('timestamp <= current_timestamp');
			expect(sql).toContain("and verb = 'inhaling'");
			expect(sql).toMatch(/order by timestamp desc\s+limit 200/);
		}
	);

	it('requests only inhaling categories and sorts them alphabetically', async () => {
		await expect(fetchMeEventTypes()).resolves.toEqual([]);

		expect(query).toHaveBeenCalledWith(
			expect.stringMatching(
				/from lis.me_event_types\s+where verb = 'inhaling'\s+order by type asc/
			)
		);
	});
});

describe('Database logs', () => {
	it('routes activity, recovery and background errors to the appropriate levels', async () => {
		const debug = vi.spyOn(logger, 'debug').mockReturnValue();
		const warn = vi.spyOn(logger, 'warn').mockReturnValue();
		const errorLog = vi.spyOn(logger, 'error').mockReturnValue();
		const pool = new Pool({ connectionString: '' });
		const error = Object.assign(new Error('Connection lost'), {
			code: 'ECONNRESET'
		});

		logPoolEvents(pool);
		pool.emit('connectionAddedToPool', {
			connectionId: 'test',
			retryAttempt: 0,
			startTime: 1n
		});
		pool.emit('connectionIdle');
		pool.emit('retryConnectionOnError');
		pool.emit('waitingForDatabaseToStart');
		pool.emit('queryDeniedForConnectionError');
		pool.emit('queryDeniedForReadOnlyTransaction');
		pool.emit('error', error);
		expect(debug).toHaveBeenCalledWith({
			event: 'DB_POOL_ACTIVITY',
			poolEvent: 'connectionIdle'
		});
		expect(debug).toHaveBeenCalledWith({
			event: 'DB_POOL_ACTIVITY',
			poolEvent: 'connectionAddedToPool'
		});
		expect(warn).toHaveBeenCalledTimes(4);
		expect(warn).toHaveBeenCalledWith({
			event: 'DB_RECOVERY_ATTEMPT',
			poolEvent: 'retryConnectionOnError'
		});
		expect(errorLog).toHaveBeenCalledExactlyOnceWith({
			event: 'DB_POOL_ERROR',
			error
		});

		await pool.end();
	});

	it.each([fetchMeEvents, fetchMeEventTypes])(
		'preserves the original query failure as a cause',
		async (fetch) => {
			const error = Object.assign(new Error('Connection lost'), {
				code: 'ECONNRESET'
			});

			query.mockRejectedValueOnce(error);

			await expect(fetch()).rejects.toHaveProperty('cause', error);
		}
	);
});
