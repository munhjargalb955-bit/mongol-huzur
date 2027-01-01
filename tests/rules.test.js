// Монгол хөзөр — дүрмийн автомат тест. Ажиллуулах: node --test tests/
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const R = require('../js/rules.js');
const Bot = require('../js/bot.js');

/** Гараар төлөв угсрах туслах. hands: {a:[...], b:[...]}; deck[0] нь хамгийн доод мод. */
function makeState({ hands, deck = [], trump = 'S', trumpCard, handSize = 5, turn = 'a', swap7 = false }) {
  const ids = Object.keys(hands);
  const s = R.newGame({ players: ids.map(id => ({ id, name: id.toUpperCase() })), handSize, swap7, seed: 1, first: turn });
  s.players.forEach(p => { p.hand = hands[p.id].slice(); });
  s.deck = deck.slice();
  s.trump = trump;
  s.trumpCard = trumpCard || (deck.length ? deck[0] : '9' + trump);
  s.table = null;
  s.turn = turn;
  return s;
}
const act = (s, pid, a) => R.applyAction(s, pid, a);
const hand = (s, id) => R.getPlayer(s, id).hand;

// ---------- Мод ----------

test('42 модтой: 4, 5, 6 байхгүй, 2 жокертой', () => {
  const d = R.createDeck();
  assert.equal(d.length, 42);
  assert.equal(new Set(d).size, 42);
  for (const c of d) {
    assert.ok(R.isValidCard(c));
    assert.ok(!['4', '5', '6'].includes(R.rankOf(c)));
  }
  assert.ok(d.includes('XR') && d.includes('XB'));
  assert.equal(d.filter(c => !R.isJoker(c)).length, 40);
});

test('Хүчний дараалал: 7<8<9<10<J<Q<K<3<2<A', () => {
  const order = ['7', '8', '9', '10', 'J', 'Q', 'K', '3', '2', 'A'];
  for (let i = 0; i + 1 < order.length; i++) {
    assert.ok(R.canBeat(order[i] + 'C', order[i + 1] + 'C', 'H'), order[i + 1] + ' > ' + order[i]);
    assert.ok(!R.canBeat(order[i + 1] + 'C', order[i] + 'C', 'H'));
  }
  assert.ok(R.canBeat('KD', '3D', 'S'), '3 нь K-г дарна');
  assert.ok(R.canBeat('3D', '2D', 'S'), '2 нь 3-г дарна');
  assert.ok(R.canBeat('2D', 'AD', 'S'), 'A нь 2-г дарна');
});

test('Дарах дүрэм: ижил өнгө, гол, өөр өнгө', () => {
  const T = 'S';
  assert.ok(R.canBeat('8H', '10H', T), 'ижил өнгийн илүү хүчтэй');
  assert.ok(!R.canBeat('10H', '8H', T), 'сул мод дарахгүй');
  assert.ok(!R.canBeat('8H', '8H', T));
  assert.ok(!R.canBeat('8H', 'AD', T), 'өөр өнгийн энгийн мод дарахгүй');
  assert.ok(R.canBeat('AH', '7S', T), 'гол энгийн бүх модыг дарна');
  assert.ok(R.canBeat('9S', 'JS', T), 'илүү гол сул голыг дарна');
  assert.ok(!R.canBeat('JS', '9S', T));
  assert.ok(!R.canBeat('7S', 'AH', T), 'энгийн мод голыг дарахгүй');
});

test('Жокер: хар нь бүх голыг, улаан нь бүгдийг дарна', () => {
  const T = 'D';
  assert.ok(R.canBeat('AD', 'XB', T), 'хар жокер хамгийн хүчтэй голыг дарна');
  assert.ok(R.canBeat('7C', 'XB', T));
  assert.ok(R.canBeat('AD', 'XR', T));
  assert.ok(R.canBeat('XB', 'XR', T), 'улаан жокер хар жокерыг дарна');
  assert.ok(!R.canBeat('XR', 'XB', T), 'хар жокер улааныг дарахгүй');
  assert.ok(!R.canBeat('XB', 'AD', T), 'гол хар жокерыг дарахгүй');
  for (const c of R.createDeck()) assert.ok(!R.canBeat('XR', c, T), 'улаан жокерыг юу ч дарахгүй: ' + c);
});

