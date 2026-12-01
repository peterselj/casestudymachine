// Run with: node --test tests/
// Everything here is made up. No real case study data belongs in this repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const CSM = require('../js/render.js');
const stats = require('../js/stats.js');

/* What the "calculations" produced for a made-up signup funnel. */
const calculated = {
  funnel: { visits: 182431, signups: 24117, paid: 2893, signupRate: 0.13220, paidRate: 0.11996 },
  byChannel: [
    { channel: 'Mobile app', signups: 10415, shareOfSignups: 0.43185, paid: 583, shareOfPaid: 0.20152, paidRate: 0.05598 },
    { channel: 'Web', signups: 13702, shareOfSignups: 0.56815, paid: 2310, shareOfPaid: 0.79848, paidRate: 0.16859 }
  ],
  ratio: 3.0116,
  sizing: { cautious: 412300, optimistic: 1187400, gapClosedCautious: 0.25, gapClosedOptimistic: 0.5 },
  test: { perGroup: 3841, weeks: 3.7, baseline: 0.056, target: 0.07 }
};

function goodDeck() {
  return { meta: { title: 'Fixing paid conversion on mobile', author: 'A. Candidate' }, slides: [
    { type: 'title', title: 'Fixing paid conversion on mobile', subtitle: 'Case study' },
    { type: 'bullets', title: 'Mobile brings 43% of signups but only 20% of paying customers',
      bullets: ['Web signups convert to paid at **16.9%**, mobile at **5.6%**, a 3.0x gap', 'Closing a quarter to a half of the gap is worth $412K to $1.2M a year', 'A test needs 3,841 people per group, about 4 weeks at current volume'],
      notes: 'Open with the 43% and 20%. If asked, the other 57% of signups are web. We use 95% confidence and 80% power. See slide 7 for the test.' },
    { type: 'chart', title: 'Of 182,431 visits, 13.2% sign up and 12% of those pay', source: 'Made-up funnel export, January to June 2025',
      chart: { kind: 'hbar', categories: ['Visits', 'Signups', 'Paid'], series: [{ name: 'Count', values: [182431, 24117, 2893] }], format: 'num', highlight: 2 },
      notes: 'About 24,000 signups in 26 weeks.' },
    { type: 'chart', title: 'Mobile signups pay at a third of the web rate',
      chart: { kind: 'bar', categories: ['Mobile app', 'Web'], series: [{ name: 'Paid rate', values: [0.056, 0.169] }], format: 'pct', highlight: 0 }, notes: 'The gap is 3.0x.' },
    { type: 'table', title: 'Closing a quarter of the gap is worth about $412K a year', columns: ['Scenario', 'Gap closed', 'Value per year'],
      rows: [['Cautious', '25%', '$412,300'], ['Optimistic', '50%', '$1,187,400']], notes: 'Both are assumptions about how much of the gap is fixable.' },
    { type: 'cards', title: 'The test takes about four weeks at current volume', cells: [
      { label: 'Primary metric', text: 'Signup to paid within 14 days, from 5.6% to 7%' },
      { label: 'Size', text: '3,841 per group, 3.7 weeks' }], notes: 'Two-sided, 95% confidence, 80% power.' }
  ] };
}

test('sample size matches the textbook value', () => {
  assert.equal(stats.sampleSize(0.10, 0.12), 3841);     // R: power.prop.test(p1=.10, p2=.12, power=.8) -> 3840.8
  assert.equal(stats.sampleSize(0.50, 0.55), 1565);     // R: 1564.7
  assert.ok(Math.abs(stats.weeksToRun(3841, 2000) - 3.841) < 1e-9);
});

test('normal distribution and Wilson interval match known values', () => {
  assert.ok(Math.abs(stats.normalInv(0.975) - 1.959964) < 1e-5);
  assert.ok(Math.abs(stats.normalCdf(1.959964) - 0.975) < 1e-6);
  const ci = stats.interval(10, 100);                   // published Wilson interval: 0.0552 to 0.1744
  assert.ok(Math.abs(ci.low - 0.0552) < 0.0005 && Math.abs(ci.high - 0.1744) < 0.0005, JSON.stringify(ci));
});

test('compare tells a real gap from noise and warns on small cells', () => {
  assert.equal(stats.compare(583, 10415, 2310, 13702).real, true);
  assert.equal(stats.compare(11, 100, 12, 100).real, false);
  assert.equal(stats.compare(3, 40, 2310, 13702).smallCell, true);
});

