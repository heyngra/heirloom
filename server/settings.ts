import { readFileSync, writeFileSync } from 'node:fs';
import { Type as t, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

export const MOST_PORT = 65535;
export const MINECRAFT_PORT = 25565;
const EDITOR_PORT = 3000;

const Port = (port: number) => t.Integer({ minimum: 1, maximum: MOST_PORT, default: port });

const Settings = t.Object({
  minecraftPort: Port(MINECRAFT_PORT),
  editorPort: Port(EDITOR_PORT),
  portPerRow: t.Boolean({ default: process.platform === 'darwin' }),
  behindProxy: t.Boolean({ default: false }),
  openEditor: t.Boolean({ default: true }),
});

export type Settings = Static<typeof Settings>;

const readFile = (path: string): object => {
  try {
    return Object(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    return {};
  }
};

export const readSettings = (path: string, overrides: { minecraftPort?: string; editorPort?: string } = {}): Settings => {
  const given = Object.fromEntries(Object.entries(overrides).filter(([, value]) => value !== undefined));
  const settings = Value.Default(Settings, Value.Convert(Settings, { ...readFile(path), ...given }));
  return Value.Check(Settings, settings) ? settings : Value.Create(Settings);
};

export const writeSettings = (path: string, settings: Settings) => writeFileSync(path, JSON.stringify(settings, null, 2));
