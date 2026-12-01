// Keeps the benchmark itself honest: the made-up case must not drift, and the
// scorer must be able to fail. Run with: node --test tests/benchmark.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { build } = require('./benchmark/make-case.cjs');
const { score } = require('./benchmark/score.cjs');

const found = list => list.filter(x => x[1]).length;
const deckSaying = text => ({ deck: { meta: { title: 'Made-up' }, slides: [
  { type: 'title', title: 'Made-up' }, { type: 'bullets', title: 'A finding', bullets: [text] }, { type: 'bullets', title: 'Next steps', bullets: ['Run a test'] }] }, prep_markdown: '' });

test('the made-up case is the same every time, with the answers planted', () => {
  const a = build(), b = build();
  assert.deepEqual(a.rows, b.rows);
  assert.equal(a.rows.length, 327);
  const t = a.truth;
  assert.equal(t.androidBreakWeek, '2026-08-03');
  assert.equal(t.partialWeek, '2026-11-02');
  assert.ok(Math.abs(t.android.before - 0.297) < 0.001 && Math.abs(t.android.after - 0.160) < 0.001);
  assert.ok(Math.abs(t.first4Weeks - 0.321) < 0.001 && Math.abs(t.last4Weeks - 0.245) < 0.001);
  assert.ok(t.channelMix.fromMix < t.channelMix.fromRates && t.channelMix.fromRates < 0, 'mix is the larger part, and both pull down');
  assert.ok(t.partner.shareOfTrials < 0.01 && t.partner.rate > 0.45, 'Partner referral is the tempting small cell');
  assert.equal(a.rows.filter(r => r.paid === 'n/a').length, 2);
  assert.equal(a.rows.filter(r => r.channel === 'paid social').length, 6);
});

test('the scorer fails a deck that misses the planted answers', () => {
  const r = score(deckSaying('Trial-to-paid is declining across the board, so I would redesign onboarding'));
  assert.equal(found(r.core), 0);
});

test('the scorer fails a deck that names Android but gets the numbers wrong', () => {
  const r = score(deckSaying('The channel mix moved toward paid social, and Android fell from 35% to 25% in the week of August 3'));
  assert.equal(r.core[3][1], null, 'wrong Android rates are not accepted');
  assert.ok(found(r.core) < r.core.length);
});

test('the scorer passes a deck that states them', () => {
  const r = score(deckSaying('Trial-to-paid fell from 32% to 24.5%. Part is mix: paid social went from 18% to 42% of trials. Part is Android, which fell from 29.7% to 16% in the week of August 3'));
  assert.equal(found(r.core), r.core.length);
});
