/*
 * Монгол хөзөр — дүрмийн логик.
 * UI болон сүлжээнээс тусдаа, цэвэр функцууд. Browser дээр window.HuzurRules,
 * Node дээр require('./rules.js') хэлбэрээр ажиллана.
 *
 * Мод (карт)-ыг тэмдэгт мөрөөр илэрхийлнэ: "7S", "10H", "QD", "AC",
 * улаан жокер "XR", хар жокер "XB". Өнгө: S ♠, H ♥, D ♦, C ♣.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.HuzurRules = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SUITS = ['S', 'H', 'D', 'C'];
  // Сул → хүчтэй: 7<8<9<10<J<Q<K<3<2<A
  const RANKS = ['7', '8', '9', '10', 'J', 'Q', 'K', '3', '2', 'A'];
  const RED_JOKER = 'XR';
  const BLACK_JOKER = 'XB';
  const SUIT_SYMBOL = { S: '♠', H: '♥', D: '♦', C: '♣' };
  const LEAD_SIZES = [1, 3, 5];
  const HAND_SIZES = [5, 7];
  const MIN_PLAYERS = 2;
  const MAX_PLAYERS = 8;
  const LOG_KEEP = 60;

  // ---------- Мод ----------

  function createDeck() {
    const deck = [];
    for (const s of SUITS) for (const r of RANKS) deck.push(r + s);
    deck.push(RED_JOKER, BLACK_JOKER);
    return deck; // 4 * 10 + 2 = 42
  }

  /** n тоглогчид тараах боломжтой хамгийн их модны тоо (42 модноос + 1 хөзөр). 6-8 хүнтэй бол 5. */
  function maxHandSize(n) {
    const fit = HAND_SIZES.filter(h => h * n + 1 <= 42);
    return fit.length ? fit[fit.length - 1] : HAND_SIZES[0];
  }

  function isJoker(c) { return c === RED_JOKER || c === BLACK_JOKER; }
  function suitOf(c) { return isJoker(c) ? null : c.slice(-1); }
  function rankOf(c) { return isJoker(c) ? null : c.slice(0, -1); }
  function rankIndex(c) { return RANKS.indexOf(rankOf(c)); }
  function isRed(c) { return c === RED_JOKER || suitOf(c) === 'H' || suitOf(c) === 'D'; }
  function isValidCard(c) {
    if (typeof c !== 'string') return false;
    if (isJoker(c)) return true;
    return SUITS.includes(c.slice(-1)) && RANKS.includes(c.slice(0, -1));
  }

  /** Сөхсөн модноос гол (trump) өнгийг тодорхойлно. */
  function trumpFromCard(c) {
    if (c === RED_JOKER) return 'H';
    if (c === BLACK_JOKER) return 'S';
    return suitOf(c);
  }

  function isTrump(c, trump) { return !isJoker(c) && suitOf(c) === trump; }

  /** defend мод attack модыг дарж чадах эсэх. */
  function canBeat(attack, defend, trump) {
    if (attack === defend) return false;
    if (attack === RED_JOKER) return false;       // улаан жокерыг юу ч дарахгүй
    if (defend === RED_JOKER) return true;        // улаан жокер бүгдийг дарна
    if (attack === BLACK_JOKER) return false;     // хар жокерыг зөвхөн улаан жокер дарна
    if (defend === BLACK_JOKER) return true;      // хар жокер бүх гол болон энгийн модыг дарна
    const as = suitOf(attack), ds = suitOf(defend);
    if (as === ds) return rankIndex(defend) > rankIndex(attack);
    return ds === trump; // өөр өнгө бол зөвхөн гол дарна (attack нь гол биш үед)
  }

  /** Модны ерөнхий хүч (эрэмбэлэх, бот-д). */
  function power(c, trump) {
    if (c === RED_JOKER) return 100;
    if (c === BLACK_JOKER) return 90;
    return (isTrump(c, trump) ? 50 : 0) + rankIndex(c);
  }

  function cardLabel(c) {
    if (c === RED_JOKER) return 'Улаан хүн';
    if (c === BLACK_JOKER) return 'Хар хүн';
    return rankOf(c) + SUIT_SYMBOL[suitOf(c)];
  }

  /**
   * Гарт байгаа модыг хүчээр нь эрэмбэлнэ: хамгийн сул нь эхэнд (зүүн, доор),
   * хамгийн хүчтэй нь сүүлд (баруун, дээр). Энгийн мод 7→A, дараа нь хөзөр 7→A,
   * хар хүн, улаан хүн. Ижил үнэтэй мод хамт (хос харагдана).
   */
  function sortHand(hand, trump) {
    const suitIdx = c => ['S', 'H', 'C', 'D'].indexOf(suitOf(c));
    return hand.slice().sort((a, b) => power(a, trump) - power(b, trump) || suitIdx(a) - suitIdx(b));
  }

  // ---------- Эхлэх (гаргах) дүрэм ----------

  function rankCounts(cards) {
    const m = {};
    for (const c of cards) if (!isJoker(c)) m[rankOf(c)] = (m[rankOf(c)] || 0) + 1;
    return m;
  }

  function pairCount(cards) {
    let n = 0;
    const m = rankCounts(cards);
    for (const r in m) n += Math.floor(m[r] / 2);
    return n;
  }

  /** limit-ээс хэтрэхгүй хамгийн том зөвшөөрөгдөх тоо (1, 3, 5). */
  function maxLeadSize(limit) {
    let best = 0;
    for (const s of LEAD_SIZES) if (s <= limit) best = s;
    return best;
  }

  /** Эхлэх модны алдааг буцаана (зөв бол null). */
  function leadError(cards, limit) {
    if (!Array.isArray(cards) || cards.length === 0) return 'Мод сонгоно уу';
    const n = cards.length;
    if (new Set(cards).size !== n) return 'Ижил мод давхардсан байна';
    if (!LEAD_SIZES.includes(n)) return '1 мод, хос + 1, эсвэл 2 хос + 1 модоор гарна';
    if (n > limit) return 'Хамгийн цөөн модтой тоглогчоос олон модоор гарч болохгүй (дээд тал нь ' + maxLeadSize(limit) + ')';
    if (n === 1) return null;
    const need = (n - 1) / 2;
    if (pairCount(cards) < need) return n === 3 ? 'Хос + 1 мод байх ёстой' : '2 хос + 1 мод байх ёстой';
    return null;
  }

  /**
   * Сонгосон модыг гарт байгаа модоор нэмж хүчинтэй эхлэл болгож болох эсэх.
   * UI дээр "гаргаж болох" модыг тодруулахад хэрэглэнэ.
   */
  function canExtendLead(selected, hand, limit) {
    const s = selected.length;
    if (s === 0) return hand.length > 0 && limit >= 1;
    if (selected.some(c => !hand.includes(c))) return false;
    const rest = hand.filter(c => !selected.includes(c));
    for (const t of LEAD_SIZES) {
      if (t < s || t > limit || t > hand.length) continue;
      if (maxPairs(selected, rest, t - s) >= (t - 1) / 2) return true;
    }
    return false;
  }

  function maxPairs(sel, rest, budget) {
    const sc = rankCounts(sel), rc = rankCounts(rest);
    let pairs = 0, completable = 0, restPairs = 0;
    for (const r in sc) {
      pairs += Math.floor(sc[r] / 2);
      if (sc[r] % 2 === 1 && rc[r] >= 1) completable++;
    }
    for (const r in rc) {
      const used = (sc[r] || 0) % 2 === 1 ? 1 : 0;
      restPairs += Math.floor((rc[r] - used) / 2);
    }
    const a = Math.min(completable, budget);
    pairs += a;
    pairs += Math.min(restPairs, Math.floor((budget - a) / 2));
    return pairs;
  }

  // ---------- Дарах ----------

  /** Бүх targets-ийг дарж чадах хуваарилалт олох (Kuhn matching). Үгүй бол null. */
  function matchBeat(targets, hand, trump) {
    const k = targets.length;
    const owner = new Map(); // мод -> target index
    const assign = new Array(k);
    function tryTarget(i, seen) {
      for (const c of hand) {
        if (seen.has(c) || !canBeat(targets[i], c, trump)) continue;
        seen.add(c);
        if (!owner.has(c) || tryTarget(owner.get(c), seen)) {
          owner.set(c, i);
          assign[i] = c;
          return true;
        }
      }
      return false;
    }
    for (let i = 0; i < k; i++) if (!tryTarget(i, new Set())) return null;
    return assign;
  }

  /**
   * targets[i]-г дарах мод бүрийг олно. costFn өгвөл хамгийн бага өртөгтэйг хайна.
   * Буцаах утга: targets-тэй ижил дараалалтай модны массив, эсвэл null.
   */
  function findBeat(targets, hand, trump, costFn) {
    const feasible = matchBeat(targets, hand, trump);
    if (!feasible || !costFn) return feasible;
    const k = targets.length;
    const cands = targets.map(t => hand.filter(c => canBeat(t, c, trump)).sort((a, b) => costFn(a) - costFn(b)));
    const order = targets.map((_, i) => i).sort((a, b) => cands[a].length - cands[b].length);
    let best = null, bestCost = Infinity, nodes = 0;
    const used = new Set(), pick = new Array(k);
    (function dfs(j, acc) {
      if (++nodes > 40000 || acc >= bestCost) return;
      if (j === k) { bestCost = acc; best = pick.slice(); return; }
      const i = order[j];
      for (const c of cands[i]) {
        if (used.has(c)) continue;
        used.add(c); pick[i] = c;
        dfs(j + 1, acc + costFn(c));
        used.delete(c);
      }
    })(0, 0);
    return best || feasible;
  }

  // ---------- Санамсаргүй ----------

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffle(arr, rnd) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // ---------- Тоглолтын төлөв ----------

  /**
   * Шинэ тоглолт.
   * opts: { players: [{id, name}], handSize: 5|7, swap7: bool, seed?: number, first?: id }
   * Багц (deck)-ын төгсгөл нь дээд мод (pop), deck[0] нь хамгийн доод буюу сөхсөн мод.
   */
  function newGame(opts) {
    const players = opts.players || [];
    if (players.length < MIN_PLAYERS || players.length > MAX_PLAYERS) throw new Error('2-8 тоглогч хэрэгтэй');
    const want = opts.handSize == null ? 7 : opts.handSize;
    if (!HAND_SIZES.includes(want)) throw new Error('Модны тоо 5 эсвэл 7 байна');
    const handSize = Math.min(want, maxHandSize(players.length)); // 6-8 хүнтэй бол 5 мод
    const rnd = opts.seed == null ? Math.random : mulberry32(opts.seed);
    const deck = shuffle(createDeck(), rnd);
    const ps = players.map(p => ({ id: String(p.id), name: String(p.name), hand: [], out: false }));
    for (let i = 0; i < handSize; i++) for (const p of ps) p.hand.push(deck.pop());
    // Дээд модыг сөхөж, хамгийн доор (сүүлд сугалагдах) байрлуулна
    const trumpCard = deck.pop();
    deck.unshift(trumpCard);
    const trump = trumpFromCard(trumpCard);
    let first = opts.first != null ? String(opts.first) : ps[Math.floor(rnd() * ps.length)].id;
    if (!ps.some(p => p.id === first)) first = ps[0].id;
    const state = {
      phase: 'playing',
      handSize,
      options: { swap7: !!opts.swap7 },
      players: ps,
      deck,
      trumpCard,
      trump,
      table: null,
      turn: first,
      discard: 0,
      finished: [],
      winner: null,
      loser: null,
      log: [],
      seq: 0,
      events: [{ type: 'deal' }],
    };
    addLog(state, 'Мод тарааллаа. Сөхсөн мод: ' + cardLabel(trumpCard) + ', хөзөр: ' + SUIT_SYMBOL[trump]);
    addLog(state, nameOf(state, first) + ' эхэлнэ');
    return state;
  }

  function addLog(state, msg) {
    state.log.push(msg);
    if (state.log.length > LOG_KEEP) state.log.splice(0, state.log.length - LOG_KEEP);
  }

  function getPlayer(state, id) { return state.players.find(p => p.id === id) || null; }
  function nameOf(state, id) { const p = getPlayer(state, id); return p ? p.name : '?'; }
  function activePlayers(state) { return state.players.filter(p => !p.out); }

  /** id-ийн дараах (суудлын дарааллаар) гараагүй тоглогч. */
  function nextActive(state, id) {
    const n = state.players.length;
    const i = state.players.findIndex(p => p.id === id);
    for (let k = 1; k <= n; k++) {
      const p = state.players[(i + k) % n];
      if (!p.out) return p.id;
    }
    return null;
  }

  /** Эхлэх модны дээд хязгаар: идэвхтэй тоглогчдын хамгийн цөөн модны тоо. */
  function leadLimit(state) {
    const act = activePlayers(state);
    if (!act.length) return 0;
    return Math.min.apply(null, act.map(p => p.hand.length));
  }

  function totalCards(state) {
    let n = state.deck.length + state.discard;
    for (const p of state.players) n += p.hand.length;
    if (state.table) for (const col of state.table.cols) n += col.length;
    return n;
  }

  function checkOwn(p, cards) {
    if (!Array.isArray(cards) || !cards.length) return 'Мод сонгоно уу';
    if (new Set(cards).size !== cards.length) return 'Ижил мод давхардсан байна';
    for (const c of cards) {
      if (!isValidCard(c)) return 'Буруу мод';
      if (!p.hand.includes(c)) return 'Таны гарт ' + cardLabel(c) + ' алга';
    }
    return null;
  }

  function removeCards(p, cards) {
    p.hand = p.hand.filter(c => !cards.includes(c));
  }

  /**
   * Нүүдлийн дараах: нөхөх, хожсон эсэхийг шалгах.
   * Газарт мод дууссаны дараа модоо түрүүлж дуусгасан хүн хожиж, тоглолт тэр даруй дуусна.
   */
  function afterMove(state, p, ev) {
    let drawn = 0;
    while (p.hand.length < state.handSize && state.deck.length) {
      p.hand.push(state.deck.pop());
      drawn++;
    }
    if (drawn) ev.push({ type: 'draw', pid: p.id, count: drawn });
    if (state.deck.length) return;
    const w = !p.out && p.hand.length === 0 ? p : state.players.find(q => !q.out && q.hand.length === 0);
    if (!w) return;
    w.out = true;
    state.finished.push(w.id);
    state.winner = w.id;
    const rest = state.players.filter(q => q !== w);
    state.loser = rest.length === 1 ? rest[0].id : null;
    state.phase = 'over';
    state.turn = null;
    ev.push({ type: 'over', winner: w.id, loser: state.loser });
    addLog(state, w.name + ' модоо түрүүлж дуусгаад хожлоо!');
  }

  function doLead(state, p, cards, ev) {
    if (state.table) return 'Одоо дарах ээлж байна';
    const own = checkOwn(p, cards);
    if (own) return own;
    const le = leadError(cards, leadLimit(state));
    if (le) return le;
    removeCards(p, cards);
    const queue = [];
    let id = p.id;
    for (let guard = 0; guard < state.players.length; guard++) {
      id = nextActive(state, id);
      if (id == null || id === p.id) break;
      queue.push(id);
    }
    state.table = { cols: cards.map(c => [c]), k: cards.length, leader: p.id, last: p.id, queue };
    ev.push({ type: 'lead', pid: p.id, cards: cards.slice() });
    addLog(state, p.name + ' ' + cards.length + ' модоор гарлаа');
    afterMove(state, p, ev);
    if (state.phase === 'playing') state.turn = state.table.queue[0];
    return null;
  }

  function doBeat(state, p, cards, ev) {
    const t = state.table;
    if (!t) return 'Одоо гарах ээлж байна';
    if (!Array.isArray(cards) || cards.length !== t.k) return t.k + ' мод тавих ёстой';
    const own = checkOwn(p, cards);
    if (own) return own;
    for (let i = 0; i < t.k; i++) {
      const top = t.cols[i][t.cols[i].length - 1];
      if (!canBeat(top, cards[i], state.trump)) return cardLabel(cards[i]) + ' мод ' + cardLabel(top) + ' модыг дарж чадахгүй';
    }
    removeCards(p, cards);
    cards.forEach((c, i) => t.cols[i].push(c));
    t.last = p.id;
    t.queue.shift();
    ev.push({ type: 'beat', pid: p.id, cards: cards.slice() });
    addLog(state, p.name + ' дарлаа');
    afterMove(state, p, ev);
    if (state.phase !== 'playing') return null;
    t.queue = t.queue.filter(id => !getPlayer(state, id).out);
    if (t.queue.length === 0) {
      // Тойргийн бүх тоглогч дарсан: газрын мод хаягдана, сүүлд дарсан хүн эхэлнэ
      const n = t.cols.reduce((a, col) => a + col.length, 0);
      state.discard += n;
      state.table = null;
      const leader = p.out ? nextActive(state, p.id) : p.id;
      // cols: үхэхийн өмнөх ширээ (юугаар дарсныг UI түр харуулна; ширээний мод нийтэд ил)
      ev.push({ type: 'clear', count: n, leader, by: p.id, cols: t.cols.map(c => c.slice()) });
      addLog(state, 'Ширээн дээрх ' + n + ' мод үхлээ. ' + nameOf(state, leader) + ' гарна');
      state.turn = leader;
    } else {
      state.turn = t.queue[0];
    }
    return null;
  }

  function doPickup(state, p, ev) {
    const t = state.table;
    if (!t) return 'Ширээн дээр мод алга байна';
    const all = [].concat.apply([], t.cols);
    p.hand.push.apply(p.hand, all);
    state.table = null;
    ev.push({ type: 'pickup', pid: p.id, count: all.length, cards: all });
    addLog(state, p.name + ' ширээн дээрх ' + all.length + ' модыг барьлаа');
    afterMove(state, p, ev);
    if (state.phase === 'playing') {
      state.turn = nextActive(state, p.id);
      addLog(state, nameOf(state, state.turn) + ' гарна');
    }
    return null;
  }

  /** Голын 7-г сөхсөн модтой солих боломжтой эсэх (host-ийн тохиргоо). */
  function canSwap7(state, pid) {
    if (!state.options.swap7 || state.phase !== 'playing' || state.turn !== pid) return false;
    if (!state.deck.length || state.deck[0] !== state.trumpCard) return false;
    const seven = '7' + state.trump;
    if (state.trumpCard === seven) return false;
    const p = getPlayer(state, pid);
    return !!p && p.hand.includes(seven);
  }

  function doSwap7(state, p, ev) {
    if (!state.options.swap7) return 'Энэ дүрэм идэвхгүй байна';
    if (!canSwap7(state, p.id)) return 'Одоо солих боломжгүй';
    const seven = '7' + state.trump;
    const old = state.trumpCard;
    p.hand[p.hand.indexOf(seven)] = old;
    state.deck[0] = seven;
    state.trumpCard = seven;
    ev.push({ type: 'swap7', pid: p.id, card: old, seven });
    addLog(state, p.name + ' хөзрийн 7-г ' + cardLabel(old) + ' модтой сольлоо');
    return null;
  }

  /**
   * Үйлдэл хэрэгжүүлэх. state-ийг шууд өөрчилнө.
   * action: {type:'lead', cards:[]}, {type:'beat', cards:[]}, {type:'pickup'}, {type:'swap7'}
   */
  function applyAction(state, pid, action) {
    if (!action || typeof action.type !== 'string') return { ok: false, error: 'Буруу үйлдэл' };
    if (state.phase !== 'playing') return { ok: false, error: 'Тоглолт дууссан байна' };
    const p = getPlayer(state, pid);
    if (!p || p.out) return { ok: false, error: 'Тоглогч олдсонгүй' };
    if (state.turn !== pid) return { ok: false, error: 'Таны ээлж биш байна' };
    const ev = [];
    let err;
    switch (action.type) {
      case 'lead': err = doLead(state, p, action.cards, ev); break;
      case 'beat': err = doBeat(state, p, action.cards, ev); break;
      case 'pickup': err = doPickup(state, p, ev); break;
      case 'swap7': err = doSwap7(state, p, ev); break;
      default: err = 'Буруу үйлдэл';
    }
    if (err) return { ok: false, error: err };
    state.seq++;
    state.events = ev;
    return { ok: true, events: ev };
  }

  /** Тоглогч бүрт илгээх харагдац: зөвхөн өөрийн мод, бусдын модны тоо. */
  function viewFor(state, pid) {
    const me = getPlayer(state, pid);
    const limit = leadLimit(state);
    return {
      phase: state.phase,
      handSize: state.handSize,
      options: { swap7: state.options.swap7 },
      trump: state.trump,
      trumpCard: state.deck.length ? state.deck[0] : null,
      deckCount: state.deck.length,
      discard: state.discard,
      players: state.players.map(p => ({ id: p.id, name: p.name, count: p.hand.length, out: p.out })),
      you: pid,
      hand: me ? me.hand.slice() : [],
      table: state.table ? {
        cols: state.table.cols.map(c => c.slice()),
        k: state.table.k,
        leader: state.table.leader,
        last: state.table.last,
        queue: state.table.queue.slice(),
      } : null,
      turn: state.turn,
      mode: state.table ? 'beat' : 'lead',
      limit,
      maxLead: maxLeadSize(limit),
      canSwap7: canSwap7(state, pid),
      finished: state.finished.slice(),
      winner: state.winner,
      loser: state.loser,
      seq: state.seq,
      events: JSON.parse(JSON.stringify(state.events || [])),
      log: state.log.slice(-30),
    };
  }

  return {
    SUITS, RANKS, RED_JOKER, BLACK_JOKER, SUIT_SYMBOL, LEAD_SIZES, HAND_SIZES, MIN_PLAYERS, MAX_PLAYERS, maxHandSize,
    createDeck, isJoker, suitOf, rankOf, rankIndex, isRed, isValidCard, trumpFromCard, isTrump,
    canBeat, power, cardLabel, sortHand, pairCount, maxLeadSize, leadError, canExtendLead,
    matchBeat, findBeat, mulberry32, shuffle,
    newGame, getPlayer, activePlayers, nextActive, leadLimit, totalCards,
    canSwap7, applyAction, viewFor,
  };
});