test('Сөхсөн модноос гол: улаан жокер ♥, хар жокер ♠', () => {
  assert.equal(R.trumpFromCard('XR'), 'H');
  assert.equal(R.trumpFromCard('XB'), 'S');
  assert.equal(R.trumpFromCard('9D'), 'D');
  // Жокер сөхөгдсөн тоглолтыг олж шалгана
  let found = 0;
  for (let seed = 1; seed < 3000 && found < 2; seed++) {
    const s = R.newGame({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], handSize: 5, seed });
    if (R.isJoker(s.trumpCard)) {
      found++;
      assert.equal(s.trump, s.trumpCard === 'XR' ? 'H' : 'S');
    }
  }
  assert.ok(found > 0);
});

// ---------- Тараах, нөхөх ----------

test('Тараалт: модны тоо, сөхсөн мод хамгийн доор', () => {
  for (const n of [2, 3, 4, 5]) {
    for (const hs of [5, 7]) {
      const s = R.newGame({ players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), handSize: hs, seed: n * 10 + hs });
      for (const p of s.players) assert.equal(p.hand.length, hs);
      assert.equal(s.deck.length, 42 - n * hs);
      assert.equal(s.deck[0], s.trumpCard, 'сөхсөн мод багцын ёроолд');
      assert.equal(s.trump, R.trumpFromCard(s.trumpCard));
      assert.equal(R.totalCards(s), 42);
    }
  }
});

test('Нөхөх: нүүдлийн дараа анхны тоондоо хүртэл авна, сөхсөн мод хамгийн сүүлд', () => {
  const s = makeState({
    hands: { a: ['8C', '8D', 'KH', 'QH', 'JC'], b: ['9C', '10D', 'AH', '7S', '2S'] },
    deck: ['9H', 'JD', 'KD', 'AC'], trump: 'H', trumpCard: '9H',
  });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['JC'] }).ok);
  assert.equal(hand(s, 'a').length, 5);
  assert.ok(hand(s, 'a').includes('AC'), 'дээд модыг (сүүлийнх) авна');
  assert.deepEqual(s.deck, ['9H', 'JD', 'KD']);
  // b дарсны дараа нөхнө
  assert.ok(act(s, 'b', { type: 'beat', cards: ['AH'] }).ok);
  assert.equal(hand(s, 'b').length, 5);
  assert.ok(hand(s, 'b').includes('KD'));
  // b 3 мод гаргахад үлдсэн 2 мод л байгаа: сөхсөн 9H хамгийн сүүлд
  assert.ok(act(s, 'b', { type: 'lead', cards: ['9C', '10D', '7S'] }).ok === false, 'хосгүй 3 мод болохгүй');
  assert.ok(act(s, 'b', { type: 'lead', cards: ['7S'] }).ok);
  assert.equal(s.deck.length, 1);
  assert.deepEqual(s.deck, ['9H']);
});

test('Мод авсны дараа нөхөхгүй, багц хоосон бол авахгүй', () => {
  const s = makeState({
    hands: { a: ['8C', '9D', 'KH', 'QH', 'JC'], b: ['9C', '10D', 'AH', '7S', '2S'] },
    deck: ['9H', 'JD'], trump: 'H',
  });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['KH'] }).ok);
  assert.ok(act(s, 'b', { type: 'pickup' }).ok);
  assert.equal(hand(s, 'b').length, 6);
  assert.equal(s.deck.length, 1, 'зөвхөн a нөхсөн');
});

// ---------- Эхлэх ----------

