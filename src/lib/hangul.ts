
const LEAD = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const VOWEL = 'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ';
const TAIL = ' ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';
const SPLIT: Record<string, string> = {
  ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ',
  ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ',
};
const split = (j: string) => SPLIT[j] ?? j;

function keys(ch: string): string {
  const i = ch.charCodeAt(0) - 0xac00;
  if (i < 0 || i > 11171) return split(ch);
  return LEAD[Math.floor(i / 588)] + split(VOWEL[Math.floor((i % 588) / 28)]) + split(TAIL[i % 28].trim());
}
const isHangul = (ch: string) => /[가-힣ㄱ-ㆎ]/.test(ch);

export function typedIn(text: string, q: string, start = false): boolean {
  const at0 = (t: string) => (start ? t.startsWith(q) : t.includes(q));
  if (at0(text)) return true;
  if (q.length > 1 && [...q].every((c) => LEAD.includes(c)) && at0([...text].map((c) => keys(c)[0]).join(''))) return true;
  const last = q.at(-1);
  if (!last || !isHangul(last)) return false;
  const head = q.slice(0, -1), tail = keys(last);
  for (let at = text.indexOf(head); at >= 0 && at < text.length && !(start && at > 0); at = text.indexOf(head, at + 1)) {
    const next = text.slice(at + head.length, at + head.length + 2);
    if ([...next].map(keys).join('').startsWith(tail)) return true;
  }
  return false;
}

const ON_KEYS: Record<string, string> = Object.fromEntries([...'ㅂqㅈwㄷeㄱrㅅtㅛyㅕuㅑiㅐoㅔpㅁaㄴsㅇdㄹfㅎgㅗhㅓjㅏkㅣlㅋzㅌxㅊcㅍvㅠbㅜnㅡmㅃQㅉWㄸEㄲRㅆTㅒOㅖP'.matchAll(/(.)(.)/gu)].map(([, jamo, key]) => [jamo, key]));
const ON_JAMO = Object.fromEntries(Object.entries(ON_KEYS).map(([jamo, key]) => [key, jamo]));
const JOINED = Object.fromEntries(Object.entries(SPLIT).map(([one, two]) => [two, one]));

/** the letters on the keys `text` was typed with: ㅅㅁ is "ta", 테 is "xp" */
export const latinKeys = (text: string) => [...text].map((ch) => (isHangul(ch) ? [...keys(ch)].map((j) => ON_KEYS[j] ?? j).join('') : ch)).join('').toLowerCase();

/** what the keys of `text` type on a Korean keyboard: "xpdlqmf" is 테이블 */
export function hangulKeys(text: string): string {
  const j = [...text].map((ch) => ON_JAMO[ch] ?? ON_JAMO[ch.toLowerCase()] ?? ch), vowel = (at: number) => !!j[at] && VOWEL.includes(j[at]);
  let out = '';
  for (let i = 0; i < j.length;) {
    if (!LEAD.includes(j[i]) || !vowel(i + 1)) { out += j[i++]; continue; }
    const lead = LEAD.indexOf(j[i]);
    let mid = j[i + 1], tail = '';
    i += 2;
    if (vowel(i) && JOINED[mid + j[i]]) mid = JOINED[mid + j[i++]];
    const closes = (c: string | undefined) => !!c && c !== ' ' && TAIL.includes(c) && !vowel(i + 1);
    if (closes(j[i])) tail = j[i++];
    if (tail && closes(JOINED[tail + j[i]])) tail = JOINED[tail + j[i++]];
    out += String.fromCharCode(0xac00 + lead * 588 + VOWEL.indexOf(mid) * 28 + (tail ? TAIL.indexOf(tail) : 0));
  }
  return out;
}

/** `q` as the same keys type it with the keyboard's other language on; null where there is no other, or
 *  where Latin letters make no whole syllable ("and /z" is no ㅋ) */
export function otherLayout(q: string): string | null {
  if ([...q].some(isHangul)) return latinKeys(q);
  const other = hangulKeys(q);
  return /[가-힣]/.test(other) ? other : null;
}

/** what `find` finds for `q`, or, where that is nothing, for the same keys in the keyboard's other language. `least`:
 *  the keys it takes, where a letter or two would find almost anything */
export function eitherLayout<T>(q: string, find: (q: string) => T[], least = 1): T[] {
  const found = find(q), other = found.length ? null : otherLayout(q);
  return other && latinKeys(q).length >= least ? find(other) : found;
}
/** the keys it takes to look through people's own notes */
export const NOTE_KEYS = 3;
