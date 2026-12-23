import type {
  Choice,
  ChoiceVersion,
  Conditions,
  Effects,
  Enemy,
  Hero,
  StartingPlace,
  StoryData,
  Tell,
  Variables,
  Versions,
} from './schema.ts';

export type * from './schema.ts';

export type Images = Record<string, string>;
export type Story = StoryData & { images: Images };

export const ICON_SIZE = 64;
export const sliceName = (picture: string, row: number) => `${picture}-${row}`;

export const NAME_BASE_LETTERS = 30;

export const freeName = (name: string, isFree: (name: string) => boolean) => {
  if (isFree(name)) return name;
  const base = name.replace(/-v\d+$/, '').slice(0, NAME_BASE_LETTERS);
  let copy = 2;
  while (!isFree(`${base}-v${copy}`)) copy++;
  return `${base}-v${copy}`;
};

export const SLOTS = ['avoid', 'strike', 'trick', 'leave'] as const;
export type Slot = (typeof SLOTS)[number];

export type Outcome = { version: ChoiceVersion; received: string[]; died: boolean };

export const NAME_LETTERS = 60;

export const DICE_SIDES = 20;
export const LOWEST_NEEDED = 2;

export const LIFESPAN = 100;
export const STARTING_AGE = 16;
const MEMORIES_KEPT = 4;

type Family = Pick<Hero, 'generation' | 'variables'>;
export type Random = () => number;

export const pickRandom = <T>(list: T[], random: Random) => list[Math.floor(random() * list.length)]!;

export const newHero = (scene: string, name: string): Hero => ({
  name,
  generation: 1,
  age: STARTING_AGE,
  scene,
  variables: {},
  memories: [],
});

export const matches = (conditions: Conditions, variables: Variables) =>
  Object.entries(conditions).every(([name, { min = -Infinity, max = Infinity }]) => {
    const value = variables[name] ?? 0;
    return value >= min && value <= max;
  });

export const currentVersion = <T>({ variants, otherwise }: Versions<T>, family: Family): T => {
  const variables = { ...family.variables, generation: family.generation };
  return variants.find(({ when }) => matches(when, variables)) ?? otherwise;
};

export const startingPlace = ({ starts }: Story, family: Family, random: Random): StartingPlace =>
  pickRandom(currentVersion(starts, family).places, random);

export const currentScene = (story: Story, hero: Hero) => {
  const scene = story.scenes[hero.scene];
  if (!scene) throw new Error(`Unknown scene: ${hero.scene}`);
  return scene;
};

export const allTells = ({ tells, angry }: Enemy): Tell[] => [...tells, ...(angry?.tells ?? [])];
export const findTell = (enemy: Enemy, id: string) => allTells(enemy).find((tell) => tell.id === id);

export const carriedItems = (story: Story, variables: Variables) =>
  Object.entries(story.items)
    .filter(([id]) => (variables[id] ?? 0) > 0)
    .map(([, name]) => name);

export const applyEffects = (story: Story, hero: Hero, { set, years = 0, goTo, memory }: Effects) => {
  const before = carriedItems(story, hero.variables);
  Object.assign(hero.variables, set);
  hero.age += years;
  if (goTo) hero.scene = goTo;
  if (memory) hero.memories = [...new Set([memory, ...hero.memories])].slice(0, MEMORIES_KEPT);
  return carriedItems(story, hero.variables).filter((item) => !before.includes(item));
};

export const pick = (story: Story, hero: Hero, choice: Choice): Outcome => {
  const version = currentVersion(choice, hero);
  hero.variables[choice.id] = (hero.variables[choice.id] ?? 0) + 1;
  const received = applyEffects(story, hero, version);
  return { version, received, died: hero.age >= LIFESPAN };
};
