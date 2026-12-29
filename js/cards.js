/* Монгол хөзөр — модны дүрс (өөрийн зурсан SVG/CSS). */
(function () {
  'use strict';
  const R = window.HuzurRules;

  // Тоон модны дүрсний байрлал (% дотор)
  const PIPS = {
    '2': [[50, 14], [50, 86]],
    '3': [[50, 14], [50, 50], [50, 86]],
    '7': [[28, 14], [72, 14], [50, 32], [28, 50], [72, 50], [28, 86], [72, 86]],
    '8': [[28, 14], [72, 14], [50, 32], [28, 50], [72, 50], [50, 68], [28, 86], [72, 86]],
    '9': [[28, 12], [72, 12], [28, 37], [72, 37], [50, 50], [28, 63], [72, 63], [28, 88], [72, 88]],
    '10': [[28, 12], [72, 12], [50, 25], [28, 37], [72, 37], [28, 63], [72, 63], [50, 75], [28, 88], [72, 88]],
  };

  const FACE_NAME = { J: 'Хүү', Q: 'Хатан', K: 'Ноён' };

  function pip(s, cls) {
    return '<svg class="' + (cls || 'pip') + '"><use href="#s-' + s + '"/></svg>';
  }

  function art(r, s) {
    if (PIPS[r]) {
      return '<div class="art pips">' + PIPS[r].map(([x, y]) =>
        '<svg class="pip' + (y > 55 ? ' flip' : '') + '" style="left:' + x + '%;top:' + y + '%"><use href="#s-' + s + '"/></svg>'
      ).join('') + '</div>';
    }
    if (r === 'A') {
      return '<div class="art ace"><svg class="ace-ring" viewBox="-42 -42 84 84"><use href="#ulzii" x="-42" y="-42" width="84" height="84"/></svg>' + pip(s, 'ace-pip') + '</div>';
    }
    return '<div class="art face-art"><svg class="fig" viewBox="0 0 60 84"><use href="#fig-' + r + '"/></svg>' +
      pip(s, 'face-pip') + '<span class="face-name">' + FACE_NAME[r] + '</span></div>';
  }

  /** Нүүр талын мод. opts.cls нэмэлт класс, opts.attrs нэмэлт аттрибут. */
  function face(id, opts) {
    opts = opts || {};
    const cls = opts.cls ? ' ' + opts.cls : '';
    const attrs = opts.attrs || '';
    if (R.isJoker(id)) {
      const red = id === R.RED_JOKER;
      return '<div class="card face joker ' + (red ? 'red' : 'black') + cls + '" data-cid="' + id + '"' + attrs + '>' +
        '<div class="idx tl"><b>Ж</b><i>★</i></div><div class="idx br"><b>Ж</b><i>★</i></div>' +
        '<div class="art joker-art"><svg class="fig" viewBox="0 0 60 84"><use href="#fig-X"/></svg>' +
        '<span class="face-name">' + (red ? 'Улаан жокер' : 'Хар жокер') + '</span></div></div>';
    }
    const r = R.rankOf(id), s = R.suitOf(id);
    const color = R.isRed(id) ? 'red' : 'black';
    const index = '<b>' + r + '</b>' + pip(s, 'ipip');
    return '<div class="card face ' + color + ' r' + r + cls + '" data-cid="' + id + '"' + attrs + '>' +
      '<div class="idx tl">' + index + '</div><div class="idx br">' + index + '</div>' + art(r, s) + '</div>';
  }

  function back(opts) {
    opts = opts || {};
    const cls = opts.cls ? ' ' + opts.cls : '';
    return '<div class="card back' + cls + '"' + (opts.attrs || '') + '><svg viewBox="0 0 70 98"><use href="#card-back"/></svg></div>';
  }

  function suitIcon(s, cls) { return pip(s, cls || 'suit-ic'); }

  window.HuzurCards = { face, back, suitIcon };
})();
