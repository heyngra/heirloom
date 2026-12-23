import { Value } from '@sinclair/typebox/value';
import { isIcon } from './png.ts';
import { ROWS } from './rows.ts';
import { StoryFile } from './schema.ts';
import { freeName, sliceName, type Images, type StoryData } from './story.ts';

type PictureUse = (name: string, files: (name: string) => string[]) => string;

const iconFiles = (name: string) => [name];
const tallFiles = (name: string) => ROWS.map((row) => sliceName(name, row));

const mapPictures = (story: StoryData, use: PictureUse): StoryData => {
  const mapped: StoryData = JSON.parse(JSON.stringify(story), (key, value) => {
    if (typeof value !== 'string') return value;
    if (key === 'icon') return use(value, iconFiles);
    return key === 'picture' || key === 'titlePicture' ? use(value, tallFiles) : value;
  });
  return { ...mapped, items: story.items };
};

export const packStory = (name: string, story: StoryData, images: Images): StoryFile => {
  const used = new Set<string>();
  mapPictures(story, (picture, files) => {
    for (const file of files(picture)) used.add(file);
    return picture;
  });
  return { heirloom: 1, name, story, images: Object.fromEntries(Object.entries(images).filter(([file]) => used.has(file))) };
};

export const readStoryFile = (text: string): StoryFile | undefined => {
  try {
    const file = Value.Parse(StoryFile, JSON.parse(text));
    return Object.values(file.images).every(isIcon) ? file : undefined;
  } catch {
    return undefined;
  }
};

export const unpackStory = ({ story, images }: StoryFile, existing: Images) => {
  const packed = new Map(Object.entries(images));
  const taken = new Map(Object.entries(existing));
  const added: Images = {};

  const renamed = mapPictures(story, (picture, files) => {
    const contents = files(picture).map((file) => packed.get(file));
    const fits = (name: string) => files(name).every((file, i) => !taken.has(file) || taken.get(file) === contents[i]);
    const name = freeName(picture, fits);
    files(name).forEach((file, i) => {
      const content = contents[i];
      if (!content || taken.has(file)) return;
      taken.set(file, content);
      added[file] = content;
    });
    return name;
  });
  return { story: renamed, images: added };
};
