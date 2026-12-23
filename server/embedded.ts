import { buildEditor, readPlaceholders } from './assets.ts';

export const loadEditor = buildEditor;
export const placeholders = await readPlaceholders();
