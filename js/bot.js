/*
 * Монгол хөзөр — бот. Зөвхөн тоглогчийн харагдацыг (өөрийн мод, бусдын тоо)
 * ашиглаж шийдвэр гаргана, тиймээс шударга.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./rules.js'));
  else root.HuzurBot = factory(root.HuzurRules);
})(typeof self !== 'undefined' ? self : this, function (R) {
  'use strict';

  function beatCost(trump) {
    return c => R.power(c, trump) + (R.isTrump(c, trump) ? 15 : 0) + (R.isJoker(c) ? 40 : 0);
  }

  function chooseLead(v) {
    const trump = v.trump;
    const val = c => R.power(c, trump);
    const sorted = v.hand.slice().sort((a, b) => val(a) - val(b));
    const endgame = v.deckCount === 0;
    const byRank = {};
    for (const c of sorted) if (!R.isJoker(c)) (byRank[R.rankOf(c)] = byRank[R.rankOf(c)] || []).push(c);
    const pairs = [];
    for (const r in byRank) {
      const cs = byRank[r];
      for (let i = 0; i + 1 < cs.length; i += 2) pairs.push([cs[i], cs[i + 1]]);
    }
    // Сул (K хүртэлх), гол биш хосыг л эрт гаргана; багц дууссан бол бүгдийг
    const cheap = pr => endgame || (!R.isTrump(pr[0], trump) && !R.isTrump(pr[1], trump) && R.rankIndex(pr[0]) <= 6);
    const usable = pairs.filter(cheap).sort((a, b) => (val(a[0]) + val(a[1])) - (val(b[0]) + val(b[1])));
    if (v.maxLead >= 5 && usable.length >= 2) {
      const used = new Set(usable[0].concat(usable[1]));
      const extra = sorted.find(c => !used.has(c));
      if (extra && (endgame || val(extra) < 50)) return usable[0].concat(usable[1], [extra]);
    }
    if (v.maxLead >= 3 && usable.length >= 1) {
      const used = new Set(usable[0]);
      const extra = sorted.find(c => !used.has(c));
      if (extra && (endgame || val(extra) < 50)) return usable[0].concat([extra]);
    }
    return [sorted[0]];
  }

  /** Харагдац (viewFor)-аас үйлдэл сонгоно. Ээлж биш бол null. */
  function chooseAction(v) {
    if (!v || v.phase !== 'playing' || v.turn !== v.you) return null;
    if (v.canSwap7) return { type: 'swap7' };
    if (v.mode === 'lead') return { type: 'lead', cards: chooseLead(v) };
    const targets = v.table.cols.map(c => c[c.length - 1]);
    const beat = R.findBeat(targets, v.hand, v.trump, beatCost(v.trump));
    if (!beat) return { type: 'pickup' };
    const onTable = v.table.cols.reduce((a, c) => a + c.length, 0);
    // Багц их байхад жижиг газрын төлөө жокер үрэхгүй
    if (v.deckCount > 8 && onTable <= 2 && beat.some(R.isJoker)) return { type: 'pickup' };
    return { type: 'beat', cards: beat };
  }

  return { chooseAction, chooseLead };
});
