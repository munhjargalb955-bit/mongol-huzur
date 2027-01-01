/* Монгол хөзөр — UI. Дүрэм rules.js-д, сүлжээ net.js-д. */
(function () {
  'use strict';
  const R = window.HuzurRules;
  const Bot = window.HuzurBot;
  const Net = window.HuzurNet;
  const C = window.HuzurCards;
  const S = window.HuzurSound;
  const FX = window.FX;

  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const SESSION_KEY = 'huzur.session';
  const TOKEN_KEY = 'huzur.token';
  const NAME_KEY = 'huzur.name';
  const ORDER_KEY = 'huzur.order';

  const store = {
    get(k, sess) { try { return (sess ? sessionStorage : localStorage).getItem(k); } catch (e) { return null; } },
    set(k, v, sess) { try { (sess ? sessionStorage : localStorage).setItem(k, v); } catch (e) { /* */ } },
    del(k, sess) { try { (sess ? sessionStorage : localStorage).removeItem(k); } catch (e) { /* */ } },
    json(k, sess) { try { return JSON.parse(this.get(k, sess) || 'null'); } catch (e) { return null; } },
  };

  const ui = {
    session: null,
    role: null,
    view: null,
    status: null,
    sel: [],
    assign: [],
    target: 0,
    selKey: null,
    lastSeq: null,
    lastGameNo: null,
    lastTurnMine: false,
    overShown: null,
    overHidden: false,
    autoplay: false,
    autoTimer: null,
    hold: null, // ширээ үхэхийн өмнө юугаар дарсныг түр харуулах: {cols, by, seq, timer}
  };
  const CLEAR_HOLD_MS = 1200;

  // ------------------------------------------------------------------
  //  Туслахууд
  // ------------------------------------------------------------------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  let toastTimer = null;
  function toast(msg, kind, ms) {
    const t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show' + (kind ? ' ' + kind : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'toast'; setTimeout(() => { t.hidden = true; }, 250); }, ms || 2600);
  }

  function token() {
    let t = store.get(TOKEN_KEY, true);
    if (!t) { t = Net.randToken(); store.set(TOKEN_KEY, t, true); }
    return t;
  }

  function showScreen(id) {
    $$('.screen').forEach(s => s.classList.toggle('active', s.id === id));
    document.body.dataset.screen = id;
  }

  function openModal(id) { const m = $(id); m.hidden = false; requestAnimationFrame(() => m.classList.add('open')); }
  function closeModal(id) { const m = $(id); m.classList.remove('open'); m.hidden = true; }

  function roomLink(code) { return location.origin + location.pathname + '?room=' + code; }

  function setUrlRoom(code) {
    const url = code ? location.pathname + '?room=' + code : location.pathname;
    if (location.pathname + location.search !== url) history.replaceState(null, '', url);
  }

  async function copyLink() {
    const v = ui.view;
    if (!v || !v.room) return;
    const link = roomLink(v.room);
    let ok = false;
    try { await navigator.clipboard.writeText(link); ok = true; } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = link; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
    }
    toast(ok ? 'Линк хуулагдлаа: ' + link : link, ok ? 'ok' : '', 3500);
  }

  function rectOf(sel) {
    const el = typeof sel === 'string' ? $(sel) : sel;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return r.width ? r : null;
  }

  function playerName(v, id) {
    const p = v.players.find(q => q.id === id);
    return p ? p.name : '?';
  }

  // ------------------------------------------------------------------
  //  Сешн
  // ------------------------------------------------------------------
  const handlers = {
    onView(v) { ui.view = v; render(); runAutoplay(); },
    onStatus(st) { ui.status = st; renderConn(); },
    onError(msg) { toast(msg, 'err'); S.play('error'); },
    onFatal(msg) {
      endSession();
      showScreen('home');
      toast(msg, 'err', 6000);
    },
  };

  function resetUI() {
    ui.view = null; ui.status = null; ui.sel = []; ui.assign = []; ui.target = 0; ui.selKey = null;
    ui.lastSeq = null; ui.lastGameNo = null; ui.overShown = null; ui.overHidden = false; ui.lastTurnMine = false;
    ['#overModal', '#menuModal', '#logModal'].forEach(closeModal);
  }

  function endSession(silent) {
    if (ui.session) { try { ui.session.leave(silent); } catch (e) { /* */ } }
    ui.session = null; ui.role = null;
    store.del(SESSION_KEY, true);
    store.del('huzur.host', true);
    resetUI();
    renderConn();
    setUrlRoom(null);
  }

  function getName(required) {
    const n = Net.cleanName($('#nameInput').value);
    if (!n && required) {
      toast('Эхлээд нэрээ бичнэ үү', 'err');
      $('#nameInput').focus();
      $('#nameInput').classList.add('shake');
      setTimeout(() => $('#nameInput').classList.remove('shake'), 500);
      return null;
    }
    if (n) store.set(NAME_KEY, n);
    return n;
  }

  function startHost(opts) {
    if (ui.session) endSession(true);
    resetUI();
    const host = new Net.Host({ name: opts.name, token: token(), local: opts.local, restore: opts.restore }, handlers);
    ui.session = host;
    ui.role = host.local ? 'local' : 'host';
    store.set(SESSION_KEY, JSON.stringify({ role: ui.role }), true);
    showScreen('lobby');
    renderLobbyPlaceholder(host.local ? 'Боттой тоглох' : 'Өрөө нээж байна…');
    renderConn();
  }

  function startClient(code, name, rejoin) {
    if (ui.session) endSession(true);
    resetUI();
    store.set(NAME_KEY, name);
    const client = new Net.Client({ code, name, token: token(), rejoin }, handlers);
    ui.session = client;
    ui.role = 'client';
    store.set(SESSION_KEY, JSON.stringify({ role: 'client', code, name }), true);
    setUrlRoom(code);
    showScreen('lobby');
    renderLobbyPlaceholder('Өрөө ' + code, code);
    renderConn();
  }

  function leaveToHome(ask) {
    const v = ui.view;
    if (ask && v && v.phase === 'playing' && !confirm('Тоглолтоос гарах уу?')) return;
    endSession(false);
    showScreen('home');
  }

  // ------------------------------------------------------------------
  //  Холболтын байдал
  // ------------------------------------------------------------------
  function renderConn() {
    const st = ui.status;
    const ov = $('#connOverlay');
    let text = null;
    if (ui.session && st) {
      if (st.type === 'connecting' && (!ui.view || ui.role === 'client')) text = st.text || 'Холбогдож байна…';
      else if (st.type === 'reconnecting') text = st.text || 'Дахин холбогдож байна…';
      else if (st.type === 'host-left') text = 'Өрөөний эзэн гарлаа.\nБуцаж орж ирвэл тоглолт үргэлжилнэ.';
      else if (st.type === 'server-lost' && ui.role === 'host') toast(st.text || 'Серверийн холболт тасарлаа', 'err');
    }
    if (text && ui.role === 'host' && st.type === 'connecting' && ui.view) text = null;
    ov.hidden = !text;
    ov.classList.toggle('host-left', !!(st && st.type === 'host-left'));
    if (text) $('#connText').textContent = text;
  }

  // ------------------------------------------------------------------
  //  Хүлээлгийн өрөө
  // ------------------------------------------------------------------
  function renderLobbyPlaceholder(title, code) {
    $('#lobbyTitle').textContent = title;
    $('#roomCode').textContent = code || '-----';
    $('#lobbyPlayers').innerHTML = '';
    $('#playerCount').textContent = '';
    $('#lobbyHint').textContent = '';
    document.body.classList.toggle('is-host', ui.role === 'host' || ui.role === 'local');
    document.body.classList.toggle('is-local', ui.role === 'local');
  }

  function render() {
    const v = ui.view;
    if (!v) return;
    document.body.classList.toggle('is-host', !!v.isHost);
    document.body.classList.toggle('is-local', !!v.local);
    if (v.room) {
      setUrlRoom(v.room);
      if (ui.role === 'client') store.set(SESSION_KEY, JSON.stringify({ role: 'client', code: v.room, name: playerName(v, v.you) }), true);
    }
    if (v.phase === 'lobby' || !v.game) {
      closeModal('#overModal');
      showScreen('lobby');
      renderLobby(v);
    } else {
      const wasGame = document.body.dataset.screen === 'game';
      showScreen('game');
      renderGame(v, !wasGame);
    }
  }

  function renderLobby(v) {
    $('#lobbyTitle').textContent = v.local ? 'Боттой тоглох' : 'Өрөө ' + v.room;
    $('#roomCode').textContent = v.room || '';
    $('#roomCard').hidden = !!v.local;
    const seats = v.seats || R.MAX_PLAYERS;
    $('#playerCount').textContent = v.players.length + '/' + seats;
    $('#seatStep').innerHTML = v.isHost && !v.local
      ? '<button class="icon-btn tiny" data-seats="-1" aria-label="Тоглогчийн суудал хасах"' + (seats <= R.MIN_PLAYERS ? ' disabled' : '') + '>−</button>' +
        '<button class="icon-btn tiny" data-seats="1" aria-label="Тоглогчийн суудал нэмэх"' + (seats >= R.MAX_PLAYERS ? ' disabled' : '') + '>+</button>'
      : '';
    $('#lobbyPlayers').innerHTML = v.players.map(p => {
      const tags = [];
      if (p.isHost && !v.local) tags.push('<span class="tag gold">Эзэн</span>');
      if (p.isBot) tags.push('<span class="tag">Бот</span>');
      if (p.id === v.you) tags.push('<span class="tag me">Та</span>');
      const mv = v.isHost && !p.isBot && !p.isHost ? '<button class="btn ghost small seat-mv" data-towatch="' + p.id + '">Үзэгч</button>' : '';
      const rm = v.isHost && !p.isHost ? '<button class="icon-btn tiny rm-player" data-pid="' + p.id + '" aria-label="Хасах">✕</button>' : '';
      return '<li><span class="avatar' + (p.isBot ? ' bot' : '') + '">' + (p.isBot ? '🤖' : esc(p.name.slice(0, 1).toUpperCase())) + '</span>' +
        '<span class="pname">' + esc(p.name) + '</span>' + tags.join('') + mv + rm + '</li>';
    }).join('') + Array.from({ length: Math.max(0, seats - v.players.length) }, () =>
      '<li class="empty-seat"><span class="avatar">·</span><span class="pname">Хоосон суудал</span></li>').join('');
    const ws = v.watchers || [];
    $('#lobbyWatchers').hidden = !!v.local;
    $('#watchCount').textContent = ws.length ? String(ws.length) : '';
    $('#watchList').innerHTML = ws.length ? ws.map(w => '<li class="watch"><span class="avatar">' + esc(w.name.slice(0, 1).toUpperCase()) + '</span>' +
      '<span class="pname">' + esc(w.name) + '</span><span class="tag">Үзэгч</span>' + (w.id === v.you ? '<span class="tag me">Та</span>' : '') +
      (v.isHost ? '<button class="btn ghost small seat-mv" data-toplay="' + w.id + '">Тоглуулах</button>' : '') + '</li>').join('')
      : '<li class="empty-seat"><span class="pname">Үзэгч алга. Суудал дүүрсэн эсвэл тоглолт эхэлсэн үед орсон хүн энд сууна' + (v.isHost ? ', та тоглогчийг энд шилжүүлж болно' : '') + '.</span></li>';
    // 6-8 хүнтэй бол 42 мод хүрэлцэхгүй тул 7 модоор тарааж болохгүй
    const maxHs = R.maxHandSize(Math.max(v.players.length, R.MIN_PLAYERS));
    const hs = Math.min(v.options.handSize, maxHs);
    $$('#handSizeSeg button').forEach(b => {
      b.classList.toggle('on', +b.dataset.hs === hs);
      b.disabled = +b.dataset.hs > maxHs;
      b.title = b.disabled ? '6-8 тоглогчтой бол 5 модоор тараана' : '';
    });
    $('#swap7Toggle').checked = !!v.options.swap7;
    $('#addBotBtn').disabled = v.players.length >= seats;
    const enough = v.players.length >= 2;
    $('#startBtn').disabled = !enough || v.phase !== 'lobby';
    $('#startBtn').textContent = enough ? 'Эхлүүлэх (' + v.players.length + ' тоглогч)' : 'Эхлүүлэх';
    if (v.isHost) {
      $('#lobbyHint').textContent = enough ? (v.local ? '' : 'Дахиад найзаа урьж болно (' + seats + ' хүртэл). Тоглогчийн тоог +/− товчоор өөрчилнө.') :
        (v.local ? 'Бот нэмнэ үү.' : 'Найзууддаа кодоо эсвэл линкээ илгээгээрэй. Илгээсний дараа энэ хуудас руугаа буцаж ирээрэй: та энд байхад л найзууд нэгдэж чадна. Эсвэл бот нэмж болно.');
    } else {
      $('#lobbyHint').textContent = v.spectator ? ((ws.find(w => w.id === v.you) || {}).benched
        ? 'Эзэн таныг үзэгчийн суудалд шилжүүллээ. Эзэн дахин тоглогч болгож болно.'
        : 'Та үзэгчийн суудалд байна. Тоглогчийн суудал сулрахад автоматаар суулгана.') :
        v.phase === 'over' ? 'Өмнөх тоглолт дууслаа. Эзэн дахин эхлүүлэхэд та нэгдэнэ…' :
        'Эзэн тоглолтыг эхлүүлэхийг хүлээж байна…';
    }
  }

  // ------------------------------------------------------------------
  //  Тоглоомын дэлгэц
  // ------------------------------------------------------------------
  function seatOrder(g) {
    const i = g.players.findIndex(p => p.id === g.you);
    const n = g.players.length;
    return Array.from({ length: n }, (_, k) => g.players[(i + k) % n]);
  }

  function tops(g) { return g.table ? g.table.cols.map(c => c[c.length - 1]) : []; }

  function syncSelection(g) {
    const key = ui.view.gameNo + ':' + g.seq;
    if (ui.selKey !== key) {
      // Хөзрийн 7 солиход ээлж хэвээр тул сонгосон/тавьсан модыг арилгахгүй
      const onlySwap = (g.events || []).length > 0 && g.events.every(e => e.type === 'swap7') && ui.selKey && ui.selKey.split(':')[0] === String(ui.view.gameNo);
      ui.selKey = key;
      if (!onlySwap) {
        ui.sel = [];
        ui.assign = g.table ? new Array(g.table.k).fill(null) : [];
        ui.target = 0;
      }
    }
    ui.sel = ui.sel.filter(c => g.hand.includes(c));
    ui.assign = ui.assign.map(c => (c && g.hand.includes(c) ? c : null));
  }

  function isMyTurn(g) { return !g.spectator && g.phase === 'playing' && g.turn === g.you; }

  /** Үзэгчид харагдах нээлттэй мод (жижиг бичгээр). */
  function specHand(cards, trump) {
    return '<div class="spec-hand">' + R.sortHand(cards, trump).map(c => {
      const red = c === 'XR' || /[HD]$/.test(c);
      return '<b class="' + (red ? 'red' : '') + '">' + esc(R.cardLabel(c)) + '</b>';
    }).join('') + '</div>';
  }

  function capture() {
    const m = new Map();
    if (document.body.dataset.screen !== 'game') return m;
    $$('#game [data-cid]').forEach(el => {
      const r = el.getBoundingClientRect();
      if (!r.width) return;
      m.set(el.dataset.cid, { r, html: el.outerHTML, cw: el.offsetWidth });
    });
    return m;
  }

  function renderGame(v, firstShow) {
    const g = v.game;
    const newGame = ui.lastGameNo !== v.gameNo;
    if (newGame) { ui.overShown = null; ui.overHidden = false; closeModal('#overModal'); }
    const isNewSeq = newGame || g.seq !== ui.lastSeq;
    // Шинэ нүүдэл ирсэн бол түр харуулж буй ширээг шууд үхсэн мод руу явуулна
    if (ui.hold && (newGame || firstShow || g.seq !== ui.hold.seq)) releaseHold(false);
    const before = (newGame || firstShow) ? new Map() : capture();
    const clr = isNewSeq && !newGame && !firstShow ? (g.events || []).find(e => e.type === 'clear' && e.cols) : null;
    if (clr) ui.hold = { cols: clr.cols, by: clr.by, seq: g.seq, timer: setTimeout(() => releaseHold(true), CLEAR_HOLD_MS) };
    syncSelection(g);

    const mine = isMyTurn(g);
    const meP = g.players.find(p => p.id === g.you);
    const vp = id => v.players.find(p => p.id === id) || {};

    $('#gameTitle').textContent = v.local ? 'Боттой тоглолт' : 'Өрөө ' + v.room;

    // --- Өрсөлдөгчид ---
    const opps = seatOrder(g).slice(1);
    const spec = !!g.spectator;
    $('#opponents').style.setProperty('--n', opps.length);
    $('#opponents').classList.toggle('many', opps.length >= 5);
    $('#opponents').innerHTML = opps.map(p => {
      const info = vp(p.id);
      const turn = g.turn === p.id;
      const won = g.winner === p.id;
      const loser = g.phase === 'over' && !won;
      const cls = ['opp', turn ? 'turn' : '', won ? 'out' : '', info.online === false ? 'offline' : '', loser ? 'loser' : ''].join(' ');
      const backs = Math.min(p.count, 6);
      let fan = '';
      for (let i = 0; i < backs; i++) fan += C.back({ cls: 'mini', attrs: ' style="--i:' + i + ';--m:' + backs + '"' });
      let tag = '';
      if (won) tag = '<span class="otag good">Хожлоо</span>';
      else if (loser) tag = '<span class="otag bad">Хожигдсон</span>';
      else if (info.botReplaced) tag = '<span class="otag warn">Бот тоглож байна</span>';
      else if (info.online === false) tag = '<span class="otag warn">Тасарсан</span>' +
        (v.isHost && g.phase === 'playing' && !info.isBot ? '<button class="mini-btn bot-replace" data-pid="' + p.id + '">Бот оруулах</button>' : '');
      else if (turn) tag = '<span class="otag turn">' + (g.mode === 'beat' ? 'Дарна' : 'Гарна') + '</span>';
      const open = spec && g.hands && (g.hands[p.id] || []).length ? specHand(g.hands[p.id], g.trump) : '';
      return '<div class="' + cls + (spec ? ' watchable' : '') + '" data-pid="' + p.id + '"' + (spec ? ' title="Энэ тоглогчийн байрнаас харах"' : '') + '>' +
        '<div class="fan">' + fan + '</div>' +
        '<div class="ocount">' + p.count + '</div>' +
        '<div class="oname">' + (info.isBot ? '🤖 ' : '') + esc(p.name) + '</div>' + tag + open + '</div>';
    }).join('');

    // --- Багц, гол ---
    $('#deckCount').textContent = g.deckCount;
    let stack = '';
    const layers = g.deckCount > 1 ? Math.min(3, Math.ceil((g.deckCount - 1) / 6)) : 0;
    for (let i = 0; i < layers; i++) stack += C.back({ cls: 'deck-card', attrs: ' style="--i:' + i + '"' });
    $('#deckStack').innerHTML = stack;
    $('#deckZone').classList.toggle('empty', g.deckCount === 0);
    $('#trumpCardSlot').innerHTML = g.trumpCard ? C.face(g.trumpCard, { cls: 'trump-card' }) : '';
    const tb = $('#trumpBadge');
    tb.className = 'trump-badge ' + (g.trump === 'H' || g.trump === 'D' ? 'red' : 'black');
    tb.querySelector('use').setAttribute('href', '#s-' + g.trump);
    $('#discardCount').textContent = g.discard;
    $('#discardZone').classList.toggle('has', g.discard > 0);

    // --- Газар ---
    renderTable(g, mine);

    // --- Төлөв ---
    renderStatus(v, g, mine);

    // --- Товч ---
    renderActions(g, mine);

    // --- Миний мэдээлэл ---
    let meTag = '';
    if (g.phase === 'over' && meP) meTag = g.winner === g.you ? '<span class="otag good">Хожлоо</span>' : '<span class="otag bad">Хожигдлоо</span>';
    else if (mine) meTag = '<span class="otag turn">Таны ээлж</span>';
    else if (spec && g.phase === 'playing' && g.turn === g.you) meTag = '<span class="otag turn">Ээлж</span>';
    $('#meBar').innerHTML = '<span class="me-name">' + esc(meP ? meP.name : '') + (spec ? ' <small>(үзэж буй)</small>' : '') + '</span>' +
      '<span class="me-count">' + g.hand.length + ' мод</span>' + meTag +
      (ui.order && ui.orderKey === (v.room || 'local') + ':' + v.gameNo && g.hand.length > 1 ? '<button class="mini-btn sort-btn" title="Модыг автоматаар эрэмбэлэх">⇅ Эрэмбэлэх</button>' : '');
    $('#game').classList.toggle('my-turn', mine);

    // --- Гар ---
    renderHand(g, mine);

    // --- Хөдөлгөөн, дуу ---
    const fresh = newGame || firstShow;
    if (isNewSeq && !firstShow) handleEvents(g, before, newGame && g.seq === 0);
    // Дунд нь нэгдсэн/дахин холбогдсон бол тараах хөдөлгөөн хийхгүй
    if (!(fresh && g.seq > 0)) animate(before, g, isNewSeq, fresh);
    if (mine && !ui.lastTurnMine && !newGame) setTimeout(() => S.play('turn'), 250);
    ui.lastTurnMine = mine;
    ui.lastSeq = g.seq;
    ui.lastGameNo = v.gameNo;

    // --- Тэмдэглэл ---
    $('#logList').innerHTML = g.log.slice().reverse().map(l => '<li>' + esc(l) + '</li>').join('');

    // --- Дууссан ---
    if (g.phase === 'over') {
      if (ui.overShown !== v.gameNo) {
        ui.overShown = v.gameNo;
        S.play(g.winner === g.you || !g.players.some(p => p.id === g.you) ? 'win' : 'lose');
        setTimeout(() => { if (ui.view && ui.view.game && ui.view.game.phase === 'over' && !ui.overHidden) showOver(); }, firstShow ? 100 : 1300);
      } else if (!$('#overModal').hidden) showOver();
    }
  }

  /** Ширээний баганын өргөнийг газрын хэмжээнд тааруулна. */
  function fitTable(t, cols, extra) {
    const k = cols.length;
    const W = t.clientWidth || 340;
    const H = t.clientHeight || 260;
    const maxStack = Math.max(...cols.map(c => c.length)) + extra;
    let cw = Math.min(78, (W - 30 - (k - 1) * 10) / k);
    const hFit = (H - 50) / (1.4 + (maxStack - 1) * 0.36);
    cw = Math.max(36, Math.min(cw, hFit));
    t.style.setProperty('--tcw', cw.toFixed(1) + 'px');
  }

  /** Бүгд дарсан ширээг үхэхээс өмнө түр харуулна: хамгийн сүүлд дарсан мод тодорно. */
  function renderHeldTable(t, g) {
    const h = ui.hold;
    fitTable(t, h.cols, 0);
    const n = h.cols.reduce((a, c) => a + c.length, 0);
    const html = h.cols.map(col => '<div class="col" style="--n:' + col.length + '">' +
      col.map((c, j) => C.face(c, { cls: j === col.length - 1 ? 'top beater' : 'under', attrs: ' style="--j:' + j + '"' })).join('') +
      '</div>').join('');
    const who = h.by === g.you ? 'Та дарлаа' : playerName(ui.view, h.by) + ' дарлаа';
    t.classList.add('holding');
    t.innerHTML = '<div class="table-cap">' + esc(who) + ' · ' + n + ' мод үхэж байна</div><div class="cols">' + html + '</div>';
  }

  function releaseHold(rerender) {
    const h = ui.hold;
    if (!h) return;
    clearTimeout(h.timer);
    ui.hold = null;
    const dest = rectOf('#discardZone');
    const still = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (still && dest && document.body.dataset.screen === 'game') {
      let i = 0;
      $$('#table [data-cid]').forEach(el => {
        const r = el.getBoundingClientRect();
        if (r.width) flyGhost(el.outerHTML, r, dest, i++ * 35, el.offsetWidth, 'discard');
      });
    }
    S.play('clear');
    if (rerender && ui.view && ui.view.game) renderTable(ui.view.game, isMyTurn(ui.view.game));
  }

  function renderTable(g, mine) {
    const t = $('#table');
    t.classList.remove('holding');
    if (!g.table && ui.hold) { renderHeldTable(t, g); return; }
    if (!g.table) {
      const who = g.phase === 'playing' ? (g.turn === g.you ? 'Та гарна' : playerName(ui.view, g.turn) + ' гарна') : '';
      t.innerHTML = '<div class="table-empty"><svg viewBox="-42 -42 84 84"><use href="#ulzii" x="-42" y="-42" width="84" height="84"/></svg><span>' + esc(who) + '</span></div>';
      t.style.removeProperty('--tcw');
      return;
    }
    const k = g.table.k;
    fitTable(t, g.table.cols, mine && g.mode === 'beat' ? 1 : 0);
    const beatMode = mine && g.mode === 'beat';
    const tp = tops(g);
    const html = g.table.cols.map((col, i) => {
      const n = col.length + (beatMode && ui.assign[i] ? 1 : 0);
      let cards = col.map((c, j) => C.face(c, { cls: j === col.length - 1 ? 'top' : 'under', attrs: ' style="--j:' + j + '"' })).join('');
      if (beatMode && ui.assign[i]) cards += C.face(ui.assign[i], { cls: 'pending', attrs: ' style="--j:' + col.length + '"' });
      const cls = ['col'];
      if (beatMode) { cls.push('tap'); if (i === ui.target && !ui.assign[i]) cls.push('target'); if (ui.assign[i]) cls.push('done'); }
      return '<div class="' + cls.join(' ') + '" data-col="' + i + '" style="--n:' + n + '">' + cards + '</div>';
    }).join('');
    const by = playerName(ui.view, g.table.last);
    t.innerHTML = '<div class="table-cap">' + esc(g.table.last === g.you ? 'Таны тавьсан мод' : by + ' тавьсан') + ' · ' + k + ' мод</div><div class="cols">' + html + '</div>';
  }

  function renderStatus(v, g, mine) {
    const st = $('#status');
    let main = '', sub = '', cls = '';
    if (g.phase === 'over') {
      main = g.winner === g.you && !g.spectator ? 'Та хожлоо!' : (g.winner ? playerName(v, g.winner) + ' хожлоо' : 'Тоглолт дууслаа');
      cls = 'over';
      sub = '<button class="mini-btn show-over">Үр дүн</button>';
    } else if (g.mode === 'lead') {
      if (mine) {
        main = 'Таны ээлж: гарна уу';
        const err = ui.sel.length ? R.leadError(ui.sel, g.limit) : null;
        const more = err && R.canExtendLead(ui.sel, g.hand, g.limit);
        sub = ui.sel.length ? (!err ? '✓ ' + ui.sel.length + ' модоор гарахад бэлэн' :
          more ? 'Дахиад мод нэмнэ үү: хос + 1, эсвэл 2 хос + 1' : esc(err)) :
          (g.maxLead >= 5 ? '1 мод, хос + 1, эсвэл 2 хос + 1' : g.maxLead >= 3 ? '1 мод эсвэл хос + 1 (дээд тал нь 3)' : 'Зөвхөн 1 мод (хамгийн цөөн модтой хүнд 1-2 мод бий)');
        cls = 'mine';
      } else {
        main = playerName(v, g.turn) + ' гарна';
      }
    } else {
      const prev = playerName(v, g.table.last);
      if (mine) {
        const k = g.table.k;
        main = 'Таны ээлж: ' + (k > 1 ? k + ' модыг' : 'модыг') + ' дарна уу';
        const can = R.findBeat(tops(g), g.hand, g.trump);
        if (!can) sub = 'Дарах мод хүрэлцэхгүй байна — «Барих» дарна уу';
        else {
          const left = ui.assign.filter(x => !x).length;
          sub = left ? 'Шар хүрээтэй модыг дарах гэрэлтсэн модоо товшино уу' + (k > 1 ? ' (' + (k - left) + '/' + k + ')' : '') : '✓ Бүгдийг дарахад бэлэн';
        }
        cls = 'mine';
      } else {
        main = playerName(v, g.turn) + ' дарна';
        sub = prev + ' тавьсан ' + g.table.k + ' мод';
      }
    }
    if (g.spectator) { sub = 'Та үзэгч: ' + esc(playerName(v, g.you)) + '-ийн байрнаас харж байна. Өөр тоглогч дээр дарж сольж болно.'; cls = ''; }
    const last = g.log.length ? g.log[g.log.length - 1] : '';
    st.className = 'status ' + cls;
    st.innerHTML = '<div class="st-main">' + esc(main) + '</div>' +
      '<div class="st-sub">' + sub + '</div>' +
      (last && g.phase !== 'over' ? '<div class="st-log">' + esc(last) + '</div>' : '');
  }

  function renderActions(g, mine) {
    const play = $('#playBtn'), pick = $('#pickupBtn'), swap = $('#swapBtn');
    $('#actions').classList.toggle('idle', !mine);
    swap.hidden = !(mine && g.canSwap7);
    if (!mine) { play.hidden = true; pick.hidden = true; return; }
    play.hidden = false;
    if (g.mode === 'lead') {
      pick.hidden = true;
      const ok = ui.sel.length > 0 && !R.leadError(ui.sel, g.limit);
      play.textContent = ui.sel.length ? 'Гарах (' + ui.sel.length + ')' : 'Гарах';
      play.disabled = !ok;
    } else {
      pick.hidden = false;
      const n = g.table.cols.reduce((a, c) => a + c.length, 0);
      pick.textContent = 'Барих (' + n + ')';
      const all = ui.assign.length && ui.assign.every(Boolean);
      play.textContent = 'Дарах';
      play.disabled = !all;
      pick.classList.toggle('pulse', !R.findBeat(tops(g), g.hand, g.trump));
    }
  }

  /**
   * Гарын модны дараалал. Тоглогч чирж өөрчилсөн бол түүнийг хадгална
   * (шинэ мод баруун талд нэмэгдэнэ), өөрчлөөгүй бол автоматаар эрэмбэлнэ.
   */
  function orderedHand(g) {
    const key = (ui.view.room || 'local') + ':' + ui.view.gameNo;
    if (ui.orderKey !== key) {
      const saved = store.json(ORDER_KEY, true);
      ui.orderKey = key;
      ui.order = saved && saved.key === key && Array.isArray(saved.order) ? saved.order : null;
    }
    const sorted = R.sortHand(g.hand, g.trump);
    if (!ui.order) return sorted;
    const have = new Set(g.hand);
    const kept = ui.order.filter(c => have.has(c));
    const keptSet = new Set(kept);
    ui.order = kept.concat(sorted.filter(c => !keptSet.has(c)));
    return ui.order;
  }

  function saveOrder() {
    if (ui.order) store.set(ORDER_KEY, JSON.stringify({ key: ui.orderKey, order: ui.order }), true);
    else store.del(ORDER_KEY, true);
  }

  function renderHand(g, mine) {
    if (drag.st && drag.st.on) commitDrag(false);
    const hand = orderedHand(g);
    const el = $('#hand');
    const tp = tops(g);
    let shown = hand;
    if (mine && g.mode === 'beat') shown = hand.filter(c => !ui.assign.includes(c));
    const html = shown.map(c => {
      const cls = [];
      if (mine && g.mode === 'lead') {
        if (ui.sel.includes(c)) cls.push('sel');
        else if (R.canExtendLead(ui.sel.concat(c), g.hand, g.limit)) cls.push('playable');
        else cls.push('dim');
      } else if (mine && g.mode === 'beat') {
        const t = ui.assign[ui.target] ? -1 : ui.target;
        const beatsTarget = t >= 0 && R.canBeat(tp[t], c, g.trump);
        const beatsAny = tp.some((x, i) => !ui.assign[i] && R.canBeat(x, c, g.trump));
        if (beatsTarget) cls.push('playable');
        else if (beatsAny) cls.push('maybe');
        else cls.push('dim');
      }
      if (R.isTrump(c, g.trump) || R.isJoker(c)) cls.push('is-trump');
      return C.face(c, { cls: cls.join(' ') });
    }).join('');
    el.innerHTML = html || (g.phase === 'playing' ? '<div class="hand-empty">Гарт мод алга</div>' : '');
    el.classList.toggle('active', mine);
    layoutHand();
  }

  /** Гарын модыг давхцуулж, багтахгүй бол 2-3 мөр болгоно. */
  function layoutHand() {
    const el = $('#hand');
    const cards = Array.from(el.querySelectorAll('.card'));
    el.querySelectorAll('.hand-break').forEach(b => b.remove());
    if (!cards.length) return;
    const cs = getComputedStyle(el);
    const W = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 4;
    const fit = () => {
      const w = cards[0].offsetWidth || 64;
      const pr = Math.max(1, Math.floor((W - w) / Math.max(24, w * 0.42)) + 1);
      return { w, rows: Math.ceil(cards.length / pr) };
    };
    el.classList.remove('multi');
    let f = fit();
    if (f.rows > 1) { el.classList.add('multi'); f = fit(); }
    const cw = f.w, rows = f.rows;
    const per = Math.ceil(cards.length / rows);
    cards.forEach((c, i) => {
      const inRow = i % per;
      const rowCount = Math.min(per, cards.length - Math.floor(i / per) * per);
      const step = rowCount > 1 ? Math.min(cw + 6, (W - cw) / (rowCount - 1)) : cw;
      c.style.marginLeft = inRow === 0 ? '0px' : (step - cw).toFixed(1) + 'px';
      c.style.zIndex = String(i + 1);
      if (inRow === 0 && i > 0) {
        const br = document.createElement('div');
        br.className = 'hand-break';
        el.insertBefore(br, c);
      }
    });
    if (FX) FX.fan(el);
  }

  // ------------------------------------------------------------------
  //  Гарын модыг чирж байрлуулах
  // ------------------------------------------------------------------
  const drag = { st: null, last: 0 };

  function handCards() { return Array.from($('#hand').querySelectorAll('.card[data-cid]')); }

  function onDragStart(e) {
    if (e.button > 0 || drag.st) return;
    const card = e.target.closest('.card[data-cid]');
    if (!card) return;
    drag.st = { card, id: e.pointerId, x0: e.clientX, y0: e.clientY, on: false };
  }

  function onDragMove(e) {
    const d = drag.st;
    if (!d || e.pointerId !== d.id) return;
    if (!d.on) {
      if (Math.abs(e.clientX - d.x0) < 8 && Math.abs(e.clientY - d.y0) < 8) return;
      if (!d.card.isConnected) { drag.st = null; return; }
      d.on = true;
      const r = d.card.getBoundingClientRect();
      d.gx = d.x0 - r.left; d.gy = d.y0 - r.top;
      try { d.card.setPointerCapture(e.pointerId); } catch (err) { /* */ }
      d.card.classList.add('dragging');
      $('#hand').classList.add('sorting');
    }
    e.preventDefault();
    const hand = $('#hand');
    const hr = hand.getBoundingClientRect();
    const px = e.clientX - hr.left - hand.clientLeft;
    const py = e.clientY - hr.top - hand.clientTop;
    const others = handCards().filter(c => c !== d.card);
    if (others.length) {
      // Заагчид хамгийн ойр мөр, тэр мөрөн дэх байрлал
      let rowTop = others[0].offsetTop, best = Infinity;
      for (const c of others) {
        const dist = Math.abs(c.offsetTop + c.offsetHeight / 2 - py);
        if (dist < best) { best = dist; rowTop = c.offsetTop; }
      }
      const row = others.filter(c => Math.abs(c.offsetTop - rowTop) < 4);
      let before = row.find(c => c.offsetLeft + c.offsetWidth / 2 > px) || null;
      if (!before) {
        const lastInRow = row[row.length - 1];
        const idx = others.indexOf(lastInRow);
        before = others[idx + 1] || null;
      }
      const cards = handCards();
      const curNext = cards[cards.indexOf(d.card) + 1] || null;
      if (before !== curNext) {
        const old = new Map(others.map(c => [c, [c.offsetLeft, c.offsetTop]]));
        if (before) hand.insertBefore(d.card, before); else hand.appendChild(d.card);
        layoutHand();
        for (const c of others) {
          const [ox, oy] = old.get(c);
          const dx = ox - c.offsetLeft, dy = oy - c.offsetTop;
          if (dx || dy) c.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
        }
      }
    }
    const tx = e.clientX - d.gx - (hr.left + hand.clientLeft + d.card.offsetLeft);
    const ty = e.clientY - d.gy - (hr.top + hand.clientTop + d.card.offsetTop);
    d.card.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px)';
  }

  /** DOM дахь дарааллыг хадгална. rerender=true бол гарыг дахин зурна. */
  function commitDrag(rerender) {
    const d = drag.st;
    drag.st = null;
    if (!d || !d.on) return;
    drag.last = Date.now();
    $('#hand').classList.remove('sorting');
    const g = ui.view && ui.view.game;
    if (!g) return;
    const shown = handCards().map(c => c.dataset.cid);
    const full = ui.order || R.sortHand(g.hand, g.trump);
    const res = shown.slice();
    // Гараас түр нуугдсан (дарахаар тавьсан) модыг хуучин байранд нь буцаана
    full.forEach((c, i) => { if (!shown.includes(c) && g.hand.includes(c)) res.splice(Math.min(i, res.length), 0, c); });
    ui.order = res;
    saveOrder();
    if (rerender) renderGame(ui.view, false);
  }

  function onDragEnd(e) {
    const d = drag.st;
    if (!d || e.pointerId !== d.id) return;
    if (!d.on) { drag.st = null; return; }
    commitDrag(true);
  }

  function resetOrder() {
    ui.order = null;
    saveOrder();
    if (ui.view && ui.view.game) renderGame(ui.view, false);
  }

  // ------------------------------------------------------------------
  //  Хөдөлгөөн
  // ------------------------------------------------------------------
  function animateFrom(el, from, delay, fade) {
    const to = el.getBoundingClientRect();
    if (!to.width || !from) return;
    const dx = from.left - to.left, dy = from.top - to.top;
    let s = from.width / to.width;
    if (!isFinite(s) || s <= 0) s = 1;
    s = Math.max(0.25, Math.min(1.6, s));
    if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && Math.abs(s - 1) < 0.02) return;
    if (!window.anime || document.hidden) return;
    el.style.transformOrigin = '0 0';
    el.style.willChange = 'transform, opacity';
    const done = () => { el.style.transform = ''; el.style.opacity = ''; el.style.transformOrigin = ''; el.style.willChange = ''; };
    window.anime({
      targets: el, duration: 320, delay: delay || 0, easing: 'easeOutCubic',
      translateX: [dx, 0], translateY: [dy, 0], scale: [s, 1], opacity: [fade ? 0.2 : 1, 1],
      complete: done,
    });
    setTimeout(done, 320 + (delay || 0) + 150);
  }

  function flyGhost(html, from, to, delay, cw, extraCls) {
    if (!from || !to || (FX && FX.reduced())) return;
    const w = document.createElement('div');
    w.className = 'flyer ' + (extraCls || '');
    w.innerHTML = html;
    Object.assign(w.style, { left: from.left + 'px', top: from.top + 'px', width: from.width + 'px', height: from.height + 'px' });
    w.style.setProperty('--cw', (cw || from.width) + 'px');
    document.body.appendChild(w);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    const rot = Math.round(Math.random() * 40 - 20);
    if (!window.anime || document.hidden) { w.remove(); return; }
    window.anime({
      targets: w, duration: 340, delay: delay || 0, easing: 'easeInOutCubic',
      translateX: dx, translateY: dy, scale: 0.32, rotate: rot, opacity: 0.15,
      complete: () => w.remove(),
    });
    setTimeout(() => w.remove(), 900 + (delay || 0));
  }

  function animate(before, g, isNewSeq, isDeal) {
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const deckR = rectOf('#deckStack') || rectOf('#deckZone');
    let dealIdx = 0;
    $$('#game [data-cid]').forEach(el => {
      const id = el.dataset.cid;
      const old = before.get(id);
      if (old) { animateFrom(el, old.r, 0); return; }
      if (!isNewSeq) return;
      const ev = (g.events || []).find(e => (e.type === 'lead' || e.type === 'beat') && e.cards.includes(id));
      if (ev && ev.pid !== g.you) { animateFrom(el, rectOf('#opponents [data-pid="' + ev.pid + '"] .fan'), 0, true); return; }
      if (el.closest('#hand')) {
        animateFrom(el, deckR, isDeal ? Math.min(dealIdx++ * 40, 240) : 0, true);
      } else if (el.closest('#trumpCardSlot') && isDeal) {
        animateFrom(el, deckR, 300, true);
      }
    });
    if (isDeal && !isNewSeq) return;
    if (isDeal) {
      // Өрсөлдөгчид рүү тараах
      const backHtml = C.back();
      $$('#opponents .opp').forEach((o, i) => {
        for (let k = 0; k < 3; k++) flyGhost(backHtml, deckR, rectOf(o.querySelector('.fan')), i * 50 + k * 60, 40, 'rev');
      });
    }
  }

  function handleEvents(g, before, newGame) {
    const evs = g.events || [];
    if (newGame || evs.some(e => e.type === 'deal')) { S.play('deal'); return; }
    const nowIds = new Set($$('#game [data-cid]').map(e => e.dataset.cid));
    const pick = evs.find(e => e.type === 'pickup');
    const clear = evs.find(e => e.type === 'clear');
    let dest = null, kind = '';
    if (pick && pick.pid !== g.you) { dest = rectOf('#opponents [data-pid="' + pick.pid + '"] .fan'); kind = 'pickup'; }
    else if (clear && !ui.hold) { dest = rectOf('#discardZone'); kind = 'discard'; }
    if (dest) {
      let i = 0;
      for (const [id, info] of before) {
        if (nowIds.has(id)) continue;
        flyGhost(info.html, info.r, dest, (clear ? 380 : 0) + i++ * 35, info.cw, kind);
      }
    }
    const deckR = rectOf('#deckStack') || rectOf('#deckZone');
    for (const e of evs) {
      if (e.type === 'draw' && e.pid !== g.you) {
        const to = rectOf('#opponents [data-pid="' + e.pid + '"] .fan');
        for (let k = 0; k < Math.min(e.count, 3); k++) flyGhost(C.back(), deckR, to, 200 + k * 60, 40, 'rev');
      }
    }
    // Дуу
    let t = 0;
    for (const e of evs) {
      if (e.type === 'lead' || e.type === 'beat') { S.play('card'); t = 1; }
      else if (e.type === 'swap7') {
        S.play('card'); t = 1;
        toast((e.pid === g.you ? 'Та' : playerName(ui.view, e.pid)) + ' хөзрийн 7-г ' + R.cardLabel(e.card) + ' модтой сольлоо', 'ok');
      }
      else if (e.type === 'pickup') { setTimeout(() => S.play('pickup'), t * 80); }
      else if (e.type === 'clear' && !ui.hold) { setTimeout(() => S.play('clear'), 380); }
      else if (e.type === 'draw' && e.pid === g.you) { setTimeout(() => S.play('draw'), 300); }
    }
  }

  // ------------------------------------------------------------------
  //  Үр дүн
  // ------------------------------------------------------------------
  function showOver() {
    const v = ui.view;
    if (!v || !v.game) return;
    const g = v.game;
    const inGame = g.players.some(p => p.id === g.you);
    $('#overTitle').textContent = g.winner === g.you ? 'Та хожлоо!' : (inGame ? 'Та хожигдлоо' : 'Тоглолт дууслаа');
    // Хожсон хүн эхэнд, бусад нь үлдсэн модны тоогоор
    const others = g.players.filter(p => p.id !== g.winner).sort((a, b) => a.count - b.count);
    const rows = [];
    if (g.winner) rows.push('<li class="' + (g.winner === g.you ? 'me' : '') + '"><b>1</b><span>' + esc(playerName(v, g.winner)) + '</span><em>хожсон</em></li>');
    for (const p of others) rows.push('<li class="loser' + (p.id === g.you ? ' me' : '') + '"><b>✕</b><span>' + esc(playerName(v, p.id)) + '</span><em>' + p.count + ' мод үлдсэн</em></li>');
    $('#overList').innerHTML = rows.join('');
    const host = v.isHost;
    $('#againBtn').hidden = !host;
    const waiting = v.players.filter(p => !g.players.some(q => q.id === p.id)).map(p => p.name);
    $('#overHint').textContent = (host ? '' : 'Эзэн «Дахин тоглох» дарахыг хүлээж байна… ') +
      (waiting.length ? 'Дараагийн тоглолтод нэгдэнэ: ' + waiting.join(', ') : '');
    if ($('#overModal').hidden) FX.result($('#overModal .sheet'), g.winner === g.you);
    openModal('#overModal');
  }

  // ------------------------------------------------------------------
  //  Үйлдэл
  // ------------------------------------------------------------------
  function sendAction(a) {
    if (!ui.session) return;
    S.unlock();
    ui.session.sendAction(a);
  }

  function onHandTap(cid) {
    const v = ui.view;
    if (!v || !v.game) return;
    const g = v.game;
    if (g.spectator) { toast('Та үзэгч: тоглохгүй'); return; }
    if (!isMyTurn(g)) { toast(g.phase === 'playing' ? 'Таны ээлж биш байна' : 'Тоглолт дууссан'); return; }
    if (g.mode === 'lead') {
      const i = ui.sel.indexOf(cid);
      if (i >= 0) ui.sel.splice(i, 1);
      else if (R.canExtendLead(ui.sel.concat(cid), g.hand, g.limit)) ui.sel.push(cid);
      else ui.sel = [cid];
      S.play('draw');
    } else {
      const tp = tops(g);
      let t = ui.target;
      if (t < 0 || ui.assign[t] || !R.canBeat(tp[t], cid, g.trump)) {
        t = tp.findIndex((x, j) => !ui.assign[j] && R.canBeat(x, cid, g.trump));
      }
      if (t < 0) {
        toast(R.cardLabel(cid) + ' мод үүнийг дарж чадахгүй', 'err');
        S.play('error');
        return;
      }
      ui.assign[t] = cid;
      const next = ui.assign.findIndex(x => !x);
      ui.target = next >= 0 ? next : t;
      S.play('card');
    }
    renderGame(v, false);
  }

  function onColTap(i) {
    const v = ui.view;
    if (!v || !v.game || !isMyTurn(v.game) || v.game.mode !== 'beat') return;
    if (ui.assign[i]) ui.assign[i] = null;
    ui.target = i;
    renderGame(v, false);
  }

  function onPlay() {
    const g = ui.view && ui.view.game;
    if (!g || !isMyTurn(g)) return;
    if (g.mode === 'lead') {
      const err = R.leadError(ui.sel, g.limit);
      if (err) { toast(err, 'err'); return; }
      sendAction({ type: 'lead', cards: ui.sel.slice() });
    } else {
      if (!ui.assign.every(Boolean)) { toast('Ширээн дээрх бүх модыг дарна уу', 'err'); return; }
      sendAction({ type: 'beat', cards: ui.assign.slice() });
    }
  }

  // Туршилтын автомат тоглолт (консолоос: __huzur.autoplay(true))
  function runAutoplay() {
    clearTimeout(ui.autoTimer);
    if (!ui.autoplay || !ui.view || !ui.view.game) return;
    const g = ui.view.game;
    if (!isMyTurn(g)) return;
    ui.autoTimer = setTimeout(() => {
      const gg = ui.view && ui.view.game;
      if (!gg || !isMyTurn(gg) || gg.seq !== g.seq) return;
      const a = Bot.chooseAction(gg);
      if (a) sendAction(a);
    }, 350);
  }

  // ------------------------------------------------------------------
  //  Холбох
  // ------------------------------------------------------------------
  function bind() {
    document.addEventListener('pointerdown', () => S.unlock(), { once: true });

    $('#createBtn').addEventListener('click', () => {
      const name = getName(true);
      if (name) startHost({ name });
    });
    $('#joinBtn').addEventListener('click', () => {
      const code = $('#codeInput').value.replace(/\D/g, '');
      const name = getName(true);
      if (!name) return;
      if (code.length !== 5) { toast('5 оронтой өрөөний код оруулна уу', 'err'); $('#codeInput').focus(); return; }
      startClient(code, name, false);
    });
    $('#codeInput').addEventListener('input', e => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 5); });
    $('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('#joinBtn').click(); });
    $('#nameInput').addEventListener('keydown', e => {
      if (e.key === 'Enter') ($('#codeInput').value.length === 5 ? $('#joinBtn') : $('#createBtn')).click();
    });
    $('#botBtn').addEventListener('click', () => {
      const name = getName(false) || 'Би';
      startHost({ name, local: true });
    });

    $$('.open-rules').forEach(b => b.addEventListener('click', () => openModal('#rulesModal')));
    $$('.close-modal').forEach(b => b.addEventListener('click', () => closeModal('#' + b.closest('.modal').id)));
    $$('.modal').forEach(m => m.addEventListener('click', e => {
      if (e.target === m && m.id !== 'overModal') closeModal('#' + m.id);
    }));
    $$('.leave-btn').forEach(b => b.addEventListener('click', () => leaveToHome(true)));
    $$('.sound-btn').forEach(b => b.addEventListener('click', () => { S.toggle(); syncSoundBtns(); }));
    syncSoundBtns();

    $('#copyLinkBtn').addEventListener('click', copyLink);
    $('#menuCopyBtn').addEventListener('click', copyLink);
    $('#addBotBtn').addEventListener('click', () => ui.session && ui.session.isHost && ui.session.addBot());
    $('#lobbyPlayers').addEventListener('click', e => {
      const s = ui.session; if (!s || !s.isHost) return;
      const b = e.target.closest('.rm-player');
      if (b) s.removePlayer(b.dataset.pid);
      const tw = e.target.closest('[data-towatch]');
      if (tw) s.toWatcher(tw.dataset.towatch);
    });
    $('#watchList').addEventListener('click', e => {
      const s = ui.session; const b = e.target.closest('[data-toplay]');
      if (s && s.isHost && b) s.toPlayer(b.dataset.toplay);
    });
    $('#seatStep').addEventListener('click', e => {
      const s = ui.session; const b = e.target.closest('[data-seats]');
      if (s && s.isHost && b && ui.view) s.setSeats((ui.view.seats || R.MAX_PLAYERS) + +b.dataset.seats);
    });
    $('#handSizeSeg').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (b && ui.session && ui.session.isHost) ui.session.setOption('handSize', +b.dataset.hs);
    });
    $('#swap7Toggle').addEventListener('change', e => { if (ui.session && ui.session.isHost) ui.session.setOption('swap7', e.target.checked); });
    $('#startBtn').addEventListener('click', () => { if (ui.session && ui.session.isHost) { S.unlock(); ui.session.start(); } });

    $('#hand').addEventListener('click', e => {
      if (Date.now() - drag.last < 350) return; // чирсний дараах click-ийг тооцохгүй
      const c = e.target.closest('.card');
      if (c && c.dataset.cid) onHandTap(c.dataset.cid);
    });
    $('#hand').addEventListener('pointerdown', onDragStart);
    window.addEventListener('pointermove', onDragMove, { passive: false });
    window.addEventListener('pointerup', onDragEnd);
    window.addEventListener('pointercancel', onDragEnd);
    $('#meBar').addEventListener('click', e => { if (e.target.closest('.sort-btn')) resetOrder(); });
    $('#table').addEventListener('click', e => {
      const col = e.target.closest('.col');
      if (col) onColTap(+col.dataset.col);
    });
    $('#playBtn').addEventListener('click', onPlay);
    $('#pickupBtn').addEventListener('click', () => sendAction({ type: 'pickup' }));
    $('#swapBtn').addEventListener('click', () => sendAction({ type: 'swap7' }));
    $('#opponents').addEventListener('click', e => {
      const b = e.target.closest('.bot-replace');
      if (b && ui.session && ui.session.isHost) { ui.session.replaceWithBot(b.dataset.pid); return; }
      const o = e.target.closest('.opp.watchable');
      if (o && ui.session && ui.session.follow) ui.session.follow(o.dataset.pid);
    });
    $('#status').addEventListener('click', e => { if (e.target.closest('.show-over')) { ui.overHidden = false; showOver(); } });

    $('#menuBtn').addEventListener('click', () => {
      const v = ui.view;
      $('#menuRoomInfo').textContent = v && v.room ? 'Өрөөний код: ' + v.room : 'Боттой тоглолт';
      $('#menuCopyBtn').hidden = !(v && v.room);
      openModal('#menuModal');
    });
    $('#menuRestartBtn').addEventListener('click', () => {
      if (ui.session && ui.session.isHost && confirm('Тоглолтыг шинээр эхлүүлэх үү?')) { closeModal('#menuModal'); ui.session.restart(); }
    });
    $('#logBtn').addEventListener('click', () => openModal('#logModal'));
    $('#againBtn').addEventListener('click', () => { if (ui.session && ui.session.isHost) { closeModal('#overModal'); ui.session.restart(); } });
    $('#seeTableBtn').addEventListener('click', () => { ui.overHidden = true; closeModal('#overModal'); });
    $('#toLobbyBtn').addEventListener('click', () => { if (ui.session && ui.session.isHost) { closeModal('#overModal'); ui.session.toLobby(); } });

    window.addEventListener('resize', () => { if (ui.view && ui.view.game && document.body.dataset.screen === 'game') renderGame(ui.view, false); });
  }

  function syncSoundBtns() {
    $$('.sound-btn').forEach(b => { b.textContent = S.enabled ? '🔊' : '🔇'; b.setAttribute('aria-label', S.enabled ? 'Дуу унтраах' : 'Дуу асаах'); });
  }

  function init() {
    bind();
    const params = new URLSearchParams(location.search);
    const roomParam = (params.get('room') || '').replace(/\D/g, '').slice(0, 5);
    $('#nameInput').value = store.get(NAME_KEY) || '';
    if (roomParam) $('#codeInput').value = roomParam;

    const sess = store.json(SESSION_KEY, true);
    if (sess) {
      if (sess.role === 'host' || sess.role === 'local') {
        const saved = Net.Host.loadSaved();
        if (saved && (saved.local || !roomParam || roomParam === saved.code)) { startHost({ restore: saved }); return; }
      } else if (sess.role === 'client' && sess.code && (!roomParam || roomParam === sess.code)) {
        startClient(sess.code, sess.name, true);
        return;
      }
    }
    store.del(SESSION_KEY, true);
    store.del('huzur.host', true);
    if (roomParam && roomParam.length === 5) {
      const name = store.get(NAME_KEY);
      if (name) { startClient(roomParam, name, false); return; }
      showScreen('home');
      $('#home').classList.add('joining');
      setTimeout(() => $('#nameInput').focus(), 100);
      toast('Өрөө ' + roomParam + ': нэрээ бичээд «Нэгдэх» дарна уу', '', 4000);
      return;
    }
    showScreen('home');
  }

  window.__huzur = {
    ui,
    autoplay(on) { ui.autoplay = on !== false; runAutoplay(); return ui.autoplay; },
    view: () => ui.view,
  };

  init();
})();
