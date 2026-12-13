import assert from 'node:assert/strict';
import MarkdownIt from 'markdown-it';
import footnote from 'markdown-it-footnote';

// Named references and their sibling JSON definitions belong to each piece of
// writing. Labels can repeat across owners; displayed numbers span the curation.
const markdown = new MarkdownIt('commonmark', { html: false }).use(footnote);
markdown.renderer.rules.footnote_ref = (tokens, index, _options, env) => {
	assert(env?.numbers instanceof Map);
	return `[${env.numbers.get(tokens[index].meta?.id)}]`;
};
markdown.renderer.rules.footnote_open = () => '<li>';
markdown.renderer.rules.footnote_close = (_tokens, _index, _options, env) =>
	env?.compact ? '</li>' : '</li>\n';
markdown.renderer.rules.footnote_anchor = () => '';
for (const kind of ['paragraph_open', 'paragraph_close']) {
	markdown.renderer.rules[kind] = (tokens, index, options, env, renderer) => {
		if (env?.compact && (!env.blocks || env.renderingFootnote)) {
			return '';
		}
		const result = renderer.renderToken(tokens, index, options);
		return env?.compact ? result.trimEnd() : result;
	};
}
for (const kind of [
	'heading_open',
	'heading_close',
	'bullet_list_open',
	'bullet_list_close',
	'ordered_list_open',
	'ordered_list_close',
	'list_item_open',
	'list_item_close'
]) {
	markdown.renderer.rules[kind] = (tokens, index, options, env, renderer) => {
		const result = renderer.renderToken(tokens, index, options);
		return env?.compact && env.blocks ? result.trimEnd() : result;
	};
}
markdown.renderer.rules.hardbreak = (_tokens, _index, _options, env) =>
	env?.compact ? '<br />' : '<br>\n';
markdown.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
	if (env?.compact) {
		const target =
			env.targets instanceof Map
				? env.targets.get(tokens[index].attrGet('href'))
				: null;
		if (target) {
			tokens[index].attrSet('target', target);
		}
		tokens[index].attrSet('rel', 'noopener noreferrer');
	}
	return renderer.renderToken(tokens, index, options);
};

// The parser would otherwise silently keep only the last duplicate definition.
markdown.core.ruler.before(
	'footnote_tail',
	'check_footnote_owners',
	(state) => {
		const labels = new Set();
		for (const token of state.tokens) {
			if (token.type === 'footnote_reference_open') {
				assert(!labels.has(token.meta?.label), 'Duplicate footnote definition');
				labels.add(token.meta?.label);
			}
		}
	}
);

/**
 * Render title, intro and entry Markdown in publication order, each in its own
 * reference scope. The caller supplies only the pieces still in the curation.
 * @param {string[]} pieces
 * @param {{compact?: boolean, blocks?: boolean, targets?: Map<string, string | null | undefined>}} [options]
 */
export const renderFootnotedPieces = (pieces, options = {}) => {
	const parsed = pieces.map((piece) => {
		const env = {
			...options,
			renderingFootnote: false,
			numbers: new Map(),
			footnotes: {
				refs: /** @type {Record<string, number>} */ ({}),
				list: /** @type {unknown[]} */ ([])
			}
		};
		const source = options.compact
			? piece.replace(/ +(?=\n|$)/g, (spaces) => '&#32;'.repeat(spaces.length))
			: piece;
		const tokens = markdown.parse(source, env);
		assert(
			Object.values(env.footnotes.refs).every((id) => id >= 0),
			'Unreferenced footnote needs review; its text must not be discarded'
		);
		const start = tokens.findIndex(
			(token) => token.type === 'footnote_block_open'
		);
		const content = start < 0 ? tokens : tokens.slice(0, start);
		const notes = new Map();
		for (let index = start + 1; start >= 0 && index < tokens.length; index++) {
			const token = tokens[index];
			if (token.type === 'footnote_open') {
				const end = tokens.findIndex(
					(token, position) =>
						position > index && token.type === 'footnote_close'
				);
				notes.set(token.meta?.id, tokens.slice(index, end + 1));
				index = end;
			}
		}
		return { content, notes, env };
	});
	/** @type {{tokens: ReturnType<typeof markdown.parse>, env: typeof parsed[number]['env']}[]} */
	const ordered = [];
	/** @param {ReturnType<typeof markdown.parse>} tokens @param {typeof parsed[number]} piece */
	const numberReferences = (tokens, piece) => {
		for (const token of tokens) {
			if (
				token.type === 'footnote_ref' &&
				!piece.env.numbers.has(token.meta?.id)
			) {
				piece.env.numbers.set(token.meta?.id, ordered.length + 1);
				ordered.push({
					tokens: piece.notes.get(token.meta?.id),
					env: piece.env
				});
				numberReferences(piece.notes.get(token.meta?.id), piece);
			}
			if (token.children) {
				numberReferences(token.children, piece);
			}
		}
	};
	// Number a note on its first reference, including its nested notes before
	// continuing the page. Repeated references to that note keep the same number.
	for (const piece of parsed) {
		numberReferences(piece.content, piece);
	}
	const contents = parsed.map(({ content, env }) =>
		markdown.renderer.render(content, markdown.options, env)
	);
	const footnotes = ordered
		.map(({ tokens, env }) => {
			env.renderingFootnote = true;
			return markdown.renderer.render(tokens, markdown.options, env);
		})
		.join('');
	return { contents, footnotes: footnotes ? `<ol>${footnotes}</ol>` : '' };
};
