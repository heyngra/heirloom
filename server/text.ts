export type Text = { text: string; color?: string; extra?: Text[] };
type Part = string | Text;

export const text = (...parts: Part[]): Text => ({
  text: '',
  extra: parts.map((part) => (typeof part === 'string' ? { text: part } : part)),
});

export const colored = (color: string, content: string): Text => ({ text: content, color });

const markUp = (content: string, pattern: RegExp, onMatch: (match: string) => Part[], onRest: (rest: string) => Part[]) =>
  content.split(pattern).flatMap((part, i) => (part === '' ? [] : i % 2 === 1 ? onMatch(part) : onRest(part)));

const importantWords = (content: string) =>
  markUp(
    content,
    /(\*[^*]+\*)/,
    (match) => [colored('gold', match.slice(1, -1))],
    (rest) => [rest],
  );

const speech = (content: string) => importantWords(content).map((part) => (typeof part === 'string' ? colored('aqua', part) : part));

export const prose = (content: string) => text(...markUp(content, /("[^"]*")/, speech, importantWords));

export const plural = (amount: number, noun: string) => (amount === 1 ? noun : `${noun}s`);
export const countOf = (amount: number, noun: string) => `${amount} ${plural(amount, noun)}`;

const HOVER_WIDTH = 40;

export const code = { gold: '§6', gray: '§7', dark: '§8', red: '§c', green: '§a', yellow: '§e', white: '§f' } as const;

export const hoverLines = (color: keyof typeof code, content: string) => {
  const [first = '', ...words] = content.split(' ');
  const lines = [first];
  for (const word of words) {
    const longer = `${lines.at(-1)} ${word}`;
    if (lines.at(-1) && longer.length > HOVER_WIDTH) lines.push(word);
    else lines[lines.length - 1] = lines.at(-1) ? longer : word;
  }
  return lines.map((line) => code[color] + line);
};
