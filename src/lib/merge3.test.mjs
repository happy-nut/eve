// A note changed on two devices since they last agreed: both changes kept when they are to different lines, nothing
// made up when they are to the same one.
import assert from 'node:assert/strict';
import { merge3 } from './merge3.ts';

const base = '# Plan\n\nstep one\n\nstep two';
// only one side changed: that side
assert.equal(merge3(base, base, base + '\n\nstep three'), base + '\n\nstep three');
assert.equal(merge3(base, base.replace('one', '1'), base), base.replace('one', '1'));
// both made the same change: once
assert.equal(merge3(base, base + '\n\nsame', base + '\n\nsame'), base + '\n\nsame');
// different lines changed: both
assert.equal(merge3(base, base.replace('step one', 'step one, done'), base.replace('step two', 'step two, later')), '# Plan\n\nstep one, done\n\nstep two, later');
// a line changed on one, a line added at the end on the other
assert.equal(merge3('# Typing\n\nfirst line', '# Typing\n\nfirst line and B typed this', '# Typing\n\nfirst line\n\nfrom A'), '# Typing\n\nfirst line and B typed this\n\nfrom A');
// both added at the same place (the end, most often): both, ours first
assert.equal(merge3(base, base + '\n\nfrom the Mac', base + '\n\nfrom the phone'), base + '\n\nfrom the Mac\n\nfrom the phone');
// a line deleted on one side, a line further on edited on the other
const longer = '# Plan\n\nstep one\n\nmiddle\n\nstep two';
assert.equal(merge3(longer, '# Plan\n\nmiddle\n\nstep two', longer.replace('step two', 'step 2')), '# Plan\n\nmiddle\n\nstep 2');
// …with nothing but a blank line between the two changes, which line went is a guess: both versions are kept
assert.equal(merge3(base, '# Plan\n\nstep two', base.replace('step two', 'step 2')), null);
// the same line made into two different things: no merge
assert.equal(merge3(base, base.replace('step one', 'step A'), base.replace('step one', 'step B')), null);
// a line edited on one side and deleted on the other: no merge (the edit would be lost)
assert.equal(merge3(base, base.replace('step one', 'step one!'), '# Plan\n\nstep two'), null);
// the same line changed on both sides, in different words: both (a link renamed there while a word was typed here)
assert.equal(merge3('# N\n\nbeta line with [[Target]] in it', '# N\n\nbeta ONE line with [[Target]] in it', '# N\n\nbeta line with [[Renamed]] in it'), '# N\n\nbeta ONE line with [[Renamed]] in it');
// …but the same word changed two ways is still no merge
assert.equal(merge3('# N\n\ntotal 100 today', '# N\n\ntotal 120 today', '# N\n\ntotal 250 today'), null);
// nothing in common to go by (a note both devices started from nothing): no merge
assert.equal(merge3('', 'mine', 'theirs'), null);
assert.equal(merge3('# Trip\n\npack\n\nbook\n', '# Trip\n\npack, here\n\nbook', '# Trip\n\npack\n\nbook, on the phone'), '# Trip\n\npack, here\n\nbook, on the phone',
  'a file that ends in a newline (written on github.com) and the same note as Eve saves it, without one, still merge');
// where a box of a drawing stands is never worth a copy of the note: neighbours moved on two devices, both; the same box
// moved on both, the place here; its words changed there, those too
{
  const drawn = (a, b, words = 'a') => `flowchart LR\n  n1("${words}")\n  %% eve:box n1 c0 ${a} 96,42\n  n2("b")\n  %% eve:box n2 c1 ${b} 96,42`;
  assert.equal(merge3(drawn('0,0', '200,0'), drawn('9,9', '200,0'), drawn('0,0', '300,8')), drawn('9,9', '300,8'));
  assert.equal(merge3(drawn('0,0', '200,0'), drawn('9,9', '200,0'), drawn('5,5', '300,8')), drawn('9,9', '300,8'));
  const pinned = 'flowchart LR\n  n1("a")\n  n2("b")\n  %% eve:at LR free n1=0,20,50 n2=1,20,200', added = pinned.replace('\n  %%', '\n  n3("c")\n  %%').replace('0,20,50', '0,40,50');
  const freed = drawn('0,0', '200,0');
  assert.equal(merge3(drawn('0,0', '200,0'), drawn('9,9', '200,0'), drawn('0,0', '200,0', 'renamed')), drawn('9,9', '200,0', 'renamed'));
  assert.equal(merge3(drawn('0,0', '200,0'), drawn('0,0', '200,0', 'renamed'), drawn('9,9', '200,0')), drawn('9,9', '200,0', 'renamed'));
  assert.equal(merge3(drawn('0,0', '200,0'), drawn('9,9', '200,0', 'here'), drawn('5,5', '200,0', 'there')), null, 'its words made two different things: both versions kept');
  assert.equal(merge3(pinned, freed, added), freed.replace('  %% eve:box n2', '  n3("c")\n$&'), 'put by hand here, a step added in columns there');
}
console.log('ok   merge3: both devices\' changes kept, conflicts not guessed at');
