import { produce } from 'immer';
import { useMemo, useSyncExternalStore } from 'react';
import type { Place } from '../server/checks.ts';
import type { StorySummary } from '../server/stories.ts';
import type { Hero, Images, Story, StoryData } from '../server/story.ts';
import { api, errorText, type ApiError } from './api.ts';
import { firstScene } from './preview.ts';

const SAVE_DELAY = 400;
const RETRY_DELAY = 3000;
const TYPING_PAUSE = 1000;
const UNDO_STEPS = 300;
const CONFLICT = 409;
const SERVER_ERROR = 500;

export type SaveStatus = 'saved' | 'saving' | 'offline' | 'stale' | 'rejected';

export type PickOption = { value: string; label: string; name?: string; group: string; from?: string; about?: string; icon?: string };
export type Creatable = { label: string; onCreate: (name: string) => void };

export type Dialog =
  | { kind: 'pick'; title: string; value: string; options: PickOption[]; creatable: Creatable[]; onPick: (value: string) => void }
  | { kind: 'find' | 'problems' | 'stories' | 'live' }
  | { kind: 'picture'; tall: boolean; current: string; onPick: (name: string) => void }
  | { kind: 'ask'; title: string; button: string; value: string; onAnswer: (answer: string) => void };

export type State = {
  id: number;
  name: string;
  revision: number;
  live: boolean;
  changed: boolean;
  story: StoryData;
  stories: StorySummary[];
  images: Images;
  past: StoryData[];
  future: StoryData[];
  status: SaveStatus;
  message?: string;
  place: Place;
  mapPlace: Place;
  comparing: boolean;
  output: 'kick' | 'tooltip';
  settings: boolean;
  failed: boolean;
  playtest?: Hero;
  dialog?: Dialog;
};

type Backup = { revision: number; name: string; story: StoryData };

let state: State;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let saving: Promise<void> | undefined;
let lastEdit = { group: '', time: 0 };

export const getState = () => state;

export const setState = (changes: Partial<State>) => {
  state = { ...state, ...changes };
  for (const listener of listeners) listener();
};

export const openDialog = (dialog: Dialog) => setState({ dialog });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useStore = () => useSyncExternalStore(subscribe, getState);

export const useGameStory = (): Story => {
  const { story, images } = useStore();
  return useMemo(() => ({ ...story, images }), [story, images]);
};

export const firstPlace = (story: StoryData): Place => ({ page: 'scene', scene: firstScene(story), row: 0 });

export const go = (place: Place, changes: Partial<State> = {}) => {
  setState({
    place,
    ...(place.page === 'scene' && { mapPlace: place }),
    failed: false,
    dialog: undefined,
    playtest: undefined,
    ...changes,
  });
};

export const goToMap = () => {
  const { mapPlace, story } = state;
  const exists = mapPlace.page === 'scene' && story.scenes[mapPlace.scene];
  go(exists ? mapPlace : firstPlace(story), { comparing: false });
};

export const edit = (recipe: (story: StoryData) => void, group = '') => {
  const story = produce(state.story, recipe);
  if (story === state.story) return;
  const continues = group !== '' && group === lastEdit.group && Date.now() - lastEdit.time < TYPING_PAUSE;
  lastEdit = { group, time: Date.now() };
  const past = continues ? state.past : [...state.past, state.story].slice(-UNDO_STEPS);
  changeStory({ story, past, future: [] });
};

export const rename = (name: string) => {
  changeStory({ name });
};

export const undo = () => {
  const story = state.past.at(-1);
  if (story) changeStory({ story, past: state.past.slice(0, -1), future: [state.story, ...state.future] });
  lastEdit.group = '';
};

export const redo = () => {
  const [story, ...future] = state.future;
  if (story) changeStory({ story, future, past: [...state.past, state.story] });
  lastEdit.group = '';
};

const changeStory = (changes: Partial<State>) => {
  setState({ ...changes, changed: true, status: state.status === 'stale' ? 'stale' : 'saving' });
  if (state.status !== 'stale') scheduleSave(SAVE_DELAY);
};

const scheduleSave = (delay: number) => {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, delay);
};

export const save = () => {
  clearTimeout(saveTimer);
  saving ??= saveChanges().finally(() => (saving = undefined));
  return saving;
};

