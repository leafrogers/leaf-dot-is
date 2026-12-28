import { beforeEach, expect, it, vi } from 'vitest';
import { HttpError } from '../helpers.js';
import { logger } from '../logger.js';
import { controller as handleError } from './error-catch-all.js';
import { controller as notFound } from './error-not-found.js';

const debug = vi.spyOn(logger, 'debug').mockReturnValue();
const errorLog = vi.spyOn(logger, 'error').mockReturnValue();

const request = () =>
	/** @type {ExpressRequest} */ (
		/** @type {unknown} */ ({
			accepts: () => false,
			get: () => 'request-123',
			method: 'GET',
			path: '/missing',
			url: '/missing?token=private'
		})
	);

const response = () => {
	const res = {
		headersSent: false,
		json: vi.fn(),
		status: vi.fn()
	};

	res.status.mockReturnValue(res);

	return res;
};

beforeEach(() => {
	debug.mockClear();
	errorLog.mockClear();
});

it('logs a failed request once with useful context and no query string', async () => {
	const error = new HttpError(500, 'Unavailable');
	const res = response();
	const next = vi.fn();

	await handleError(
		error,
		request(),
		/** @type {ExpressResponse} */ (/** @type {unknown} */ (res)),
		next
	);

	expect(errorLog).toHaveBeenCalledExactlyOnceWith({
		event: 'PROCESSING_ERROR',
		error,
		method: 'GET',
		pathname: '/missing',
		requestId: 'request-123',
		status: 500
	});
	expect(debug).not.toHaveBeenCalled();
	expect(next).not.toHaveBeenCalled();
});

it('logs and delegates failures after headers are sent', async () => {
	const error = new HttpError(500, 'Stream failed');
	const res = response();
	const next = vi.fn();

	res.headersSent = true;

	await handleError(
		error,
		request(),
		/** @type {ExpressResponse} */ (/** @type {unknown} */ (res)),
		next
	);

	expect(errorLog).toHaveBeenCalledTimes(1);
	expect(next).toHaveBeenCalledExactlyOnceWith(error);
	expect(res.status).not.toHaveBeenCalled();
});

it('logs response failures once and forwards the failure', async () => {
	const res = response();
	const next = vi.fn();
	const failure = new Error('Response failed');

	res.json.mockImplementation(() => {
		throw failure;
	});

	await handleError(
		new HttpError(500, 'Original failure'),
		request(),
		/** @type {ExpressResponse} */ (/** @type {unknown} */ (res)),
		next
	);

	expect(errorLog).toHaveBeenCalledTimes(1);
	expect(errorLog).toHaveBeenCalledWith(
		expect.objectContaining({ error: failure, status: 500 })
	);

	expect(next).toHaveBeenCalledExactlyOnceWith(failure);
});

it('keeps expected client errors at debug', async () => {
	await handleError(
		new HttpError(405, 'Not allowed'),
		request(),
		/** @type {ExpressResponse} */ (/** @type {unknown} */ (response())),
		vi.fn()
	);

	expect(debug).toHaveBeenCalledWith(expect.objectContaining({ status: 405 }));
	expect(errorLog).not.toHaveBeenCalled();
});

it('logs 404s without query strings', async () => {
	await notFound(
		request(),
		/** @type {ExpressResponse} */ (/** @type {unknown} */ (response()))
	);

	expect(debug).toHaveBeenCalledExactlyOnceWith({
		event: 'ROUTE_NOT_FOUND',
		acceptsHtml: false,
		method: 'GET',
		pathname: '/missing',
		requestId: 'request-123',
		status: 404
	});
	expect(errorLog).not.toHaveBeenCalled();
});
