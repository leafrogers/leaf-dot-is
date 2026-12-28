import { describe, expect, it } from 'vitest';
import { createLogger } from './logger.js';

const captureLogs = (level = 'info') => {
	/** @type {object[]} */
	const records = [];
	const logger = createLogger(level, {
		write: (line) => {
			records.push(JSON.parse(line));
		}
	});

	return { logger, records };
};

describe('Structured logging', () => {
	it('filters debug logs and writes timestamped JSON with readable severity', () => {
		const { logger, records } = captureLogs();

		logger.debug({ event: 'DB_POOL_ACTIVITY' });
		logger.info({ event: 'APP_STARTED' });
		logger.warn({ event: 'DB_RECOVERY_ATTEMPT' });
		logger.error({ event: 'DB_POOL_ERROR' });
		expect(records).toEqual([
			expect.objectContaining({
				event: 'APP_STARTED',
				level: 'info',
				time: expect.stringMatching(/^\d{4}-/)
			}),
			expect.objectContaining({ event: 'DB_RECOVERY_ATTEMPT', level: 'warn' }),
			expect.objectContaining({ event: 'DB_POOL_ERROR', level: 'error' })
		]);
	});

	it('can enable debug output or suppress all output', () => {
		const debug = captureLogs('debug');
		const silent = captureLogs('silent');

		debug.logger.debug({ event: 'ROUTE_NOT_FOUND' });
		silent.logger.error({ event: 'DB_POOL_ERROR' });
		expect(debug.records).toHaveLength(1);
		expect(silent.records).toEqual([]);
	});

	it('retains error diagnostics and causes without copying database payloads', () => {
		const { logger, records } = captureLogs();
		const cause = Object.assign(new Error('Database unavailable'), {
			code: 'ECONNRESET',
			detail: 'private row',
			parameters: ['private parameter'],
			password: 'private password',
			query: 'private SQL'
		});
		const error = new Error('Error fetching me events', { cause });

		logger.error({ event: 'PROCESSING_ERROR', error });
		expect(records).toEqual([
			expect.objectContaining({
				error: {
					cause: {
						code: 'ECONNRESET',
						message: cause.message,
						stack: cause.stack,
						type: 'Error'
					},
					message: error.message,
					stack: error.stack,
					type: 'Error'
				}
			})
		]);
		expect(JSON.stringify(records)).not.toContain('private');
	});

	it('handles circular causes without recursive logging failures', () => {
		const { logger, records } = captureLogs();
		const error = new Error('Loop');

		error.cause = error;
		logger.error({ event: 'DB_POOL_ERROR', error });
		expect(records).toHaveLength(1);
	});

	it('rejects invalid level configuration', () => {
		expect(() => captureLogs('invalid')).toThrow();
	});
});