test('Эхлэх: 1, хос+1, 2 хос+1', () => {
  assert.equal(R.leadError(['7H'], 5), null);
  assert.ok(R.leadError(['7H', '7D'], 5), '2 мод болохгүй');
  assert.equal(R.leadError(['7H', '7D', 'KC'], 5), null);
  assert.equal(R.leadError(['7H', '7D', '7C'], 5), null, 'гурван ижил = хос + 1');
  assert.ok(R.leadError(['7H', '8D', 'KC'], 5), 'хосгүй 3 мод');
  assert.equal(R.leadError(['7H', '7D', 'KC', 'KS', '2D'], 5), null);
  assert.equal(R.leadError(['7H', '7D', '7C', '7S', 'AD'], 5), null, '4 ижил = 2 хос');
  assert.ok(R.leadError(['7H', '7D', 'KC', 'QS', '2D'], 5), 'нэг хостой 5 мод');
  assert.ok(R.leadError(['XR', 'XB', 'KC'], 5), 'жокер хос болохгүй');
  assert.ok(R.leadError(['7H', '7D', 'KC', 'KS'], 5), '4 мод болохгүй');
  assert.ok(R.leadError(['7H', '7D', 'KC'], 2), 'хязгаараас хэтэрсэн');
  assert.equal(R.maxLeadSize(4), 3);
  assert.equal(R.maxLeadSize(2), 1);
});

test('Эхлэх: хамгийн цөөн модтой тоглогчийн тооноос хэтрэхгүй', () => {
  const s = makeState({
    hands: { a: ['8C', '8D', 'KH', 'QH', 'JC'], b: ['9C', '10D'], c: ['7C', '7D', '9H', 'JS', 'AS'] },
    deck: [], trump: 'H',
  });
  const r = act(s, 'a', { type: 'lead', cards: ['8C', '8D', 'KH'] });
  assert.equal(r.ok, false);
  assert.match(r.error, /цөөн/);
  assert.equal(R.viewFor(s, 'a').maxLead, 1);
  assert.ok(act(s, 'a', { type: 'lead', cards: ['8C'] }).ok);
});

test('Гаргаж болох мод тодруулах (canExtendLead)', () => {
  const h = ['7H', '7D', 'KC', 'KS', '2D', '9S'];
  assert.ok(R.canExtendLead([], h, 5));
  assert.ok(R.canExtendLead(['7H'], h, 5));
  assert.ok(R.canExtendLead(['7H', '9S'], h, 5), '7H 9S + 7D = хос+1');
  assert.ok(R.canExtendLead(['9S', 'KC'], h, 5), '9S KC + KS 7H 7D = 2 хос + 1');
  assert.ok(!R.canExtendLead(['9S', '2D'], h, 5), 'хос болохгүй хоёр ганц мод');
  assert.ok(!R.canExtendLead(['9S', '2D', '7H'], h, 3), '3 мод хосгүй');
  assert.ok(!R.canExtendLead(['9S', 'KC', '7H', '2D'], h, 5), '4 ганц мод + 1 = хоёр хос болохгүй');
  assert.ok(!R.canExtendLead(['7H', 'KC'], ['7H', 'KC', '9S'], 5));
  assert.ok(!R.canExtendLead(['7H', '7D'], h, 1));
});

// ---------- Дарах ----------

test('Дарах: дараагийн хүн өмнөх хүний модыг дарна, тойрог дуусахад хаягдана', () => {
  const s = makeState({
    hands: { a: ['8H', '9C', '9D', 'KD', 'QC'], b: ['10H', '7C', 'AD', '3C', 'JS'], c: ['9H', 'JH', '7D', '8D', 'QS'] },
    deck: [], trump: 'S',
  });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['8H'] }).ok);
  assert.equal(s.turn, 'b');
  assert.ok(act(s, 'b', { type: 'beat', cards: ['10H'] }).ok);
  assert.deepEqual(s.table.cols, [['8H', '10H']]);
  assert.equal(s.turn, 'c');
  const bad = act(s, 'c', { type: 'beat', cards: ['9H'] });
  assert.equal(bad.ok, false, '9H нь 8H-г дарах ч 10H-г дарахгүй');
  assert.ok(act(s, 'c', { type: 'beat', cards: ['JH'] }).ok);
  assert.equal(s.table, null, 'тойрог дуусч хаягдсан');
  assert.equal(s.discard, 3);
  assert.equal(s.turn, 'c', 'сүүлд дарсан хүн эхэлнэ');
});

