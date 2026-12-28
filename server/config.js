/**
 * @param {object} object
 */
export const assertNoUndefinedValues = (object) => {
	const keysWithUndefinedValues = [];

	for (const [key, value] of Object.entries(object)) {
		if (typeof value === 'undefined') {
			keysWithUndefinedValues.push(key);
		}
	}

	if (keysWithUndefinedValues.length) {
		throw new Error(
			`Expected all config variables to be defined but found the following undefined variables: ${keysWithUndefinedValues.join(
				', '
			)}.`
		);
	}
};

const config = {
	APP_FRIENDLY_NAME: 'leaf.is',
	APP_FRIENDLY_DESCRIPTION: 'The personal website of Leaf Rogers',
	BASE_URL: process.env.BASE_URL,
	IS_PRODUCTION: process.env.NODE_ENV === 'production',
	LOG_LEVEL: process.env.LOG_LEVEL,
	PERMALINK_BASE_URL: process.env.PERMALINK_BASE_URL,
	PG_CONNECTION_STRING: process.env.PG_CONNECTION_STRING,
	PORT: process.env.PORT || 3002,
	USES_CLIENT_JS: true
};

assertNoUndefinedValues(config);

export default config;
