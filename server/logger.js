import pino from 'pino';
import config from './config.js';

/**
 * Only select diagnostic fields: database errors can carry row details and SQL.
 * @param {unknown} error
 * @param {Set<unknown>} [seen]
 * @returns {object | undefined}
 */
const serializeError = (error, seen = new Set()) => {
	if (!(error instanceof Error) || seen.has(error)) {
		return undefined;
	}

	seen.add(error);

	return {
		cause: serializeError(error.cause, seen),
		code:
			'code' in error && typeof error.code === 'string'
				? error.code
				: undefined,
		message: error.message,
		stack: error.stack,
		type: error.name
	};
};

/**
 * @param {string} [level]
 * @param {import('pino').DestinationStream} [destination]
 */
export const createLogger = (
	level = config.LOG_LEVEL,
	destination = process.stdout
) =>
	pino(
		{
			formatters: { level: (label) => ({ level: label }) },
			level,
			serializers: { error: (error) => serializeError(error) },
			timestamp: pino.stdTimeFunctions.isoTime
		},
		destination
	);

export const logger = createLogger();
