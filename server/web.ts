import { Type as t, type Static, type TSchema } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { loadEditor } from './embedded.ts';
import type { Game } from './game.ts';
import { isIcon } from './png.ts';
import { THIS_COMPUTER } from './ports.ts';
import type { Saves } from './saves.ts';
import { IconFiles, StoryData, StoryName } from './schema.ts';
import type { Stories } from './stories.ts';
import { ICON_SIZE } from './story.ts';

export const IS_DEVELOPMENT = process.env.NODE_ENV === 'development';
const LOCAL_HOSTS = [THIS_COMPUTER, 'localhost'];

const NewStory = t.Object({ name: StoryName, story: StoryData });
const SavedStory = t.Object({ name: StoryName, revision: t.Integer(), story: StoryData });
const Revision = t.Object({ revision: t.Integer() });

const refuse = (status: number, message: string) => new Response(message, { status });
const missing = () => refuse(404, 'This story does not exist');
const stale = () => refuse(409, 'This story was changed somewhere else');
const done = () => Response.json({ ok: true });

const isLocal = ({ url, headers }: Request) => {
  const { host, hostname } = new URL(url);
  const origin = headers.get('origin');
  return LOCAL_HOSTS.includes(hostname) && (origin === null || origin === `http://${host}`);
};

type Handler = (request: Bun.BunRequest<string>) => Response | Promise<Response>;

const idOf = ({ params }: Bun.BunRequest<string>) => Number(params.id);

const local =
  (handle: Handler): Handler =>
  (request) =>
    isLocal(request) ? handle(request) : refuse(403, 'The editor only answers on this computer');

const withBody = <T extends TSchema>(schema: T, handle: (body: Static<T>, id: number) => Response) =>
  local(async (request) => {
    const body: unknown = await request.json().catch(() => undefined);
    return Value.Check(schema, body)
      ? handle(Value.Parse(schema, body), idOf(request))
      : refuse(422, 'The server does not understand this data');
  });

const withId = (handle: (id: number) => Response) => local((request) => handle(idOf(request)));

export const startWeb = async (game: Game, stories: Stories, saves: Saves, port: number) => {
  let editor = await loadEditor();

  const save = ({ name, revision, story }: Static<typeof SavedStory>, id: number) => {
    const result = stories.save(id, revision, name, story);
    if (result === 'missing') return missing();
    return result === 'stale' ? stale() : Response.json(result);
  };
  const remove = (id: number) => {
    if (!stories.remove(id)) return refuse(409, 'The live story cannot be deleted');
    saves.removeStory(id);
    return done();
  };
  const goLive = ({ revision }: Static<typeof Revision>, id: number) => {
    const draft = stories.get(id);
    if (!draft) return missing();
    if (draft.revision !== revision) return stale();
    const [error] = stories.errors(draft.story);
    if (error) return refuse(422, error);
    stories.publish(id);
    game.changeStory(stories.live().story, saves.forStory(id));
    return done();
  };
  const importStory = async (request: Request) => {
    const id = stories.importFile(await request.text());
    return id === undefined
      ? refuse(422, 'This is not a Heirloom story, or it comes from a newer version of Heirloom')
      : Response.json({ id });
  };
  const addImages = (images: Static<typeof IconFiles>) => {
    const existing = stories.images();
    if (Object.keys(images).some((name) => existing[name])) return refuse(409, 'A picture with this name already exists');
    if (!Object.values(images).every(isIcon)) return refuse(422, `Pictures must be PNG files of ${ICON_SIZE} by ${ICON_SIZE} pixels`);
    stories.addImages(images);
    return done();
  };
  const orMissing = (value: object | undefined) => (value ? Response.json(value) : missing());

  return Bun.serve({
    hostname: THIS_COMPUTER,
    port,
    development: false,
    routes: {
      '/api/health': { GET: local(() => Response.json({ players: game.playerCount() })) },
      '/api/stories': {
        GET: local(() => Response.json(stories.list())),
        POST: withBody(NewStory, ({ name, story }) => Response.json({ id: stories.create(name, story) })),
      },
      '/api/stories/import': { POST: local(importStory) },
      '/api/stories/:id': { GET: withId((id) => orMissing(stories.get(id))), PUT: withBody(SavedStory, save), DELETE: withId(remove) },
      '/api/stories/:id/export': { GET: withId((id) => orMissing(stories.exportFile(id))) },
      '/api/stories/:id/live': { POST: withBody(Revision, goLive) },
      '/api/images': { GET: local(() => Response.json(stories.images())), POST: withBody(IconFiles, addImages) },
    },
    fetch: async (request) => {
      if (!isLocal(request)) return refuse(403, 'The editor only answers on this computer');
      const { pathname } = new URL(request.url);
      if (IS_DEVELOPMENT && pathname === '/') editor = await loadEditor();
      const file = editor.get(pathname);
      return file && request.method === 'GET' ? new Response(file) : refuse(404, 'Not found');
    },
  });
};
