// What a Korean keyboard puts in a field on its way to a word still finds the word: typing 회의 shows ㅎ, 호, 회, 횡,
// 회으 before 회의, and the list emptied at each of them.
import assert from 'node:assert/strict';
import { eitherLayout, hangulKeys, latinKeys, otherLayout, typedIn } from './hangul.ts';

// every step of typing 회의록 finds it
for (const q of ['ㅎ', '호', '회', '횡', '회ㅇ', '회으', '회의', '회읠', '회의ㄹ', '회의로', '회의록']) assert.ok(typedIn('회의록', q), `"${q}" finds 회의록`);
// …and of typing 안건 (a final consonant that moves on to the next syllable)
for (const q of ['아', '안', '안ㄱ', '안거', '안건']) assert.ok(typedIn('주간 안건 정리', q), `"${q}" finds 안건`);
// in the middle of a title too, after other words
assert.ok(typedIn('2주차 회의록', '회으'));
// a compound vowel or final half typed
assert.ok(typedIn('과제', '고'), 'ㅘ starts with ㅗ');
assert.ok(typedIn('값', '갑'), 'ㅄ starts with ㅂ');
// what does not lead to the word does not find it
for (const q of ['회외', '회의록x', '해', 'ㄴ', '회의롟']) assert.equal(typedIn('회의록', q), false, `"${q}" does not find 회의록`);
// the syllables before the one being typed must be there as they are
assert.equal(typedIn('호의', '회ㅇ'), false);
// anything else: as plain text
assert.ok(typedIn('meeting notes', 'notes'));
assert.equal(typedIn('meeting notes', 'notez'), false);
assert.ok(typedIn('anything', ''));
// the first consonants alone find a word, as Korean is often searched
for (const q of ['ㅌㅇㅂ', 'ㅇㅂ', 'ㅎㅇㄹ']) assert.ok(typedIn('테이블 회의록', q), `"${q}" finds by first consonants`);
assert.equal(typedIn('테이블', 'ㅌㅂ'), false, 'the consonants in a row, as the word has them');
// from the start only
for (const q of ['테', '테ㅇ', 'ㅌㅇ', '테이블']) assert.ok(typedIn('테이블', q, true), `"${q}" starts 테이블`);
for (const q of ['테이', 'ㅌㅇ', '이']) assert.equal(typedIn('스테이트', q, true), false, `"${q}" is not where 스테이트 starts`);
// the keyboard left in the other language: the same keys, read as the one that was meant
for (const [keys, word] of [['xpdlqmf', '테이블'], ['ghldmlfhr', '회의록'], ['rkqt', '값'], ['dhk', '와'], ['rhkwp', '과제'], ['dkswdk', '앉아'], ['ekfr', '닭'], ['ekfrdl', '닭이'], ['Eoqur', '때벽'], ['dnpqtkdlxm', '웹사이트'], ['r', 'ㄱ'], ['k', 'ㅏ'], ['2wnck ghldml', '2주차 회의']]) {
  assert.equal(hangulKeys(keys), word, keys);
  assert.equal(latinKeys(word), keys.toLowerCase(), word);
}
assert.equal(latinKeys('ㅅㅁ'), 'ta');
assert.equal(latinKeys('ㅆㅖ'), 'tp', 'with ⇧ or without');
assert.equal(otherLayout('12 -'), null);
for (const q of ['z', 'or', 'ok']) assert.equal(otherLayout(q), null, `"${q}" makes no syllable`);
const among = (all, least) => (q) => eitherLayout(q, (w) => all.filter((t) => typedIn(t, w)), least);
assert.deepEqual(among(['table', '테이블'])('xpdlqmf'), ['테이블']);
assert.deepEqual(among(['table', '테이블'])('ㅅ뮤ㅣㄷ'), ['table']);
assert.deepEqual(among(['tab', '사과'])('ㅅ'), ['사과'], 'the words as typed go before the other language');
assert.deepEqual(among(['goodhart'], 3)('오'), [], 'too few keys to look through notes by');
assert.deepEqual(among(['meeting'], 3)('ㅡㄷㄷ'), ['meeting']);
console.log('ok   hangul: half-typed syllables find their word');
