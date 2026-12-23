import { readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { readCredits } from './credits.ts';
import { toDataUrl } from './png.ts';
import type { Images } from './story.ts';

const PLACEHOLDERS = join(import.meta.dir, 'assets');
const EDITOR_PAGE = join(import.meta.dir, '../editor/index.html');

export const readPlaceholders = async (): Promise<Images> => {
  const files = readdirSync(PLACEHOLDERS).filter((file) => file.endsWith('.png'));
  return Object.fromEntries(
    await Promise.all(
      files.map(async (file) => [basename(file, '.png'), toDataUrl(await Bun.file(join(PLACEHOLDERS, file)).bytes())] as const),
    ),
  );
};

export const buildEditor = async (): Promise<Map<string, Blob>> => {
  const { outputs } = await Bun.build({ entrypoints: [EDITOR_PAGE], minify: true, publicPath: '/' });
  const isPage = ({ kind, type }: Bun.BuildArtifact) => kind === 'entry-point' && type.startsWith('text/html');
  const files = outputs.map((file): [string, Blob] => [isPage(file) ? '/' : `/${file.path.replace(/^\.\//, '')}`, file]);
  return new Map([...files, ['/licences.txt', new Blob([await readCredits()], { type: 'text/plain;charset=utf-8' })]]);
};
