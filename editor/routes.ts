import { allVersions } from '../server/checks.ts';
import type { StoryData } from '../server/story.ts';
import { NODE_WIDTH } from './new.ts';

const HEADER = 32;
const CHOICE = 22;
const MARGIN = 16;
const LANE = 8;
const ARROW = 6;
const ARROW_LENGTH = 8;
const ENTRY_STEP = 8;
const ENTRIES = 3;

export type Point = { x: number; y: number };
export type Route = { from: string; choice?: number; to: string; points: Point[] };

type Link = { from: string; choice?: number; to: string };

const links = (story: StoryData): Link[] => {
  const fromScenes = Object.entries(story.scenes).flatMap(([from, { choices }]) =>
    choices.flatMap((choice, index) => {
      const targets = allVersions(choice).flatMap(({ goTo, fight }) => [goTo, fight]);
      return [...new Set(targets)].filter((to) => to !== undefined && to !== from).map((to) => ({ from, choice: index, to: to! }));
    }),
  );
  const fromEnemies = Object.entries(story.enemies).flatMap(([from, { win }]) => (win.goTo ? [{ from, to: win.goTo }] : []));
  return [...fromScenes, ...fromEnemies];
};

export const positions = (story: StoryData): Record<string, Point> => {
  const ids = [...Object.keys(story.scenes), ...Object.keys(story.enemies)];
  return Object.fromEntries(ids.map((id) => [id, story.layout[id] ?? { x: 0, y: 0 }]));
};

export const routes = (story: StoryData): Route[] => {
  const nodes = positions(story);
  const lanes = new Map<string, string[]>();
  const entries = new Map<string, string[]>();
  const indexIn = (map: Map<string, string[]>, key: string, value: string) => {
    const list = map.get(key) ?? [];
    map.set(key, list);
    if (!list.includes(value)) list.push(value);
    return list.indexOf(value);
  };

  return links(story).flatMap((link) => {
    const from = nodes[link.from]!;
    const to = nodes[link.to];
    if (!to) return [];
    const startY = from.y + (link.choice === undefined ? HEADER / 2 : HEADER + (link.choice + 0.5) * CHOICE);
    const endY = to.y + ENTRY_STEP * (1 + (indexIn(entries, link.to, link.from) % ENTRIES));

    const isRight = to.x >= from.x + NODE_WIDTH + 2 * MARGIN;
    const isLeft = to.x + NODE_WIDTH + 2 * MARGIN <= from.x;
    const leavesRight = isRight || (!isLeft && to.y > from.y);
    const entersLeft = isRight || (!isLeft && !leavesRight);
    const edge = isRight ? to.x : isLeft ? to.x + NODE_WIDTH : leavesRight ? Math.max(from.x, to.x) + NODE_WIDTH : Math.min(from.x, to.x);
    const outward = entersLeft ? -1 : 1;
    const lane = indexIn(lanes, `${edge} ${outward}`, link.to);
    const middle = edge + outward * (MARGIN + lane * LANE);
    const startX = leavesRight ? from.x + NODE_WIDTH : from.x;
    const endX = entersLeft ? to.x : to.x + NODE_WIDTH;
    const points = [
      { x: startX, y: startY },
      { x: middle, y: startY },
      { x: middle, y: endY },
      { x: endX + outward * ARROW, y: endY },
    ];
    return [{ ...link, points }];
  });
};

export const arrow = ({ points }: Route) => {
  const end = points.at(-1)!;
  const direction = Math.sign(end.x - points.at(-2)!.x) || 1;
  return `M${end.x + direction * ARROW} ${end.y}l${-direction * ARROW_LENGTH} ${-ARROW_LENGTH / 2}v${ARROW_LENGTH}z`;
};
