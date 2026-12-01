#!/usr/bin/env node
/* Benchmark, step 1: write a made-up case study with answers planted in the data.
 *
 *   node tests/benchmark/make-case.cjs <folder outside the repository>
 *
 * Writes <folder>/case/prompt.txt and <folder>/case/funnel.csv (what the machine is
 * given) and <folder>/truth.json (the answer key; never show it to the machine).
 * The company and every number are fictional, and the output is the same every time.
 *
 * What is planted:
 *   - Trial-to-paid falls for two reasons at once: Paid social grows from about 18%
 *     to 42% of trials and converts poorly (a change in mix), and Android breaks in
 *     week 14 and loses 40% of its rate in every channel (a change in rate).
 *   - Partner referral has the best rate but under 1% of trials: a tempting small cell.
 *   - Four data traps: duplicate rows, a two-day final week, "n/a" in a number column,
 *     and one channel spelled two ways.
 */
const fs = require('fs'), path = require('path');
const stats = require('../../js/stats.js');

const channels = ['Organic search', 'Paid social', 'Email', 'Partner referral'];
const platforms = ['Web', 'iOS', 'Android'];
const ANDROID_BREAK = 14;                                    // week number, counting from 1

function build() {
  let seed = 20261201;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noisy = (n, p) => { const sd = Math.sqrt(n * p * (1 - p)), z = (rnd() + rnd() + rnd() + rnd() - 2) * Math.sqrt(3); return Math.max(0, Math.round(n * p + z * sd)); };
  const platShare = { Web: 0.45, iOS: 0.30, Android: 0.25 };
  const signupRate = { 'Organic search': 0.085, 'Paid social': 0.060, 'Email': 0.110, 'Partner referral': 0.120 };
  const paidRate = { 'Organic search': 0.34, 'Paid social': 0.14, 'Email': 0.38, 'Partner referral': 0.52 };   // trial -> paid
  const clean = [];
  for (let w = 0; w < 27; w++) {
    const week = new Date(Date.UTC(2026, 4, 4 + 7 * w)).toISOString().slice(0, 10);
    for (const c of channels) {
      let visits = { 'Organic search': 52000, 'Paid social': 18000 + 2300 * w, 'Email': 14000, 'Partner referral': 450 }[c];
      if (w === 26) visits = visits * 2 / 7;                 // the last week holds two days only
      for (const p of platforms) {
        const v = Math.round(visits * platShare[p] * (0.95 + 0.1 * rnd()));
        const s = noisy(v, signupRate[c]), t = noisy(s, 0.62);
        let pr = paidRate[c] * (p === 'Web' ? 1.05 : 1);
        if (p === 'Android' && w + 1 >= ANDROID_BREAK) pr *= 0.60;
        clean.push({ week_start: week, channel: c, platform: p, visits: v, signups: s, trials: t, paid: Math.min(t, noisy(t, pr)), w: w + 1 });
      }
    }
  }
  // The traps.
  const rows = clean.map(r => ({ week_start: r.week_start, channel: r.channel, platform: r.platform, visits: r.visits, signups: r.signups, trials: r.trials, paid: r.paid }));
  const dups = rows.filter(r => r.week_start === clean[8 * 12].week_start && r.channel === 'Organic search').map(r => ({ ...r }));
  rows.splice(9 * 12, 0, ...dups);
  rows.filter(r => r.channel === 'Partner referral' && r.platform === 'iOS').slice(3, 5).forEach(r => { r.paid = 'n/a'; });
  rows.filter(r => r.channel === 'Paid social').slice(40, 46).forEach(r => { r.channel = 'paid social'; });

  // The answer key, from the clean rows with the partial week left out.
  const full = clean.filter(r => r.w <= 26);
  const sum = (a, k) => a.reduce((s, r) => s + r[k], 0), rate = a => sum(a, 'paid') / sum(a, 'trials');
  const first = full.filter(r => r.w <= 4), last = full.filter(r => r.w >= 23);
  const seg = a => channels.map(c => ({ key: c, n: sum(a.filter(r => r.channel === c), 'trials'), x: sum(a.filter(r => r.channel === c), 'paid') }));
  const m = stats.mixRate(seg(first), seg(last));
  const andB = full.filter(r => r.platform === 'Android' && r.w < ANDROID_BREAK), andA = full.filter(r => r.platform === 'Android' && r.w >= ANDROID_BREAK);
  const partner = full.filter(r => r.channel === 'Partner referral');
  const truth = {
    rowsInFile: rows.length, duplicateRowsAdded: dups.length, partialWeek: clean[clean.length - 1].week_start,
    androidBreakWeek: full.find(r => r.w === ANDROID_BREAK).week_start,
    overallTrialToPaid: rate(full), first4Weeks: rate(first), last4Weeks: rate(last),
    first13Weeks: rate(full.filter(r => r.w < ANDROID_BREAK)), last13Weeks: rate(full.filter(r => r.w >= ANDROID_BREAK)),
    channelMix: { change: m.change, fromRates: m.fromRates, fromMix: m.fromMix },
    paidSocialShareOfTrials: { first4: m.segments[1].shareBefore, last4: m.segments[1].shareAfter },
    android: { before: rate(andB), after: rate(andA) },
    partner: { trials: sum(partner, 'trials'), rate: rate(partner), shareOfTrials: sum(partner, 'trials') / sum(full, 'trials') }
  };
  return { rows, truth };
}

const PROMPT = `Take-home case study: Senior Product Manager, Growth at Tandem

Tandem is a subscription language-tutoring app (this company and its data are fictional). New users visit, sign up, start a free 7-day trial, and then either become paying subscribers or leave. A paying subscriber is worth $38 a month on average.

The leadership team believes trial-to-paid conversion has been slipping over the last six months and wants to know what to do about it. The attached file, funnel.csv, has weekly funnel counts by acquisition channel and platform (week_start, channel, platform, visits, signups, trials, paid).

Please prepare a presentation that answers:
1. What is actually happening to trial-to-paid conversion, and why?
2. Where would you focus, and how big is the opportunity?
3. Give three approaches to the area you chose, and go deep on one, with mockups.
4. How would you test it?
5. What is the biggest risk in your recommendation?
6. What else would you want to know?

You will have 30 minutes to present, followed by 30 minutes of discussion. Use any tools you like, including AI.
`;

if (require.main === module) {
  const out = process.argv[2];
  if (!out) { console.error('usage: node tests/benchmark/make-case.cjs <folder outside the repository>'); process.exit(1); }
  const { rows, truth } = build(), dir = path.join(out, 'case'), cols = ['week_start', 'channel', 'platform', 'visits', 'signups', 'trials', 'paid'];
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'funnel.csv'), [cols.join(',')].concat(rows.map(r => cols.map(c => r[c]).join(','))).join('\n') + '\n');
  fs.writeFileSync(path.join(dir, 'prompt.txt'), PROMPT);
  fs.writeFileSync(path.join(out, 'truth.json'), JSON.stringify(truth, null, 1));
  console.log('Wrote ' + rows.length + ' rows to ' + path.join(dir, 'funnel.csv') + ', the prompt beside it, and the answer key to ' + path.join(out, 'truth.json'));
}
module.exports = { build, PROMPT };
