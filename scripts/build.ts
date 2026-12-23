import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { version } from '../package.json';
import { buildEditor, readPlaceholders } from '../server/assets.ts';
import { ICON_SIZE } from '../server/story.ts';

const ROOT = join(import.meta.dir, '..');
const TARGETS = {
  'bun-windows-x64': 'heirloom-windows.exe',
  'bun-linux-x64': 'heirloom-linux',
  'bun-linux-arm64': 'heirloom-linux-arm64',
  'bun-darwin-arm64': 'heirloom-mac',
  'bun-darwin-x64': 'heirloom-mac-intel',
} as const;
const ICO_HEADER_BYTES = 22;
const ICO_COLOR_BITS = 32;
const HOST = `bun-${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`;

const [images, files] = await Promise.all([readPlaceholders(), buildEditor()]);
const editor = Object.fromEntries(
  await Promise.all(
    [...files].map(
      async ([route, file]) => [route, { type: file.type, base64: Buffer.from(await file.arrayBuffer()).toString('base64') }] as const,
    ),
  ),
);
const contents = `const files: Record<string, { type: string; base64: string }> = ${JSON.stringify(editor)};
export const loadEditor = async () =>
  new Map(Object.entries(files).map(([route, { type, base64 }]): [string, Blob] => [route, new Blob([Buffer.from(base64, 'base64')], { type })]));
export const placeholders: Record<string, string> = ${JSON.stringify(images)};`;

const trim = { locales: ['en'] };

const compile = async (outfile: string, options: Partial<Bun.CompileBuildOptions>) => {
  await Bun.build({
    entrypoints: [join(ROOT, 'server/main.ts')],
    compile: { outfile, trim, ...options },
    minify: true,
    plugins: [
      {
        name: 'embed-assets',
        setup: (build) => void build.onLoad({ filter: /server[\\/]embedded\.ts$/ }, () => ({ contents, loader: 'ts' })),
      },
    ],
  });
  console.log(`Built ${outfile}`);
};

const toIco = (png: Uint8Array) => {
  const header = Buffer.alloc(ICO_HEADER_BYTES);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(ICON_SIZE, 6);
  header.writeUInt8(ICON_SIZE, 7);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(ICO_COLOR_BITS, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(ICO_HEADER_BYTES, 18);
  return Buffer.concat([header, png]);
};

const compileHere = async (outfile: string) => {
  const options = { aot: true, functionSource: false };
  if (process.platform !== 'win32') return compile(outfile, options);
  const folder = mkdtempSync(join(tmpdir(), 'heirloom-icon-'));
  const icon = join(folder, 'heirloom.ico');
  try {
    await Bun.write(icon, toIco(await Bun.file(join(ROOT, 'server/assets/scene.png')).bytes()));
    await compile(outfile, {
      ...options,
      windows: { icon, title: 'Heirloom', description: 'Heirloom', publisher: 'heyngra', version, copyright: 'Copyright (c) 2026 heyngra' },
    });
  } finally {
    rmSync(folder, { recursive: true });
  }
};

const [output = join(ROOT, process.platform === 'win32' ? 'heirloom.exe' : 'heirloom')] = process.argv.slice(2);

if (output === 'all') {
  for (const [target, name] of Object.entries(TARGETS)) {
    const outfile = join(ROOT, 'dist', name);
    await (target === HOST ? compileHere(outfile) : compile(outfile, { target: target as keyof typeof TARGETS }));
  }
} else await compileHere(output);
