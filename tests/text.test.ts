import { expect, test } from 'bun:test';
import { prose } from '../server/text.ts';

test('prose colors speech and important words, and keeps the rest', () => {
  expect(prose('She nods. "Come in." The key is *very small*.').extra).toEqual([
    { text: 'She nods. ' },
    { text: '"Come in."', color: 'aqua' },
    { text: ' The key is ' },
    { text: 'very small', color: 'gold' },
    { text: '.' },
  ]);
  expect(prose('5 * 3 and a lone " stay as they are').extra).toEqual([{ text: '5 * 3 and a lone " stay as they are' }]);
});

test('gold words inside speech keep the speech around them aqua', () => {
  expect(prose('"Bring the *key*," she says.').extra).toEqual([
    { text: '"Bring the ', color: 'aqua' },
    { text: 'key', color: 'gold' },
    { text: ',"', color: 'aqua' },
    { text: ' she says.' },
  ]);
});
