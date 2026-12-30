/* Монгол хөзөр — модны дүрс (өөрийн зурсан SVG/CSS). */
(function () {
  'use strict';
  const R = window.HuzurRules;

  function pip(s, cls) {
    return '<svg class="' + (cls || 'pip') + '" aria-hidden="true"><use href="#s-' + s + '"/></svg>';
  }
  const corner = '<div class="corner"><svg class="hc" aria-hidden="true"><use href="#hee-corner"/></svg></div>';

  // Цувралын нэгдсэн загвар: зүүн дээд буланд том тоо, баруун доор том дүрс
  function art(r, s) {
    if (r === 'J' || r === 'Q' || r === 'K') {
      return '<div class="art face-art"><svg class="fig" viewBox="0 0 60 84" aria-hidden="true"><use href="#fig-' + r + '"/></svg></div>';
    }
    if (r === 'A') return '<div class="art ace"><svg class="seal" viewBox="0 0 100 100" aria-hidden="true"><use href="#seal"/></svg>' + pip(s, 'ace-pip') + '</div>';
    return '<div class="art num">' + pip(s, 'big-pip') + '</div>';
  }

  /** Нүүр талын мод. opts.cls нэмэлт класс, opts.attrs нэмэлт аттрибут. */
  function face(id, opts) {
    opts = opts || {};
    const cls = opts.cls ? ' ' + opts.cls : '';
    const attrs = opts.attrs || '';
    if (R.isJoker(id)) {
      const red = id === R.RED_JOKER;
      return '<div class="card face joker ' + (red ? 'red' : 'black') + cls + '" data-cid="' + id + '"' + attrs + '>' +
        '<div class="idx"><b>Х</b><i>★</i></div>' +
        '<div class="art joker-art"><svg class="fig" viewBox="0 0 60 84" aria-hidden="true"><use href="#fig-X"/></svg></div>' + corner + '</div>';
    }
    const r = R.rankOf(id), s = R.suitOf(id);
    const color = R.isRed(id) ? 'red' : 'black';
    return '<div class="card face ' + color + ' r' + r + ' s' + s + cls + '" data-cid="' + id + '"' + attrs + '>' +
      '<div class="idx"><b>' + r + '</b>' + pip(s, 'ipip') + '</div>' + art(r, s) + corner + '</div>';
  }

  function back(opts) {
    opts = opts || {};
    const cls = opts.cls ? ' ' + opts.cls : '';
    return '<div class="card back' + cls + '"' + (opts.attrs || '') + '><svg viewBox="0 0 70 98"><use href="#card-back"/></svg></div>';
  }

  function suitIcon(s, cls) { return pip(s, cls || 'suit-ic'); }

  window.HuzurCards = { face, back, suitIcon };
})();
