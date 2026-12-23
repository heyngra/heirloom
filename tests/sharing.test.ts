import { expect, test } from 'bun:test';
import { demoStory } from './demo.ts';
import { packStory } from '../server/sharing.ts';
import { createStories } from '../server/stories.ts';
import { sliceName } from '../server/story.ts';

const { images, ...story } = demoStory;
const recolored = (url: string) => {
  const bytes = Buffer.from(url.split(',')[1]!, 'base64');
  return `data:image/png;base64,${Buffer.concat([bytes, Buffer.from('other')]).toString('base64')}`;
};
const otherImages = Object.fromEntries(Object.entries(images).map(([name, url]) => [name, recolored(url)]));

const open = () => createStories(':memory:', 'The Old Mill demo', demoStory);

test('an exported story comes back the same and adds no pictures twice', () => {
  const stories = open();
  const file = stories.exportFile(1)!;
  const id = stories.importFile(JSON.stringify(file))!;
  expect(stories.get(id)).toMatchObject({ name: file.name, live: false, story });
  expect(stories.images()).toEqual(images);
});

test('an export holds only the pictures the story uses', () => {
  const [unused] = Object.values(images);
  expect(packStory('Test', story, { ...images, unused: unused! }).images).not.toHaveProperty('unused');
});

test('pictures of another person never replace yours', () => {
  const stories = open();
  const items = { ...story.items, icon: 'scene' };
  const text = JSON.stringify(packStory('Theirs', { ...story, items }, otherImages));
  const imported = stories.get(stories.importFile(text)!)!.story;
  const after = stories.images();

  expect(after).toMatchObject(images);
  expect(stories.get(1)!.story).toEqual(story);
  expect(imported.items).toEqual(items);
  expect(imported.titlePicture).toBe('picture-v2');
  expect(after[sliceName(imported.titlePicture, 3)]).toBe(otherImages[sliceName(story.titlePicture, 3)]!);
  for (const [id, { icon }] of Object.entries(imported.scenes)) expect(after[icon]).toBe(otherImages[story.scenes[id]!.icon]!);
  expect(stories.errors(imported)).toEqual([]);

  stories.importFile(text);
  expect(stories.images()).toEqual(after);
});

test('broken files add nothing', () => {
  const stories = open();
  const file = stories.exportFile(1)!;
  const [name] = Object.keys(file.images);
  const broken = [
    'not json',
    '{}',
    JSON.stringify({ ...file, heirloom: 2 }),
    JSON.stringify({ ...file, story: { ...story, scenes: { a: {} } } }),
    JSON.stringify({ ...file, images: { ...file.images, [name!]: 'https://example.com/a.png' } }),
    JSON.stringify({ ...file, images: { ...file.images, [name!]: `${file.images[name!]}!` } }),
  ];
  for (const text of broken) expect(stories.importFile(text)).toBeUndefined();
  expect(stories.list()).toHaveLength(1);
  expect(stories.images()).toEqual(images);
});