test('Дарах: модны тоо ижил байх ёстой, дараалал чухал', () => {
  const s = makeState({
    hands: { a: ['9C', '9D', 'KH', 'QH', 'JC'], b: ['10C', 'JD', 'AH', '7S', '2S'] },
    deck: [], trump: 'S',
  });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['9C', '9D', 'KH'] }).ok);
  assert.equal(act(s, 'b', { type: 'beat', cards: ['10C'] }).ok, false);
  assert.equal(act(s, 'b', { type: 'beat', cards: ['JD', '10C', 'AH'] }).ok, false, 'буруу байрлал');
  assert.ok(act(s, 'b', { type: 'beat', cards: ['10C', 'JD', 'AH'] }).ok);
  assert.equal(s.table, null);
  assert.equal(s.discard, 6);
  assert.equal(s.turn, 'b');
});

test('3 мод: хос + 1-ийг голоор, жокероор дарах', () => {
  const s = makeState({
    hands: { a: ['QC', 'QD', 'AS', '7H', '8H'], b: ['8S', 'XB', 'XR', '9H', '10H'] },
    deck: [], trump: 'S',
  });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['QC', 'QD', 'AS'] }).ok);
  assert.equal(act(s, 'b', { type: 'beat', cards: ['8S', '9H', 'XB'] }).ok, false, '9H нь QD-г дарахгүй');
  assert.ok(act(s, 'b', { type: 'beat', cards: ['8S', 'XR', 'XB'] }).ok, 'гол, улаан жокер, хар жокер');
});

test('Улаан жокерыг дарах боломжгүй: авахаас өөр аргагүй', () => {
  const s = makeState({ hands: { a: ['XR', '7C', '8C', '9C', '10C'], b: ['XB', 'AS', '2S', '3S', 'KS'] }, deck: [], trump: 'S' });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['XR'] }).ok);
  assert.equal(R.findBeat(['XR'], hand(s, 'b'), 'S'), null);
  assert.equal(act(s, 'b', { type: 'beat', cards: ['XB'] }).ok, false);
  assert.equal(Bot.chooseAction(R.viewFor(s, 'b')).type, 'pickup');
});

test('findBeat: шунахай сонголт бүтэлгүйтэх үед ч хуваарилалт олно', () => {
  const targets = ['8H', '9C'];
  const h = ['JS', '10H'];
  const a = R.findBeat(targets, h, 'S');
  assert.ok(a);
  a.forEach((c, i) => assert.ok(R.canBeat(targets[i], c, 'S')));
  const cheap = R.findBeat(['8H'], ['XR', 'JS', '10H'], 'S', c => R.power(c, 'S'));
  assert.deepEqual(cheap, ['10H'], 'хамгийн хямд модоор дарна');
  assert.equal(R.findBeat(['8H', '9H'], ['10H'], 'S'), null);
});

// ---------- Мод авах ----------

test('Мод авах: газрын бүх мод, дараагийн хүн шинээр эхэлнэ', () => {
  const s = makeState({
    hands: { a: ['8H', '9C', '9D', 'KD', 'QC'], b: ['10H', '7C', 'AD', '3C', 'JS'], c: ['7H', 'JD', '7D', '8D', 'QS'] },
    deck: [], trump: 'S',
  });
  assert.equal(act(s, 'a', { type: 'pickup' }).ok, false, 'эхлэгч авч болохгүй');
  assert.ok(act(s, 'a', { type: 'lead', cards: ['8H'] }).ok);
  assert.ok(act(s, 'b', { type: 'beat', cards: ['10H'] }).ok);
  assert.ok(act(s, 'c', { type: 'pickup' }).ok);
  assert.equal(s.table, null);
  assert.ok(hand(s, 'c').includes('8H') && hand(s, 'c').includes('10H'));
  assert.equal(hand(s, 'c').length, 7);
  assert.equal(s.turn, 'a', 'авсан хүний дараагийнх эхэлнэ');
  assert.equal(s.discard, 0);
});

test('Ээлжгүй тоглогч нүүж болохгүй', () => {
  const s = makeState({ hands: { a: ['8H', '9C'], b: ['10H', '7C'] }, deck: [], trump: 'S' });
  assert.equal(act(s, 'b', { type: 'lead', cards: ['10H'] }).ok, false);
  assert.equal(act(s, 'a', { type: 'lead', cards: ['AS'] }).ok, false, 'гартаа байхгүй мод');
  assert.equal(act(s, 'a', { type: 'foo' }).ok, false);
});

