const LETTERS = { 2: "!',.:;i|", 3: '`l', 4: ' "I[]t', 5: '()*<>fk{}', 7: '@~' };
const USUAL_WIDTH = 6;
const WIDTHS = new Map(
  Object.entries(LETTERS).flatMap(([width, letters]) => [...letters].map((letter) => [letter, Number(width)] as const)),
);

export const ROW_WIDTH = 271;

export const textWidth = (text: string) => [...text].reduce((width, letter) => width + (WIDTHS.get(letter) ?? USUAL_WIDTH), 0);
