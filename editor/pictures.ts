import { ROWS } from '../server/rows.ts';
import { freeName, ICON_SIZE, NAME_BASE_LETTERS, sliceName, type Images } from '../server/story.ts';

const ROW_STEP = 72;
export const TALL_HEIGHT = ROW_STEP * (ROWS.length - 1) + ICON_SIZE;
const FIRST_SLICE = sliceName('', 0);

export const tallPictures = (images: Images) => {
  const names = Object.keys(images)
    .filter((name) => name.endsWith(FIRST_SLICE))
    .map((name) => name.slice(0, -FIRST_SLICE.length));
  return names.filter((name) => ROWS.every((row) => images[sliceName(name, row)]));
};

const pictureName = (images: Images, file: string) => {
  const name =
    file
      .replace(/\.[^.]*$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'picture';
  return freeName(name.slice(0, NAME_BASE_LETTERS), (free) => !images[free] && !images[sliceName(free, 0)]);
};

export const readPicture = async (file: File, tall: boolean, images: Images): Promise<{ name: string; parts: Images }> => {
  const bitmap = await createImageBitmap(file);
  const height = tall ? TALL_HEIGHT : ICON_SIZE;
  const scale = Math.max(ICON_SIZE / bitmap.width, height / bitmap.height);
  const [width, fullHeight] = [bitmap.width * scale, bitmap.height * scale];

  const cut = (top: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = ICON_SIZE;
    const context = canvas.getContext('2d')!;
    context.imageSmoothingEnabled = scale < 1;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, (ICON_SIZE - width) / 2, (height - fullHeight) / 2 - top, width, fullHeight);
    return canvas.toDataURL('image/png');
  };

  const name = pictureName(images, file.name);
  if (!tall) return { name, parts: { [name]: cut(0) } };
  return { name, parts: Object.fromEntries(ROWS.map((row) => [sliceName(name, row), cut(row * ROW_STEP)])) };
};