// ---------- Гарах, хожигдох ----------

test('Газарт мод дууссаны дараа модоо түрүүлж дуусгасан хүн хожиж, тоглолт шууд дуусна', () => {
  const s = makeState({ hands: { a: ['8H'], b: ['10H'], c: ['7C', 'QH'] }, deck: [], trump: 'S' });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['8H'] }).ok);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'a');
  assert.deepEqual(s.finished, ['a']);
  assert.equal(s.loser, null, '3 тоглогчтой үед ганц хожигдогч гэж байхгүй');
  assert.equal(s.turn, null);
  assert.equal(act(s, 'b', { type: 'beat', cards: ['10H'] }).ok, false, 'дууссан тоглолтод нүүхгүй');
});

test('Дарж байгаад модоо дуусгасан хүн ч хожно', () => {
  const s = makeState({ hands: { a: ['8H', '7C'], b: ['10H'], c: ['JH', 'QD'] }, deck: [], trump: 'S' });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['8H'] }).ok);
  assert.equal(s.phase, 'playing');
  assert.ok(act(s, 'b', { type: 'beat', cards: ['10H'] }).ok);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'b');
});

test('Хоёр тоглогч: сүүлийн модоороо гарвал хожиж, нөгөө нь хожигдоно', () => {
  const s = makeState({ hands: { a: ['8H'], b: ['10H', '7C'] }, deck: [], trump: 'S' });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['8H'] }).ok);
  assert.equal(s.phase, 'over');
  assert.equal(s.winner, 'a');
  assert.equal(s.loser, 'b');
  assert.equal(act(s, 'b', { type: 'pickup' }).ok, false, 'дууссан тоглолтод нүүхгүй');
});

test('Багцад мод байхад модоо дуусгасан ч гарахгүй, нөхөж авна', () => {
  const s = makeState({ hands: { a: ['8H'], b: ['10H', '7C'] }, deck: ['9D', 'JC'], trump: 'S', handSize: 5 });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['8H'] }).ok);
  assert.ok(!R.getPlayer(s, 'a').out);
  assert.equal(hand(s, 'a').length, 2);
});

test('Тойрог дуусахад модтой хэвээр бол сүүлд дарсан хүн эхэлнэ', () => {
  const s = makeState({ hands: { a: ['8H', '7C', '7D'], b: ['10H', 'QD'], c: ['JH', '9D'] }, deck: [], trump: 'S' });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['8H'] }).ok);
  assert.ok(act(s, 'b', { type: 'beat', cards: ['10H'] }).ok);
  assert.ok(act(s, 'c', { type: 'beat', cards: ['JH'] }).ok);
  assert.equal(s.phase, 'playing');
  assert.equal(s.table, null);
  assert.equal(s.turn, 'c');
});

// ---------- Голын 7 солих ----------

test('Голын 7-г сөхсөн модтой солих (анхнаасаа унтраалттай)', () => {
  const s = makeState({ hands: { a: ['7H', '9C'], b: ['10H', '7C'] }, deck: ['AH', 'JC'], trump: 'H', trumpCard: 'AH' });
  assert.equal(R.canSwap7(s, 'a'), false);
  assert.equal(act(s, 'a', { type: 'swap7' }).ok, false);
  s.options.swap7 = true;
  assert.equal(R.canSwap7(s, 'b'), false, 'ээлж биш');
  assert.ok(R.canSwap7(s, 'a'));
  assert.ok(act(s, 'a', { type: 'swap7' }).ok);
  assert.ok(hand(s, 'a').includes('AH'));
  assert.deepEqual(s.deck, ['7H', 'JC']);
  assert.equal(s.trumpCard, '7H');
  assert.equal(s.turn, 'a', 'солисны дараа ээлж хэвээр');
  assert.equal(R.canSwap7(s, 'a'), false);
});

