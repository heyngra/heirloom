import { allTells, SLOTS, sliceName, type Answers, type Effects, type Slot, type StoryData, type Versions } from './story.ts';
import { healthBarsText } from './views.ts';
import { ROW_WIDTH, textWidth } from './width.ts';

export type Place =
  | { page: 'scene'; scene: string; row: number; version?: number }
  | { page: 'enemy'; enemy: string; tell: string; slot?: Slot; version?: number }
  | { page: 'items' }
  | { page: 'heirlooms'; heirloom?: string }
  | { page: 'starts'; rule?: number | 'title' };
export type ScenePlace = Extract<Place, { page: 'scene' }>;
export type EnemyPlace = Extract<Place, { page: 'enemy' }>;

export type Problem = { error: boolean; text: string; place: Place };

export const DEFAULTS = '*defaults';
export const STAGGERED = '*staggered';
export const WIN = '*win';
export const DEATH = '*death';

const LONGEST_ODDS = '100% ';

export const allVersions = <T>({ variants, otherwise }: Versions<T>): T[] => [...variants, otherwise];

export const startingPlaces = ({ starts }: StoryData) =>
  allVersions<StoryData['starts']['otherwise']>(starts).flatMap(({ places }) => places);

const linksFrom = (story: StoryData, id: string) => {
  const choices = (story.scenes[id]?.choices ?? []).flatMap((choice) => allVersions(choice));
  const enemy = story.enemies[id];
  const answers: Partial<Answers>[] = enemy
    ? [enemy.answers, enemy.staggered.answers, ...allTells(enemy).map((tell) => tell.answers ?? {})]
    : [];
  const strikes = answers
    .flatMap((group) => Object.values(group))
    .flatMap((versions) => allVersions(versions))
    .flatMap(({ success, roll }) => (roll ? [success, roll.failure] : [success]));
  const links = [...choices.flatMap(({ goTo, fight }) => [goTo, fight]), enemy?.win.goTo, ...strikes.map(({ goTo }) => goTo)];
  return links.filter((link) => link !== undefined);
};

const reachable = (story: StoryData) => {
  const reached = new Set(startingPlaces(story).map(({ scene }) => scene));
  for (const id of reached) for (const link of linksFrom(story, id)) reached.add(link);
  return reached;
};

export const findProblems = (story: StoryData, images: ReadonlySet<string>) => {
  const problems: Problem[] = [];
  const reached = reachable(story);
  const error = (place: Place, text: string) => problems.push({ error: true, text, place });
  const warning = (place: Place, text: string) => problems.push({ error: false, text, place });

  const checkWidth = (place: Place, text: string, prefix = '') =>
    textWidth(prefix + text) > ROW_WIDTH && error(place, `Too long for a row: ${text}`);
  const checkTitle = (place: Place, title: string) => (title.trim() ? checkWidth(place, title) : error(place, 'The title is empty'));
  const checkIcon = (place: Place, icon: string) => images.has(icon) || error(place, `The picture "${icon}" is missing`);
  const checkPicture = (place: Place, picture?: string) => picture !== undefined && checkIcon(place, sliceName(picture, 0));
  const checkEffects = (place: Place, { goTo }: Effects) =>
    goTo !== undefined && !story.scenes[goTo] && error(place, 'Leads to a scene that does not exist');
  const checkRow = (place: Place, { title, detail, icon }: { title: string; detail: string; icon: string }, prefix?: string) => {
    checkTitle(place, title);
    checkWidth(place, detail, prefix);
    checkIcon(place, icon);
  };

  checkPicture({ page: 'starts', rule: 'title' }, story.titlePicture);
  allVersions<StoryData['starts']['otherwise']>(story.starts).forEach(({ places }, rule) => {
    if (places.some(({ scene }) => !story.scenes[scene])) error({ page: 'starts', rule }, 'Starts in a scene that does not exist');
  });

  for (const [id, { name, summary, icon, picture, choices }] of Object.entries(story.scenes)) {
    const place: Place = { page: 'scene', scene: id, row: 0 };
    checkRow(place, { title: name, detail: summary, icon });
    checkPicture(place, picture);
    if (!reached.has(id)) warning(place, `Nothing leads to ${name}`);

    choices.forEach((choice, index) =>
      allVersions(choice).forEach((option, version) => {
        const where: Place = { ...place, row: index + 1, version };
        checkRow(where, option);
        checkEffects(where, option);
        if (!option.result.trim()) warning(where, `"${option.title}" has no kick screen text`);
        if (option.fight !== undefined && !story.enemies[option.fight]) error(where, 'Starts a fight with an enemy that does not exist');
      }),
    );
  }

  for (const [id, enemy] of Object.entries(story.enemies)) {
    const { name, icon, picture, answers, staggered, angry, tells, win } = enemy;
    const place: Place = { page: 'enemy', enemy: id, tell: DEFAULTS };
    checkIcon(place, icon);
    checkPicture(place, picture);
    checkEffects({ ...place, tell: WIN }, win);
    if (textWidth(healthBarsText(name)) > ROW_WIDTH) error(place, `The name is too long next to the health bars: ${name}`);
    if (tells.length === 0) error(place, `${name} has no moves`);
    if (angry?.tells.length === 0) error(place, `${name} has no moves when angry`);
    if (!reached.has(id)) warning(place, `Nothing starts a fight with ${name}`);

    const checkAnswers = (tell: string, group: Partial<Answers> = {}) => {
      for (const slot of SLOTS) {
        const versions = group[slot];
        if (!versions) continue;
        allVersions(versions).forEach((answer, version) => {
          const where: Place = { ...place, tell, slot, version };
          checkRow(where, answer, LONGEST_ODDS);
          checkEffects(where, answer.success);
          if (answer.roll) checkEffects(where, answer.roll.failure);
        });
      }
    };
    checkAnswers(DEFAULTS, answers);
    checkWidth({ ...place, tell: STAGGERED }, staggered.text);
    checkAnswers(STAGGERED, staggered.answers);
    for (const tell of allTells(enemy)) {
      checkTitle({ ...place, tell: tell.id }, tell.text);
      checkAnswers(tell.id, tell.answers);
    }
  }

  return problems.sort((a, b) => Number(b.error) - Number(a.error));
};

export const variablesIn = (part: unknown, kind: 'set' | 'when') => {
  const names = new Set<string>();
  const walk = (value: unknown) => {
    if (typeof value !== 'object' || value === null) return;
    for (const [key, child] of Object.entries(value)) {
      if (key !== 'set' && key !== 'when') walk(child);
      else if (key === kind) for (const name of Object.keys(child ?? {})) names.add(name);
    }
  };
  walk(part);
  return names;
};

export const namedVariables = ({ starts, scenes, enemies, heirlooms, items }: StoryData) => {
  const parts = [starts, scenes, enemies, heirlooms];
  const choices = Object.values(scenes).flatMap((scene) => scene.choices.map(({ id }) => id));
  const others = new Set(['generation', ...choices, ...Object.keys(items)]);
  return [...variablesIn(parts, 'set').union(variablesIn(parts, 'when')).difference(others)].sort();
};
