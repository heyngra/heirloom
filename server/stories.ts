import { Type as t, type Static } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { findProblems } from './checks.ts';
import { openDatabase, readAll } from './database.ts';
import { fromDataUrl, toDataUrl } from './png.ts';
import { StoryData } from './schema.ts';
import { packStory, readStoryFile, unpackStory } from './sharing.ts';
import type { Images, Story } from './story.ts';

const StoryRow = t.Object({
  id: t.Integer(),
  name: t.String(),
  revision: t.Integer(),
  live: t.Integer(),
  draft: t.String(),
  published: t.Union([t.String(), t.Null()]),
});
const ImageRow = t.Object({ name: t.String(), png: t.Uint8Array() });

export type StorySummary = { id: number; name: string; live: boolean; changed: boolean };
export type Draft = StorySummary & { revision: number; story: StoryData };

type SaveResult = { revision: number } | 'missing' | 'stale';

const parseStory = (json: string) => Value.Parse(StoryData, JSON.parse(json));

const summaryOf = ({ id, name, live, draft, published }: Static<typeof StoryRow>): StorySummary => ({
  id,
  name,
  live: live === 1,
  changed: draft !== published,
});

export const createStories = (path: string, firstName: string, { images: firstImages, ...firstStory }: Story) => {
  const db = openDatabase(
    path,
    `CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
      draft TEXT NOT NULL, published TEXT, live INTEGER NOT NULL DEFAULT 0
    ) STRICT`,
    'CREATE UNIQUE INDEX IF NOT EXISTS one_live_story ON stories (live) WHERE live = 1',
    'CREATE TABLE IF NOT EXISTS images (name TEXT PRIMARY KEY, png BLOB NOT NULL) STRICT',
  );

  const rows = () => readAll(db, StoryRow, 'SELECT * FROM stories ORDER BY id');
  const find = (id: number) => rows().find((row) => row.id === id);
  const list = () => rows().map(summaryOf);

  const images = (): Images =>
    Object.fromEntries(readAll(db, ImageRow, 'SELECT name, png FROM images ORDER BY name').map(({ name, png }) => [name, toDataUrl(png)]));

  const addImages = (added: Images) => {
    const insert = db.query('INSERT INTO images (name, png) VALUES (?, ?)');
    db.transaction(() => {
      for (const [name, url] of Object.entries(added)) insert.run(name, fromDataUrl(url));
    })();
  };

  const get = (id: number): Draft | undefined => {
    const row = find(id);
    return row && { ...summaryOf(row), revision: row.revision, story: parseStory(row.draft) };
  };

  const create = (name: string, story: StoryData) =>
    Number(db.query('INSERT INTO stories (name, draft) VALUES (?, ?)').run(name, JSON.stringify(story)).lastInsertRowid);

  const exportFile = (id: number) => {
    const draft = get(id);
    return draft && packStory(draft.name, draft.story, images());
  };

  const importFile = (text: string) => {
    const file = readStoryFile(text);
    if (!file) return;
    const unpacked = unpackStory(file, images());
    return db.transaction(() => {
      addImages(unpacked.images);
      return create(file.name, unpacked.story);
    })();
  };

  const save = (id: number, revision: number, name: string, story: StoryData): SaveResult => {
    const { changes } = db
      .query('UPDATE stories SET name = ?, draft = ?, revision = revision + 1 WHERE id = ? AND revision = ?')
      .run(name, JSON.stringify(story), id, revision);
    if (changes > 0) return { revision: revision + 1 };
    return find(id) ? 'stale' : 'missing';
  };

  const remove = (id: number) => db.query('DELETE FROM stories WHERE id = ? AND live = 0').run(id).changes > 0;

  const publish = (id: number) =>
    db.transaction(() => {
      db.run('UPDATE stories SET live = 0 WHERE live = 1');
      db.query('UPDATE stories SET live = 1, published = draft WHERE id = ?').run(id);
    })();

  const live = (): { id: number; story: Story } => {
    const row = rows().find((row) => row.live === 1);
    if (!row?.published) throw new Error('No story is live');
    return { id: row.id, story: { ...parseStory(row.published), images: images() } };
  };

  const errors = (story: StoryData) =>
    findProblems(story, new Set(Object.keys(images())))
      .filter(({ error }) => error)
      .map(({ text }) => text);

  if (rows().length === 0) {
    addImages(firstImages);
    publish(create(firstName, firstStory));
  }

  return { list, get, create, save, remove, publish, live, errors, images, addImages, exportFile, importFile, close: () => db.close() };
};

export type Stories = ReturnType<typeof createStories>;