test('Хөзрийн 7 солих: улаан хүн сөхөгдсөн бол ♥7-оор сольж авна', () => {
  const s = makeState({ hands: { a: ['7H', '9C'], b: ['10H', '7C'] }, deck: ['XR', 'JC', '8D'], trump: 'H', trumpCard: 'XR', swap7: true });
  assert.ok(R.canSwap7(s, 'a'));
  assert.ok(act(s, 'a', { type: 'swap7' }).ok);
  assert.ok(hand(s, 'a').includes('XR'));
  assert.ok(!hand(s, 'a').includes('7H'));
  assert.equal(s.deck[0], '7H');
  assert.equal(s.trump, 'H', 'хөзөр өөрчлөгдөхгүй');
  assert.equal(R.viewFor(s, 'b').trumpCard, '7H', 'бусдад сөхсөн мод 7 болж харагдана');
  assert.equal(R.totalCards(s), 7, 'модны тоо хадгалагдана');
});

test('Хөзрийн 7 солих: газарт ганц сөхсөн мод үлдсэн ч сольж болно, 7 нь сүүлд сугалагдана', () => {
  const s = makeState({ hands: { a: ['7S', '9C', 'JD'], b: ['10H', '7C', 'QD'] }, deck: ['AS'], trump: 'S', trumpCard: 'AS', swap7: true });
  assert.ok(act(s, 'a', { type: 'swap7' }).ok);
  assert.deepEqual(s.deck, ['7S']);
  assert.ok(act(s, 'a', { type: 'lead', cards: ['9C'] }).ok);
  assert.ok(hand(s, 'a').includes('7S'), 'нөхөхдөө 7-г авна');
  assert.equal(s.deck.length, 0);
  assert.equal(R.canSwap7(s, 'b'), false, 'газар хоосон бол солихгүй');
});

test('Хөзрийн 7 солих: дарах ээлж дээр сольж, авсан модоороо дарж болно', () => {
  const s = makeState({ hands: { a: ['KS', '9C'], b: ['7S', '8C', '9D'] }, deck: ['AS', 'JC', '10D', '8H', '9H', 'JH', 'QH'], trump: 'S', trumpCard: 'AS', swap7: true });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['KS'] }).ok);
  assert.equal(s.turn, 'b');
  assert.ok(R.canSwap7(s, 'b'));
  assert.ok(act(s, 'b', { type: 'swap7' }).ok);
  assert.ok(s.table, 'ширээн дээрх мод хэвээр');
  assert.equal(s.turn, 'b', 'ээлж хэвээр');
  assert.ok(act(s, 'b', { type: 'beat', cards: ['AS'] }).ok, 'сольж авсан A♠-ээр K♠-ийг дарна');
});

test('Хөзрийн 7 солих: сөхсөн модыг сугалсны дараа, эсвэл 7 гартаа байхгүй бол болохгүй', () => {
  const s = makeState({ hands: { a: ['7D', '9C'], b: ['10H', '7C'] }, deck: ['QD', 'JC'], trump: 'D', trumpCard: 'QD', swap7: true });
  assert.equal(R.canSwap7(s, 'b'), false);
  s.turn = 'b';
  assert.equal(R.canSwap7(s, 'b'), false, '7♦ гартаа алга');
  assert.equal(act(s, 'b', { type: 'swap7' }).ok, false);
  s.turn = 'a';
  s.deck = ['JC'];
  assert.equal(R.canSwap7(s, 'a'), false, 'сөхсөн мод газарт алга');
});

test('Ширээ үхэхэд юугаар дарсан нь бүх тоглогчид мэдэгдэнэ', () => {
  const s = makeState({ hands: { a: ['9C', 'JD'], b: ['QC', '8H'] }, deck: ['AS', 'JC', '10D', '8D', '9H', 'JH', 'QH'], trump: 'S', trumpCard: 'AS' });
  assert.ok(act(s, 'a', { type: 'lead', cards: ['9C'] }).ok);
  assert.ok(act(s, 'b', { type: 'beat', cards: ['QC'] }).ok);
  assert.equal(s.table, null);
  const clr = R.viewFor(s, 'a').events.find(e => e.type === 'clear');
  assert.ok(clr, 'clear үйлдэл');
  assert.deepEqual(clr.cols, [['9C', 'QC']]);
  assert.equal(clr.by, 'b');
});

