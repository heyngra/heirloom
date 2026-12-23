import { Type as t } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { openDatabase, readAll } from './database.ts';
import { Hero } from './schema.ts';

const HeroRow = t.Object({ uuid: t.String(), turn: t.Number(), hero: t.String() });
const HouseholdRow = t.Object({ ip: t.String(), uuid: t.String() });

export type Player = { uuid: string; turn: number; hero: Hero };

export const createSaves = (path: string) => {
  const db = openDatabase(
    path,
    `CREATE TABLE IF NOT EXISTS heroes (
      story INTEGER NOT NULL, uuid TEXT NOT NULL, turn INTEGER NOT NULL, hero TEXT NOT NULL, PRIMARY KEY (story, uuid)
    ) STRICT`,
    'CREATE TABLE IF NOT EXISTS households (ip TEXT PRIMARY KEY, uuid TEXT NOT NULL) STRICT',
  );

  const moveOldPlayers = db.transaction(() => {
    db.run('INSERT INTO heroes SELECT stories.id, uuid, turn, hero FROM players JOIN stories ON live = 1');
    db.run('DROP TABLE players');
  });
  if (db.query("SELECT 1 FROM sqlite_master WHERE name = 'players'").get()) moveOldPlayers();

  const forStory = (story: number) => ({
    players: (): Player[] =>
      readAll(db, HeroRow, 'SELECT uuid, turn, hero FROM heroes WHERE story = ?', story).map((row) => ({
        ...row,
        hero: Value.Parse(Hero, JSON.parse(row.hero)),
      })),
    households: () => readAll(db, HouseholdRow, 'SELECT ip, uuid FROM households'),
    savePlayer: ({ uuid, turn, hero }: Player) =>
      void db
        .query('INSERT OR REPLACE INTO heroes (story, uuid, turn, hero) VALUES (?, ?, ?, ?)')
        .run(story, uuid, turn, JSON.stringify(hero)),
    saveHousehold: (ip: string, uuid: string) => void db.query('INSERT OR REPLACE INTO households (ip, uuid) VALUES (?, ?)').run(ip, uuid),
  });

  return {
    forStory,
    removeStory: (story: number) => void db.query('DELETE FROM heroes WHERE story = ?').run(story),
    close: () => db.close(),
  };
};

export type Saves = ReturnType<typeof createSaves>;
export type StorySaves = ReturnType<Saves['forStory']>;
