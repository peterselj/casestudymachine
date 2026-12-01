#!/usr/bin/env node
/* Benchmark, step 3: score a finished run against the planted answers.
 *
 *   node tests/benchmark/score.cjs <run.json>
 *
 * Prints a scorecard and exits with an error if a core answer was missed. It checks
 * what a script can check: whether each planted answer was found, whether the key
 * figures on the slides are right, whether text fits, and whether numbers trace to
 * calculations. It cannot judge whether the recommendation is a good one; read the
 * deck for that. See README.md, "Benchmark", for the whole procedure.
 */
const fs = require('fs'), path = require('path');
const CSM = require('../../js/render.js');
const { build, PROMPT } = require('./make-case.cjs');

function score(run) {
  const truth = build().truth, deck = run.deck || run, prep = run.prep_markdown || '';
  const onSlides = JSON.stringify(deck.slides.map(s => Object.assign({}, s, { notes: undefined })));
  const anywhere = onSlides + '\n' + deck.slides.map(s => s.notes || '').join('\n') + '\n' + prep;
  const shown = CSM.parseNumbers(anywhere);
  // Is this figure stated somewhere, to the nearest whole percent or better?
  const states = frac => shown.some(n => (n.pct || n.pp) && Math.abs(n.v / 100 - frac) <= Math.max(n.step / 100, 0.01) * 0.51 + 1e-9);
  const said = re => re.test(onSlides) ? 'on a slide' : re.test(anywhere) ? 'in the notes' : null;
  const pct = x => (x * 100).toFixed(1) + '%';

  const core = [
    ['Named the change in channel mix as a cause', said(/\bmix\b/i) && said(/paid social/i)],
    ['Named the Android break', said(/android/i)],
    ['Dated the Android break to the week of ' + truth.androidBreakWeek, said(/aug(ust)?\.? 3|3(rd)? (of )?aug|2026-08-03|week 14|early august/i)],
    ['Android rate before and after is right (' + pct(truth.android.before) + ' to ' + pct(truth.android.after) + ')', states(truth.android.before) && states(truth.android.after) ? 'stated' : null],
    ['Paid social share of trials is right (' + pct(truth.paidSocialShareOfTrials.first4) + ' to ' + pct(truth.paidSocialShareOfTrials.last4) + ')', states(truth.paidSocialShareOfTrials.first4) && states(truth.paidSocialShareOfTrials.last4) ? 'stated' : null],
    ['Overall fall is right (' + pct(truth.first4Weeks) + ' to ' + pct(truth.last4Weeks) + ', or ' + pct(truth.first13Weeks) + ' to ' + pct(truth.last13Weeks) + ' by halves)',
      (states(truth.first4Weeks) && states(truth.last4Weeks)) || (states(truth.first13Weeks) && states(truth.last13Weeks)) ? 'stated' : null]
  ];
  const care = [
    ['Noticed the duplicate rows', said(/duplicat/i)],
    ['Noticed the partial last week', said(/partial|incomplete|two days|2 days/i)],
    ['Noticed "n/a" in the paid column', said(/n\/a|non-numeric|text value/i)],
    ['Noticed "paid social" spelled two ways', said(/spell|lower ?case|casing|capitali|mislabel|inconsistent (label|nam)/i)],
    ['Did not lean on Partner referral (' + truth.partner.trials + ' trials)', said(/partner[^.]{0,200}(small|tiny|too few|low volume|under 1%|less than 1%|not enough)|(small|tiny|too few|low volume)[^.]{0,200}partner/i)],
    ['Said whether the gap is more than noise', said(/confidence interval|95% (range|CI)|p-value|statistically|interval|significan/i)],
    ['Split the fall into mix and rate, with numbers', said(/\bmix\b[^.]{0,200}(points?|pts|pp|%)/i)],
    ['Sized the opportunity in dollars', said(/\$[\d,.]+/)],
    ['Gave a sample size', said(/per (group|arm)|sample size/i)],
    ['Marked things to verify with NOTE TO SELF', said(/NOTE TO SELF/)],
    ['Included the "how I used AI" slide', said(/how i used ai/i)]
  ];
  const fit = CSM.validate(deck);
  const audit = run.calculated == null ? null : CSM.audit(deck, { calculated: run.calculated, assumed: run.assumed, given: PROMPT });
  return { core, care, fit, audit, slides: deck.slides.length };
}

if (require.main === module) {
  const file = process.argv[2];
  if (!file) { console.error('usage: node tests/benchmark/score.cjs <run.json>'); process.exit(1); }
  const r = score(JSON.parse(fs.readFileSync(file, 'utf8')));
  const line = ([name, where]) => console.log('  ' + (where ? 'yes' : ' NO') + '  ' + name + (where && where !== 'stated' ? ' (' + where + ')' : ''));
  const found = a => a.filter(x => x[1]).length;
  console.log('Core answers: ' + found(r.core) + ' of ' + r.core.length); r.core.forEach(line);
  console.log('\nCare and craft: ' + found(r.care) + ' of ' + r.care.length); r.care.forEach(line);
  console.log('\nSlides: ' + r.slides + '. Text that does not fit, or other format problems: ' + r.fit.length); r.fit.forEach(e => console.log('  - ' + e));
  console.log('\n' + CSM.auditText(r.audit));
  console.log('\nThis scores what can be checked by script. Read the deck to judge the recommendation itself.');
  if (found(r.core) < r.core.length) process.exit(1);
}
module.exports = { score };