test('Гарын мод хүчээр эрэмбэлэгдэнэ: сул нь эхэнд, хүчтэй нь сүүлд', () => {
  const hand = ['XR', 'AS', '7D', 'KH', '3C', '7H', 'XB', '8D', 'AH'];
  // Хөзөр ♦: энгийн мод 7→A, дараа нь ♦ мод, хар хүн, улаан хүн
  assert.deepEqual(R.sortHand(hand, 'D'), ['7H', 'KH', '3C', 'AS', 'AH', '7D', '8D', 'XB', 'XR']);
  const sorted = R.sortHand(hand, 'D');
  for (let i = 1; i < sorted.length; i++) {
    assert.ok(R.power(sorted[i - 1], 'D') <= R.power(sorted[i], 'D'));
  }
});

// ---------- Нууцлал ----------

test('Харагдац: зөвхөн өөрийн мод, бусдын модны тоо', () => {
  const s = R.newGame({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], handSize: 7, seed: 42 });
  const v = R.viewFor(s, 'a');
  assert.deepEqual(v.hand.slice().sort(), hand(s, 'a').slice().sort());
  assert.equal(v.deck, undefined);
  const json = JSON.stringify(v);
  for (const id of ['b', 'c']) {
    const pv = v.players.find(p => p.id === id);
    assert.equal(pv.hand, undefined);
    assert.equal(pv.count, 7);
    for (const c of hand(s, id)) assert.ok(!json.includes('"' + c + '"'), 'бусдын мод харагдахгүй: ' + c);
  }
  for (const c of s.deck.slice(1)) assert.ok(!json.includes('"' + c + '"'), 'багцын мод харагдахгүй: ' + c);
});

// ---------- Бүтэн тоглолт ----------

test('Ботуудаар 400 бүтэн тоглолт: дүрэм зөрчихгүй, модны тоо хадгалагдана, хожсон хүн тодорно', () => {
  let swaps = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const rnd = R.mulberry32(seed * 7919);
    const n = 2 + Math.floor(rnd() * 7); // 2-8 тоглогч
    const hs = rnd() < 0.5 ? 5 : 7;
    const s = R.newGame({ players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), handSize: hs, swap7: rnd() < 0.5, seed });
    let moves = 0;
    while (s.phase === 'playing') {
      const v = R.viewFor(s, s.turn);
      const a = Bot.chooseAction(v);
      assert.ok(a, 'бот үйлдэл сонгосон');
      if (a.type === 'swap7') swaps++;
      const r = R.applyAction(s, s.turn, a);
      assert.ok(r.ok, 'seed ' + seed + ': ' + r.error + ' ' + JSON.stringify(a));
      assert.equal(R.totalCards(s), 42, 'seed ' + seed + ' модны тоо');
      assert.ok(++moves < 4000, 'seed ' + seed + ' хэт урт');
    }
    assert.ok(s.winner, 'хожсон хүн байна');
    assert.deepEqual(s.finished, [s.winner]);
    assert.equal(s.deck.length, 0);
    assert.equal(R.getPlayer(s, s.winner).hand.length, 0);
    for (const p of s.players) if (p.id !== s.winner) assert.ok(p.hand.length > 0, 'бусад нь модтой');
    assert.equal(s.loser, n === 2 ? s.players.find(p => p.id !== s.winner).id : null);
  }
  assert.ok(swaps > 0, 'голын 7 солих тохиолдол гарсан');
});

test('6-8 тоглогч: 42 мод хүрэлцэхийн тулд 5 модоор тараана', () => {
  assert.equal(R.MAX_PLAYERS, 8);
  assert.equal(R.maxHandSize(8), 5);
  assert.equal(R.maxHandSize(5), 7);
  assert.equal(R.maxHandSize(6), 5);
  assert.equal(R.maxHandSize(7), 5);
  for (const n of [6, 7, 8]) {
    const s = R.newGame({ players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i })), handSize: 7, seed: 5 });
    assert.equal(s.handSize, 5);
    for (const pl of s.players) assert.equal(pl.hand.length, 5);
    assert.equal(R.totalCards(s), 42);
  }
  assert.throws(() => R.newGame({ players: Array.from({ length: 9 }, (_, i) => ({ id: 'p' + i, name: 'P' + i })) }));
});
