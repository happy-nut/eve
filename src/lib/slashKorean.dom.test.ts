// A Korean keyboard's / menu: every item has a Korean name, and is found by it as it is typed, jamo by jamo
import { expect, test } from 'vitest';
import { koreanOf, pageItems, slashItems, type SuggestItem } from './slash';
import { dayChoices } from './date';
import { matchLanguage } from './code';
import { findCells } from './iconPicker';
import { searchEmoji, type EmojiEntry } from './emoji';

const every = (items: SuggestItem[]): SuggestItem[] => items.flatMap((i) => (i.sections ? [i, ...every(i.sections)] : [i]));
// the bare menu, and the colours, which are only found typed for
const ALL = [...slashItems(''), ...slashItems('color')];
const labels = (q: string) => slashItems(q).map((i) => i.label);

test('every / item, the kinds inside Heading, Diagram and Color too, has a Korean name', () => {
  expect(every(ALL).filter((i) => !koreanOf(i)).map((i) => i.label)).toEqual([]);
});

// (a group, Heading or Diagram, is found as its kinds, each a row of its own, as "/heading" lists them)
test.each(every(ALL).filter((i) => !i.folder).map((i) => [i.label, koreanOf(i).split(' ')[0]]))('%s is found by "%s" as it is typed', (label, word) => {
  const lead = String.fromCharCode('ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'.charCodeAt(Math.floor((word.charCodeAt(0) - 0xac00) / 588)));
  for (const q of [lead, word[0], word.replace(/\s+/g, '')]) expect(labels(q), q).toContain(label);
});

test('"/ㅌ" lists Table, "/테이" and "/ㅌㅇㅂ" put it first; "/다이어" lists the diagrams', () => {
  expect(labels('ㅌ')).toContain('Table');
  expect(labels('테이')[0]).toBe('Table');
  expect(labels('다이어')).toEqual(expect.arrayContaining(['Flowchart', 'Pie chart', 'Swimlanes']));
  expect(labels('ㅌㅇㅂ')[0]).toBe('Table');
  expect(labels('플로')[0]).toBe('Flowchart');
});

// the keyboard left in Korean while an English name is typed, or in English while a Korean one is
test('"/ㅅ" is the T key: Table is among the first, and each letter of it typed on narrows to it', () => {
  expect(labels('ㅅ').slice(0, 4)).toEqual(['Text', 'To-do list', 'Toggle', 'Table']);
  for (const q of ['ㅅㅁ', 'ㅅ뮤', 'ㅅ뮤ㅣ', 'ㅅ뮤ㅣㄷ']) expect(labels(q)[0], q).toBe('Table');
});
test.each([['ㅗㄷㅁ야ㅜㅎ', 'Heading 1'], ['ㅣㅑㄴㅅ', 'Bulleted list'], ['채ㅇㄷ', 'Code block'], ['랴ㅜㅁㅣ', undefined], ['ㅅㅐㅇㅐ', 'To-do list'], ['xpdl', 'Table'], ['zhem', 'Code block']])('"/%s" is %s', (q, first) => {
  expect(labels(q)[0]).toBe(first);
});
test('a Korean word is still that word: what other keys would find comes after it', () => {
  expect(labels('새')[0]).toBe('New note');
  expect(labels('표')[0]).toBe('Table');
  expect(labels('수식')[0]).toBe('Equation');
});
test('days, emoji, icons, code languages and notes are found either way', () => {
  const now = new Date(2026, 5, 10);
  const day = (q: string) => slashDay(q, now);
  expect(day('오늘')).toEqual(['2026-06-10', true]);
  expect(day('내')).toEqual(['2026-06-11', false]);
  const heart = [{ emoji: '❤️', annotation: 'red heart', shortcodes: ['heart'], tags: [], group: 1 }] as EmojiEntry[];
  expect(searchEmoji(heart, 'ㅗㄷㅁㄱㅅ')).toHaveLength(1);
  expect(findCells(heart, 'ㅗㄷㅁㄱㅅ', 0, 99).some((c) => c.name === 'red heart')).toBe(true);
  expect(matchLanguage('ㅔㅛ')?.[0]).toBe('python');
  const pages = [{ body: '# 회의록' }, { body: '# Meeting' }];
  expect(pageItems('ghldml', pages, '').map((i) => i.label)).toEqual(['New note', '회의록']);
  expect(pageItems('ㅡㄷㄷㅅ', pages, '').map((i) => i.label)).toEqual(['New note', 'Meeting']);
});
const slashDay = (q: string, now: Date) => { const d = dayChoices(q, now, 'en')[0]; return [d?.iso, d?.exact]; };
