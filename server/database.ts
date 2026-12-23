import { Database, type SQLQueryBindings } from 'bun:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { TSchema } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';

export const openDatabase = (path: string, ...setup: string[]) => {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  for (const sql of ['PRAGMA journal_mode = WAL', 'PRAGMA synchronous = NORMAL', ...setup]) db.run(sql);
  return db;
};

export const readAll = <T extends TSchema>(db: Database, schema: T, sql: string, ...values: SQLQueryBindings[]) =>
  db
    .query(sql)
    .all(...values)
    .map((row) => Value.Parse(schema, row));
