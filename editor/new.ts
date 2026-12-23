import { namedVariables } from '../server/checks.ts';
import type { Answer, Choice, Enemy, Scene, StoryData, Tell, Versions } from '../server/story.ts';

const COLUMN = 320;
const ROW_GAP = 60;
const CLOSEST = 20;
export const NODE_WIDTH = 200;
export const SCENE_HEIGHT = 126;

const takenIds = (story: StoryData) => {
  const choices = Object.values(story.scenes).flatMap((scene) => scene.choices.map(({ id }) => id));
  const heirlooms = story.heirlooms.map(({ id }) => id);
  const others = [story.scenes, story.enemies, story.items].flatMap((group) => Object.keys(group));
  return new Set(['generation', ...namedVariables(story), ...choices, ...heirlooms, ...others]);
};

export const newId = (story: StoryData, name: string) => {
  const words = name
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .split(/[\s_-]+/)
    .filter(Boolean);
  const joined = words.map((word, i) => (i === 0 ? word[0]!.toLowerCase() : word[0]!.toUpperCase()) + word.slice(1)).join('');
  const base = /^[a-z]/i.test(joined) ? joined : `new${joined}`;
  const taken = takenIds(story);
  let id = base;
  for (let i = 2; taken.has(id) || id in {}; i++) id = `${base}${i}`;
  return id;
};

const always = <T>(otherwise: T): Versions<T> => ({ variants: [], otherwise });

const freeSpot = (story: StoryData, near: string | undefined) => {
  const spots = Object.values(story.layout);
  const start = near === undefined ? undefined : story.layout[near];
  const spot = start ? { x: start.x + COLUMN, y: start.y } : { x: 0, y: 0 };
  const isTaken = () =>
    spots.some(({ x, y }) => Math.abs(x - spot.x) < NODE_WIDTH + CLOSEST && Math.abs(y - spot.y) < SCENE_HEIGHT + CLOSEST);
  while (isTaken()) spot.y += SCENE_HEIGHT + ROW_GAP;
  return spot;
};

export const addScene = (story: StoryData, name: string, icon: string, near?: string) => {
  const id = newId(story, name);
  story.layout[id] = freeSpot(story, near);
  const choice = (number: number): Choice => ({
    id: newId(story, `${id} choice ${number}`),
    ...always({ title: `Choice ${number}`, detail: '', icon, result: '' }),
  });
  const scene: Scene = { name, summary: '', description: '', icon, choices: [choice(1), choice(2), choice(3), choice(4)] };
  story.scenes[id] = scene;
  return id;
};

export const newTell = (id: string): Tell => ({ id, text: 'It gets ready to strike.', damage: 3, hit: 'It hits you.' });

export const addEnemy = (story: StoryData, name: string, icon: string, near?: string) => {
  const id = newId(story, name);
  story.layout[id] = freeSpot(story, near);
  const answer = (title: string, detail: string, rest: Pick<Answer, 'success' | 'roll'>) =>
    always<Answer>({ title, detail, icon, ...rest });
  const enemy: Enemy = {
    name,
    description: '',
    icon,
    health: 14,
    answers: {
      avoid: answer('Step aside', '', {
        success: { result: 'It misses you and stumbles.', staggers: true },
        roll: { needs: 7, failure: { result: 'You are too slow.', takes: 1 } },
      }),
      strike: answer('Strike', '', {
        success: { result: 'You hit it.', deals: 4 },
        roll: { needs: 7, failure: { result: 'You miss.', takes: 1 } },
      }),
      trick: answer('Try a trick', '', {
        success: { result: 'It works.', deals: 2 },
        roll: { needs: 5, failure: { result: 'It does not work.', takes: 0.5 } },
      }),
      leave: answer('Run for it', 'It leaves a scar. Costs 2 years.', { success: { result: 'You get away.', ends: 'leave', years: 2 } }),
    },
    tells: [newTell('tell1'), { ...newTell('tell2'), text: 'It circles around you.' }],
    staggered: {
      text: 'It has lost its balance.',
      answers: {
        avoid: answer('Put everything into it', '', {
          success: { result: 'A heavy blow.', deals: 9 },
          roll: { needs: 8, failure: { result: 'You miss.' } },
        }),
        strike: answer('Take the easy hit', '', { success: { result: 'A clean hit.', deals: 5 } }),
        trick: answer('Talk to it', '', {
          success: { result: 'It listens, and leaves.', ends: 'win' },
          roll: { needs: 15, failure: { result: 'It does not listen.' } },
        }),
        leave: answer('Slip away', '', { success: { result: 'You are gone before it looks up.', ends: 'leave' } }),
      },
    },
    win: { result: `The ${name} is beaten.`, set: { [newId(story, `${id} beaten`)]: 1 } },
    death: { result: `The ${name} wins.` },
  };
  story.enemies[id] = enemy;
  return id;
};

export const emptyStory = (icon: string, titlePicture: string) => {
  const story: StoryData = {
    titlePicture,
    starts: always({ places: [] }),
    scenes: {},
    items: {},
    enemies: {},
    heirlooms: [],
    layout: {},
  };
  const scene = addScene(story, 'The first scene', icon);
  story.starts.otherwise.places.push({ scene, upbringing: 'grew up nearby' });
  return story;
};