test('mixRate separates a mix shift from a change in rates', () => {
  // Planted trap: both segments improve, yet the overall rate falls, because the weaker segment grew.
  const before = [{ key: 'A', n: 8000, x: 1600 }, { key: 'B', n: 2000, x: 100 }];
  const after = [{ key: 'A', n: 4000, x: 880 }, { key: 'B', n: 6000, x: 360 }];
  const r = stats.mixRate(before, after);
  assert.ok(Math.abs(r.before - 0.17) < 1e-12 && Math.abs(r.after - 0.124) < 1e-12);
  assert.ok(r.fromRates > 0 && r.fromMix < 0, 'rates helped, mix hurt');
  assert.ok(Math.abs(r.fromRates + r.fromMix - r.change) < 1e-12, 'the two parts add up to the change');
});

test('data description catches the traps that silently break totals', () => {
  const rows = [
    { week: '2025-01-06', channel: 'Web', signups: 100 }, { week: '2025-01-06', channel: 'web', signups: 'n/a' },
    { week: '2025-01-13', channel: 'Mobile', signups: 80 }, { week: '2025-01-13', channel: 'Mobile', signups: 80 },
    { week: '2025-01-20', channel: 'Mobile', signups: null }
  ];
  const d = stats.describe(rows), text = d.problems.join('\n');
  assert.match(text, /"signups" is numeric but has 1 text value/);
  assert.match(text, /spells one value several ways/);
  assert.match(text, /1 row\(s\) are exact copies/);
  assert.match(text, /"signups" is blank in 1 of 5/);
  assert.equal(d.columns[0].kind, 'date');
  assert.match(stats.profile({ T: rows }), /Possible problems/);
});

test('a correct deck passes: every number traces and every slide fits', () => {
  assert.deepEqual(CSM.validate(goodDeck()), []);
  const a = CSM.audit(goodDeck(), { calculated });
  assert.deepEqual(a.missing, []);
  assert.ok(a.checked >= 20, 'checked ' + a.checked);
});

test('one wrong number on a slide is caught', () => {
  const d = goodDeck();
  d.slides[1].title = d.slides[1].title.replace('43%', '48%');
  const a = CSM.audit(d, { calculated });
  assert.equal(a.missing.length, 1);
  assert.equal(a.missing[0].slide, 2);
  assert.equal(a.missing[0].number, '48%');
});

test('a wrong chart value is caught, and an assumption can be declared', () => {
  const d = goodDeck();
  d.slides[3].chart.series[0].values[1] = 0.19;
  d.slides[5].cells[0].text += ', worth $40 a customer';
  assert.deepEqual(CSM.audit(d, { calculated }).missing.map(m => m.number), ['0.19', '$40']);
  const a = CSM.audit(d, { calculated, assumed: [{ value: '$40', why: 'placeholder price' }] });
  assert.deepEqual(a.missing.map(m => m.number), ['0.19']);
  assert.equal(a.assumed, 1);
});

test('numbers given in the prompt count as traced', () => {
  const d = goodDeck();
  d.slides[1].bullets.push('The prompt says 1.2 million people open the app each month');
  assert.equal(CSM.audit(d, { calculated }).missing.length, 0, '1.2 million happens to match the sizing');
  d.slides[1].bullets.push('and 61% are on Android');
  assert.equal(CSM.audit(d, { calculated }).missing.length, 1);
  assert.equal(CSM.audit(d, { calculated, given: 'Android is 61% of users.' }).missing.length, 0);
});

test('text that will not fit is caught', () => {
  const d = goodDeck();
  const long = 'This bullet keeps going well past the point where anyone would read it on a slide, restating the same finding in several different ways without adding anything new to it at all';
  d.slides[1].bullets = [long, long, long, long, long, long, long];
  const errs = CSM.validate(d);
  assert.equal(errs.length, 1, errs.join('\n'));
  assert.match(errs[0], /^slide 2: text does not fit/);
});

test('a table whose cells wrap off the slide is caught', () => {
  const d = goodDeck(), cell = 'A long explanation that belongs in the speaker notes and not in a table cell on a slide';
  d.slides[4].rows = Array.from({ length: 9 }, (_, i) => ['Row ' + i, cell, cell]);
  assert.match(CSM.validate(d).join('\n'), /slide 5: the table is too tall/);
});

test('the playbook states the same sample size check value the code produces', async () => {
  const fs = await import('node:fs');
  const pb = fs.readFileSync(new URL('../playbook.md', import.meta.url), 'utf8');
  assert.ok(pb.includes(stats.sampleSize(0.10, 0.12).toLocaleString('en-US')), 'playbook.md should quote 3,841 as the check value');
});
