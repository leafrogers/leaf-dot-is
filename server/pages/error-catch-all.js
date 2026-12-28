import config from '../config.js';
import { importFile, logger, toHtmlDocString } from '../helpers.js';

const commonCss = importFile('server/pages/common.css');

/**
 * @param {ExpressError} error
 * @param {ExpressRequest} req
 * @param {ExpressResponse} res
 * @param {NextFunction} next
 */
export const controller = async (error, req, res, next) => {
	const acceptsHtml = Boolean(req.accepts('html'));

	if (res.headersSent) {
		logRequestError(error, req, 500);

		return next(error);
	}

	try {
		const data = getData({
			error,
			status: error.status
		});

		if (acceptsHtml) {
			const html = await view(data);

			res.status(data.status).send(html);
		} else {
			res.status(data.status).json({
				message: data.message,
				status: data.status
			});
		}

		logRequestError(error, req, data.status);
	} catch (err) {
		logRequestError(err, req, 500);
		next(err);
	}
};

/**
 * @param {unknown} error
 * @param {ExpressRequest} req
 * @param {number} status
 */
const logRequestError = (error, req, status) => {
	const level = status >= 500 ? 'error' : 'debug';

	logger[level]({
		event: 'PROCESSING_ERROR',
		error,
		method: req.method,
		pathname: req.path,
		requestId: req.get('X-Request-ID'),
		status
	});
};

/**
 * @param {object} settings
 * @param {Error} settings.error
 * @param {number} settings.status
 *
 * @returns {ViewModel}
 */
const getData = ({ error, status = 0 }) => {
	const publicStatus = status < 400 ? 500 : status;

	return {
		message: config.IS_PRODUCTION ? 'Something went wrong.' : error.message,
		navLevels: [],
		status: publicStatus,
		title: `An error happened (${publicStatus})`
	};
};

/**
 * @param {ViewModel} settings
 */
const view = ({ message, title }) => {
	return toHtmlDocString({
		body: `
			<p>${message}</p>
		`,
		navLevels: [],
		styles: commonCss,
		title
	});
};

/**
 * @typedef PageSpecificViewModel
 * @property {number} status
 * @property {string} message
 *
 * @typedef {BaseUiViewModel & PageSpecificViewModel} ViewModel
 */
