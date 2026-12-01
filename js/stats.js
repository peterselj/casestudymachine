/* Case Study Machine: tested statistics helpers and the data description.
 *
 * The model's analysis code receives these as `stats`, so it does not have to
 * rewrite a sample-size formula from memory on every run. playbook.md states the
 * same formulas in words; tests/check.test.mjs checks them against known values.
 *
 * Works in the browser (window.CSMStats), in a Web Worker (self.CSMStats) and in
 * Node (module.exports).
 */
(function (root) {
  'use strict';

  /* Normal distribution: cdf(z) is the share below z; inv(p) is the reverse. */
  function cdf(z) {
    var t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2), x = Math.abs(z) / Math.SQRT2;
    var erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return z >= 0 ? 0.5 * (1 + erf) : 0.5 * (1 - erf);
  }
  function inv(p) {
    if (!(p > 0 && p < 1)) return NaN;
    var a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    var b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    var c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    var d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    var q, r;
    if (p < 0.02425) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - 0.02425) return -inv(1 - p);
    q = p - 0.5; r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }

  /* People needed in EACH group to tell rate p1 from rate p2.
     Two-sided, 95% confidence and 80% power unless told otherwise.
     Check: sampleSize(0.10, 0.12) is 3,841. */
  function sampleSize(p1, p2, o) {
    o = o || {};
    var za = inv(1 - (o.alpha == null ? 0.05 : o.alpha) / 2), zb = inv(o.power == null ? 0.8 : o.power), pb = (p1 + p2) / 2;
    var n = Math.pow(za * Math.sqrt(2 * pb * (1 - pb)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)), 2) / Math.pow(p2 - p1, 2);
    return Math.ceil(n);
  }
  /* Weeks a test takes: everyone needed, divided by how many arrive each week. */
  function weeksToRun(perGroup, weeklyVolume, groups) { return perGroup * (groups || 2) / weeklyVolume; }

  /* The range a rate plausibly sits in, given x successes out of n (Wilson interval). */
  function interval(x, n, conf) {
    if (!(n > 0)) return { rate: null, low: null, high: null, n: n };
    var z = inv(1 - (1 - (conf || 0.95)) / 2), p = x / n, den = 1 + z * z / n;
    var mid = (p + z * z / (2 * n)) / den, half = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / den;
    return { rate: p, low: Math.max(0, mid - half), high: Math.min(1, mid + half), n: n };
  }

  /* Is the gap between two rates more than noise? `real` is true when the 95%
     range for the difference does not include zero. */
  function compare(x1, n1, x2, n2, conf) {
    var p1 = x1 / n1, p2 = x2 / n2, z = inv(1 - (1 - (conf || 0.95)) / 2);
    var se = Math.sqrt(p1 * (1 - p1) / n1 + p2 * (1 - p2) / n2), pool = (x1 + x2) / (n1 + n2);
    var sp = Math.sqrt(pool * (1 - pool) * (1 / n1 + 1 / n2)), zs = sp ? (p2 - p1) / sp : 0;
    var out = { rate1: p1, rate2: p2, diff: p2 - p1, low: p2 - p1 - z * se, high: p2 - p1 + z * se, pValue: 2 * (1 - cdf(Math.abs(zs))) };
    out.real = out.low > 0 || out.high < 0;
    out.smallCell = Math.min(x1, n1 - x1, x2, n2 - x2) < 10;   // too few rows to lean on
    return out;
  }

  /* Why did an overall rate change between two periods: because rates changed
     inside the segments, or because the mix of segments changed?
     before / after: arrays of { key, n, x } (n = how many started, x = how many succeeded).
     fromRates + fromMix always equals change. */
  function mixRate(before, after) {
    function index(a) { var m = {}, t = 0; a.forEach(function (s) { m[s.key] = s; t += s.n; }); return { m: m, t: t }; }
    var B = index(before), A = index(after), keys = Object.keys(B.m);
    Object.keys(A.m).forEach(function (k) { if (keys.indexOf(k) < 0) keys.push(k); });
    var r0 = 0, r1 = 0, rates = 0, mix = 0;
    var segments = keys.map(function (k) {
      var b = B.m[k] || { n: 0, x: 0 }, a = A.m[k] || { n: 0, x: 0 };
      var w0 = B.t ? b.n / B.t : 0, w1 = A.t ? a.n / A.t : 0;
      var p0 = b.n ? b.x / b.n : (a.n ? a.x / a.n : 0), p1 = a.n ? a.x / a.n : p0;
      var re = (w0 + w1) / 2 * (p1 - p0), me = (w1 - w0) * (p0 + p1) / 2;
      r0 += w0 * p0; r1 += w1 * p1; rates += re; mix += me;
      return { key: k, shareBefore: w0, shareAfter: w1, rateBefore: p0, rateAfter: p1, fromRate: re, fromMix: me };
    });
    return { before: r0, after: r1, change: r1 - r0, fromRates: rates, fromMix: mix, segments: segments };
  }

  /* ---------- describing the data before any analysis ---------- */

  function n0(v) { return typeof v === 'number' ? (Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : String(Math.round(v * 10000) / 10000)) : String(v); }
  var DATE = /^\d{4}-\d{2}-\d{2}/;

  /* One table -> facts about each column and a list of likely problems. */
  function describe(rows) {
    var cols = [], seen = {};
    rows.forEach(function (r) { Object.keys(r).forEach(function (k) { if (!seen[k]) { seen[k] = 1; cols.push(k); } }); });
    var problems = [];
    var columns = cols.map(function (c) {
      var nums = [], texts = {}, blank = 0, textCount = 0, dates = 0;
      rows.forEach(function (r) {
        var v = r[c];
        if (v == null || v === '') blank++;
        else if (typeof v === 'number') nums.push(v);
        else { textCount++; texts[v] = (texts[v] || 0) + 1; if (DATE.test(v)) dates++; }
      });
      var o = { name: c, blank: blank }, distinct = Object.keys(texts);
      if (nums.length && nums.length >= textCount) {
        o.kind = 'number';
        o.min = Math.min.apply(null, nums); o.max = Math.max.apply(null, nums);
        o.sum = nums.reduce(function (a, b) { return a + b; }, 0); o.mean = o.sum / nums.length;
        if (textCount) problems.push('Column "' + c + '" is numeric but has ' + textCount + ' text value(s): ' + distinct.slice(0, 4).map(function (t) { return '"' + t + '"'; }).join(', ') + '. Adding these up without handling them gives a wrong total.');
        if (o.min < 0) problems.push('Column "' + c + '" has negative values (lowest ' + n0(o.min) + ').');
      } else if (textCount && dates === textCount) {
        o.kind = 'date'; distinct.sort();
        o.min = distinct[0]; o.max = distinct[distinct.length - 1]; o.distinct = distinct.length;
      } else {
        o.kind = 'text'; o.distinct = distinct.length;
        o.top = distinct.sort(function (a, b) { return texts[b] - texts[a]; }).slice(0, 8).map(function (t) { return { value: t, rows: texts[t] }; });
        var lower = {};
        distinct.forEach(function (t) { var k = t.toLowerCase().replace(/\s+/g, ' ').trim(); (lower[k] = lower[k] || []).push(t); });
        Object.keys(lower).forEach(function (k) { if (lower[k].length > 1 && problems.length < 12) problems.push('Column "' + c + '" spells one value several ways: ' + lower[k].map(function (t) { return '"' + t + '"'; }).join(', ') + '.'); });
      }
      if (blank) problems.push('Column "' + c + '" is blank in ' + blank + ' of ' + rows.length + ' rows.');
      return o;
    });
    var dup = 0, keys = {};
    rows.forEach(function (r) { var k = JSON.stringify(r); if (keys[k]) dup++; keys[k] = 1; });
    if (dup) problems.push(dup + ' row(s) are exact copies of another row. Decide whether they are real before counting.');
    return { rows: rows.length, columns: columns, problems: problems };
  }

  /* All tables -> the text the model is shown before it starts. */
  function profile(tables) {
    var names = Object.keys(tables || {});
    if (!names.length) return 'No data files were supplied.';
    return names.map(function (name) {
      var rows = tables[name], d = describe(rows), all = rows.length <= 40;
      var lines = ['Table "' + name + '": ' + n0(d.rows) + ' rows, ' + d.columns.length + ' columns.', 'Columns:'];
      d.columns.forEach(function (c) {
        var s = '- ' + c.name + ' (' + c.kind + '): ';
        if (c.kind === 'number') s += 'min ' + n0(c.min) + ', max ' + n0(c.max) + ', sum ' + n0(c.sum) + ', mean ' + n0(c.mean);
        else if (c.kind === 'date') s += c.min + ' to ' + c.max + ', ' + c.distinct + ' distinct';
        else s += c.distinct + ' distinct' + (c.distinct <= 60 ? ': ' + c.top.map(function (t) { return t.value + ' (' + t.rows + ')'; }).join(', ') + (c.distinct > 8 ? ', ...' : '') : '');
        lines.push(s + (c.blank ? ', ' + c.blank + ' blank' : ''));
      });
      lines.push(d.problems.length ? 'Possible problems, found automatically (check each one):\n' + d.problems.map(function (p) { return '- ' + p; }).join('\n') : 'No blanks, duplicates or mixed columns were found automatically. Still check the data yourself.');
      var cols = d.columns.map(function (c) { return c.name; });
      lines.push(all ? 'All rows:' : 'First 8 rows:', cols.join(' | '));
      rows.slice(0, all ? rows.length : 8).forEach(function (r) { lines.push(cols.map(function (c) { return r[c] == null ? '' : r[c]; }).join(' | ')); });
      return lines.join('\n');
    }).join('\n\n');
  }

  var api = { sampleSize: sampleSize, weeksToRun: weeksToRun, interval: interval, compare: compare, mixRate: mixRate, describe: describe, profile: profile, normalCdf: cdf, normalInv: inv };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.CSMStats = api;
})(typeof self !== 'undefined' ? self : this);
