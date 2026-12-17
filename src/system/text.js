/** A character that's part of what a double-click selects: words, paths and addresses. */
export const WORD = /[\p{L}\p{N}\p{M}_\-./\\~:@%+?=&#$]/u;

/** One line of plain text for a title. */
export const tidy = (text) => (typeof text === 'string' ? text.slice(0, 500).replace(/[\p{Cc}\s]+/gu, ' ').trim().slice(0, 200) : '');

/** Tidies a name the user typed. Returns '' if nothing usable is left. */
export const cleanName = (name) => name.replace(/\p{Cc}/gu, '').trim().slice(0, 40);
