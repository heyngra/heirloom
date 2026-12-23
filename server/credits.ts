import { join } from 'node:path';

const ROOT = join(import.meta.dir, '..');

const PARTS = [
  ['Notice', 'NOTICE'],
  ['Heirloom', 'LICENSE'],
  ['Fonts', 'editor/fonts/CREDITS.txt'],
  ['IBM Plex Sans', 'editor/fonts/OFL.txt'],
  ...['react', 'react-dom', 'scheduler', 'immer'].map((name) => [name, `node_modules/${name}/LICENSE`] as const),
  ['@sinclair/typebox', 'node_modules/@sinclair/typebox/license'],
] as const;

export const readCredits = async () => {
  const parts = await Promise.all(
    PARTS.map(async ([title, path]) => `${title}\n${'='.repeat(title.length)}\n\n${(await Bun.file(join(ROOT, path)).text()).trim()}`),
  );
  return parts.join('\n\n\n');
};