const saveChanges = async () => {
  while (state.status !== 'saved' && state.status !== 'stale') {
    const { id, name, revision, story } = state;
    keepBackup();
    try {
      const saved = await api.save(id, revision, name || 'Untitled', story);
      const isLatest = state.story === story && state.name === name;
      setState({ revision: saved.revision, status: isLatest ? 'saved' : 'saving', message: undefined });
      if (isLatest) localStorage.removeItem(backupKey(id));
      else keepBackup();
    } catch (error) {
      const { status, message } = error as ApiError;
      if (status === CONFLICT) return setState({ status: 'stale' });
      if (status !== undefined && status < SERVER_ERROR) return setState({ status: 'rejected', message });
      setState({ status: 'offline' });
      return scheduleSave(RETRY_DELAY);
    }
  }
};

const backupKey = (id: number) => `heirloom-draft-${id}`;

export const keepBackup = () => {
  if (!state || state.status === 'saved') return;
  const { id, revision, name, story } = state;
  localStorage.setItem(backupKey(id), JSON.stringify({ revision, name, story } satisfies Backup));
};

export const openStory = async (id: number) => {
  const [draft, stories, images] = await Promise.all([api.story(id), api.stories(), api.images()]);
  lastEdit.group = '';
  setState({
    ...draft,
    stories,
    images,
    past: [],
    future: [],
    status: 'saved',
    message: undefined,
    place: firstPlace(draft.story),
    mapPlace: firstPlace(draft.story),
    comparing: false,
    output: 'kick',
    settings: false,
    failed: false,
    playtest: undefined,
    dialog: undefined,
  });

  const stored = localStorage.getItem(backupKey(id));
  if (!stored) return;
  const backup: Backup = JSON.parse(stored);
  if (backup.name === draft.name && JSON.stringify(backup.story) === JSON.stringify(draft.story)) {
    localStorage.removeItem(backupKey(id));
    return;
  }
  const isStale = backup.revision !== draft.revision;
  setState({ name: backup.name, story: backup.story, past: [draft.story], changed: true, status: isStale ? 'stale' : 'saving' });
  go(firstPlace(backup.story));
  if (!isStale) void save();
};

export const resolveStale = async (keepMine: boolean) => {
  const { id } = state;
  if (!keepMine) {
    localStorage.removeItem(backupKey(id));
    return openStory(id);
  }
  const { revision } = await api.story(id);
  setState({ revision, status: 'saving' });
  await save();
};

export const goLive = async () => {
  await save();
  if (state.status !== 'saved') return;
  try {
    await api.goLive(state.id, state.revision);
    setState({ live: true, changed: state.status !== 'saved', stories: await api.stories(), dialog: undefined });
  } catch (error) {
    setState({ message: errorText(error) });
  }
};

export const ask = (title: string, button: string, value = ''): Promise<string> =>
  new Promise((onAnswer) => openDialog({ kind: 'ask', title, button, value, onAnswer }));

export type Part<T> = { value: T; edit: (recipe: (draft: T) => void, group?: string) => void };

export const part = <T>(story: StoryData, find: (story: StoryData) => T): Part<T> => ({
  value: find(story),
  edit: (recipe, group) => edit((draft) => recipe(find(draft)), group),
});

export const inside = <T, U>(outer: Part<T>, find: (value: T) => U): Part<U> => ({
  value: find(outer.value),
  edit: (recipe, group) => outer.edit((draft) => recipe(find(draft)), group),
});

export const setter =
  <T, K extends keyof T & string>(target: Part<T>, key: K, group: string = key) =>
  (value: T[K]) =>
    target.edit((draft) => void (draft[key] = value), group);

export const unsetter =
  <T>(target: Part<T>, key: keyof T) =>
  () =>
    target.edit((draft) => void delete draft[key]);

export const amountSetter =
  <K extends string>(target: Part<{ [key in K]?: number }>, key: K, group: string = key) =>
  (value: number) =>
    target.edit((draft) => {
      if (value > 0) draft[key] = value;
      else delete draft[key];
    }, group);

export const moveUp = <T>(list: T[], index: number) => void list.splice(index - 1, 2, list[index]!, list[index - 1]!);
