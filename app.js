(function () {
  'use strict';

  var TikTokStats = window.TikTokStats;
  if (!TikTokStats) return;
  var computeStats = TikTokStats.computeStats;

  var ARCHIVE_NAME = 'TikTok_Data.zip';
  var numberFormat = new Intl.NumberFormat('ru-RU');

  var MONTHS_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
  var MONTHS_NOM = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
  var MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  var WEEKDAYS_SHORT = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

  var ARROW_RIGHT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg>';
  var NO_DATA_TEXT = 'Нет данных за 2026 год';

  var state = {
    stats: null,
    loadToken: 0,
    lastFocus: null,
    observer: null,
    modalKind: null,
    recordContext: null
  };

  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $$(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function fmt(value) {
    return numberFormat.format(Math.round(Number(value) || 0));
  }

  function plural(count, one, few, many) {
    var n = Math.abs(Math.trunc(Number(count) || 0));
    var mod100 = n % 100;
    var mod10 = n % 10;
    if (mod100 >= 11 && mod100 <= 14) return many;
    if (mod10 === 1) return one;
    if (mod10 >= 2 && mod10 <= 4) return few;
    return many;
  }

  function fmtDate(iso, style) {
    if (!iso) return '—';
    var parts = String(iso).split('-').map(Number);
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return '—';
    var months = style === 'long' ? MONTHS_GEN : MONTHS_SHORT;
    return parts[2] + ' ' + months[parts[1] - 1] + ' ' + parts[0];
  }

  function fmtDateTime(value, withSeconds) {
    var text = String(value || '');
    if (!text) return '—';
    var day = fmtDate(text.slice(0, 10), 'long');
    var time = text.slice(11, withSeconds ? 19 : 16);
    return day === '—' ? '—' : day + (time ? ', ' + time : '');
  }

  function fmtShortDateTime(value) {
    var text = String(value || '');
    if (!text) return '—';
    var day = fmtDate(text.slice(0, 10), 'short');
    var time = text.slice(11, 16);
    return day === '—' ? '—' : day + (time ? ', ' + time : '');
  }

  function truncateText(value, limit) {
    var chars = Array.from(String(value === null || value === undefined ? '' : value).replace(/\s+/g, ' ').trim());
    return chars.length > limit ? chars.slice(0, limit).join('') + '…' : chars.join('');
  }

  function fmtPct(value) {
    if (!isFinite(value) || value <= 0) return '0%';
    if (value < 0.1) return '<0,1%';
    return value.toFixed(1).replace('.', ',') + '%';
  }

  function clampPct(value) {
    var n = Number(value) || 0;
    return Math.max(0, Math.min(100, Math.round(n * 10) / 10));
  }

  function fmtDuration(seconds) {
    if (seconds === null || seconds === undefined || !isFinite(seconds)) return '—';
    var total = Math.round(Number(seconds));
    if (total < 60) return total + ' с';
    var minutes = total / 60;
    if (minutes < 60) return (minutes >= 10 ? Math.round(minutes) : minutes.toFixed(1).replace('.', ',')) + ' мин';
    var hours = minutes / 60;
    return (hours >= 10 ? Math.round(hours) : hours.toFixed(1).replace('.', ',')) + ' ч';
  }

  function hashHue(str) {
    var text = String(str || '');
    var hash = 0;
    for (var i = 0; i < text.length; i++) {
      hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
    }
    return hash % 360;
  }

  function initialOf(name, group) {
    if (group) return '#';
    var chars = Array.from(String(name || '').trim());
    var first = chars.length ? chars[0] : '?';
    return first.toUpperCase();
  }

  function isAccountName(name, group) {
    return !group && !!name && name !== 'Без имени';
  }

  function avatarInner(name, group, account) {
    var html = esc(initialOf(name, group));
    if (account && isAccountName(name, group)) {
      var src = 'https://unavatar.io/tiktok/' + encodeURIComponent(String(name));
      html += '<img class="avatar-img" src="' + esc(src) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">';
    }
    return html;
  }

  function avatarHTML(name, group, extraClass, account) {
    return '<span class="avatar' + (extraClass ? ' ' + extraClass : '') + '" style="--hue:' + hashHue(name) + '" aria-hidden="true">' + avatarInner(name, group, account) + '</span>';
  }

  function ownUnit(count) {
    return plural(count, 'твоё сообщение', 'твоих сообщения', 'твоих сообщений');
  }

  function otherUnit(count) {
    return plural(count, 'сообщение собеседника', 'сообщения собеседника', 'сообщений собеседника');
  }

  function messageUnit(count) {
    return plural(count, 'сообщение', 'сообщения', 'сообщений');
  }

  function daysUnit(count) {
    return plural(count, 'день', 'дня', 'дней');
  }

  function chatUnit(count) {
    return plural(count, 'чат', 'чата', 'чатов');
  }

  function diffText(chat) {
    var diff = chat.other - chat.my;
    if (diff < 0) return 'на <b>' + fmt(-diff) + '</b> меньше, чем твоё количество сообщений в том же чате';
    if (diff > 0) return 'на <b>' + fmt(diff) + '</b> больше, чем твоё количество сообщений в том же чате';
    return 'столько же, сколько твоих сообщений в том же чате';
  }

  function streakNote(streak) {
    var end = streak.ongoing
      ? '<b class="ond">н.д.</b><span class="chip-ongoing">идёт сейчас</span>'
      : '<b>' + esc(fmtDate(streak.end, 'short')) + '</b>';
    return 'старт — <b>' + esc(fmtDate(streak.start, 'short')) + '</b> · финиш — ' + end;
  }

  function setWordSize(el, word) {
    var length = Array.from(String(word || '')).length;
    el.classList.toggle('is-long', length > 9);
    el.classList.toggle('is-xlong', length > 16);
  }

  function setDetailButton(kind, sub) {
    var btn = document.querySelector('[data-detail="' + kind + '"]');
    if (!btn) return;
    btn.innerHTML = 'Подробнее <span class="btn-sub">' + esc(sub) + '</span>' + ARROW_RIGHT;
  }

  /* ---------- Rendering ---------- */

  function renderHero() {
    var stats = state.stats;
    var totals = stats.totals;
    var ownerLabel = stats.owner ? '@' + stats.owner : 'Твой аккаунт';

    $('#top-user-name').textContent = stats.owner ? '@' + stats.owner : 'аккаунт';
    $('#hero-user-name').textContent = ownerLabel;
    var heroAvatar = $('#hero-avatar');
    heroAvatar.style.setProperty('--hue', hashHue(stats.owner || 'T'));
    heroAvatar.innerHTML = avatarInner(stats.owner || 'T', false, !!stats.owner);

    $('#hero-lead').innerHTML =
      'За год — <b>' + fmt(totals.ownMessages) + '</b> ' + ownUnit(totals.ownMessages) +
      ' в <b>' + fmt(totals.activeChats) + '</b> ' + plural(totals.activeChats, 'чате', 'чатах', 'чатах') +
      ', <b>' + fmt(totals.comments) + '</b> ' + plural(totals.comments, 'комментарий', 'комментария', 'комментариев') +
      ' и <b>' + fmt(totals.activeDays) + '</b> ' + daysUnit(totals.activeDays) +
      ' с перепиской. Самое интересное — ниже.';

    var cards = [
      { value: fmt(totals.ownMessages), label: 'твоих сообщений' },
      { value: fmt(totals.activeChats), label: 'активных чатов' },
      { value: fmt(totals.comments), label: 'комментариев' },
      { value: fmt(totals.activeDays), label: 'дней с сообщениями' }
    ];
    $('#hero-stats').innerHTML = cards.map(function (card) {
      return '<div class="hstat"><div class="hstat-val">' + esc(card.value) + '</div><div class="hstat-label">' + esc(card.label) + '</div></div>';
    }).join('');

    $('#hero-note').textContent = totals.allMessages
      ? 'Всего в чатах — ' + fmt(totals.allMessages) + ' ' + messageUnit(totals.allMessages)
      : '';
  }

  function rankRow(opts) {
    var pct = opts.value > 0 && opts.max > 0 ? Math.max(2, clampPct(opts.value / opts.max * 100)) : 0;
    var first = opts.rank === 1;
    var clickable = !!opts.chatId;
    var attrs = clickable
      ? ' role="button" tabindex="0" data-chat-id="' + esc(opts.chatId) + '" aria-label="Открыть статистику: ' + esc(opts.name) + '"'
      : '';
    return '<li class="rank-item' + (first ? ' is-first' : '') + (clickable ? ' is-clickable' : '') + '"' + attrs + '>' +
      '<span class="rank-num">' + String(opts.rank).padStart(2, '0') + '</span>' +
      avatarHTML(opts.name, opts.group, '', opts.account) +
      '<div class="rank-main">' +
        '<div class="rank-row">' +
          '<div class="rank-name">' + esc(opts.name) + (opts.group ? ' <span class="tag-group">групповой</span>' : '') + '</div>' +
          '<div class="rank-value">' + fmt(opts.value) + ' <small>' + esc(opts.unit) + '</small></div>' +
        '</div>' +
        '<div class="bar"><i style="--w:' + pct.toFixed(1) + '%"></i></div>' +
        '<div class="rank-note">' + opts.note + '</div>' +
      '</div>' +
    '</li>';
  }

  function emptyListItem() {
    return '<li class="empty-state">' + esc(NO_DATA_TEXT) + '</li>';
  }

  function renderLists() {
    var stats = state.stats;

    var topMy = stats.myRanking.slice(0, 5);
    var maxMy = topMy.length ? Math.max(topMy[0].my, 1) : 1;
    $('#list-my').innerHTML = topMy.length ? topMy.map(function (chat, index) {
      return rankRow({
        rank: index + 1,
        chatId: chat.id,
        name: chat.name,
        group: chat.group,
        account: isAccountName(chat.name, chat.group),
        value: chat.my,
        unit: ownUnit(chat.my),
        max: maxMy,
        note: 'всего в чате — <b>' + fmt(chat.total) + '</b> · собеседник — <b>' + fmt(chat.other) + '</b>'
      });
    }).join('') : emptyListItem();

    var topTotal = stats.totalRanking.slice(0, 5);
    var maxTotal = topTotal.length ? Math.max(topTotal[0].total, 1) : 1;
    $('#list-total').innerHTML = topTotal.length ? topTotal.map(function (chat, index) {
      return rankRow({
        rank: index + 1,
        chatId: chat.id,
        name: chat.name,
        group: chat.group,
        account: isAccountName(chat.name, chat.group),
        value: chat.total,
        unit: messageUnit(chat.total),
        max: maxTotal,
        note: 'ты — <b>' + fmt(chat.my) + '</b> · собеседник — <b>' + fmt(chat.other) + '</b>'
      });
    }).join('') : emptyListItem();

    var topOther = stats.otherRanking.slice(0, 5);
    var maxOther = topOther.length ? Math.max(topOther[0].other, 1) : 1;
    $('#list-other').innerHTML = topOther.length ? topOther.map(function (chat, index) {
      return rankRow({
        rank: index + 1,
        chatId: chat.id,
        name: chat.name,
        group: chat.group,
        account: isAccountName(chat.name, chat.group),
        value: chat.other,
        unit: otherUnit(chat.other),
        max: maxOther,
        note: diffText(chat)
      });
    }).join('') : emptyListItem();

    var topStreak = stats.streaksRanking.slice(0, 5);
    var maxStreak = topStreak.length ? Math.max(topStreak[0].len, 1) : 1;
    $('#list-streak').innerHTML = topStreak.length ? topStreak.map(function (streak, index) {
      return rankRow({
        rank: index + 1,
        chatId: streak.id,
        name: streak.name,
        group: false,
        account: isAccountName(streak.name, false),
        value: streak.len,
        unit: daysUnit(streak.len) + ' подряд',
        max: maxStreak,
        note: streakNote(streak)
      });
    }).join('') : emptyListItem();

    var topDays = stats.topDays;
    var maxDay = topDays.length ? Math.max(topDays[0].count, 1) : 1;
    $('#list-days').innerHTML = topDays.length ? topDays.map(function (day, index) {
      var note = '';
      if (day.breakdown.length) {
        note = 'больше всего — ' + esc(day.breakdown[0].name) + ' (' + fmt(day.breakdown[0].count) + ')';
      }
      return rankRow({
        rank: index + 1,
        name: fmtDate(day.date, 'long'),
        group: false,
        account: false,
        value: day.count,
        unit: messageUnit(day.count),
        max: maxDay,
        note: note
      });
    }).join('') : emptyListItem();

    setDetailButton('my', fmt(stats.myRanking.length) + ' ' + chatUnit(stats.myRanking.length));
    setDetailButton('total', fmt(stats.totalRanking.length) + ' ' + chatUnit(stats.totalRanking.length));
    setDetailButton('other', fmt(stats.otherRanking.length) + ' ' + chatUnit(stats.otherRanking.length));
    setDetailButton('streak', fmt(stats.streaksRanking.length) + ' ' + chatUnit(stats.streaksRanking.length));
    setDetailButton('days', fmt(topDays.length) + ' ' + daysUnit(topDays.length));
  }

  function heatLevel(count, max) {
    if (!count) return 0;
    if (max <= 1) return 4;
    var ratio = count / max;
    if (ratio > 0.6) return 4;
    if (ratio > 0.3) return 3;
    if (ratio > 0.12) return 2;
    return 1;
  }

  function renderRhythm() {
    var stats = state.stats;
    var rhythm = stats.rhythm;
    if (!rhythm) return;

    var year = stats.year || TikTokStats.YEAR || 2026;
    var maxCount = rhythm.maxDay ? rhythm.maxDay.count : 0;
    var monthHtml = '';
    for (var m = 0; m < 12; m++) {
      var daysInMonth = new Date(Date.UTC(year, m + 1, 0)).getUTCDate();
      var firstDow = (new Date(Date.UTC(year, m, 1)).getUTCDay() + 6) % 7;
      var cells = [];
      var monthActive = 0;
      for (var b = 0; b < firstDow; b++) {
        cells.push('<i class="heat-cell is-blank" aria-hidden="true"></i>');
      }
      for (var day = 1; day <= daysInMonth; day++) {
        var iso = year + '-' + String(m + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
        var count = rhythm.days[iso] || 0;
        if (count) monthActive++;
        var label = fmtDate(iso, 'long') + ' — ' + (count ? fmt(count) + ' ' + messageUnit(count) : 'нет сообщений');
        cells.push('<i class="heat-cell h' + heatLevel(count, maxCount) + '" title="' + esc(label) + '" aria-label="' + esc(label) + '"></i>');
      }
      while (cells.length % 7) {
        cells.push('<i class="heat-cell is-blank" aria-hidden="true"></i>');
      }
      monthHtml += '<section class="month-cal" aria-label="' + esc(MONTHS_NOM[m] + ' ' + year) + '">' +
        '<div class="month-cal-head">' +
          '<span class="month-cal-name">' + esc(MONTHS_NOM[m]) + '</span>' +
          '<span class="month-cal-count">' + fmt(monthActive) + ' ' + plural(monthActive, 'день', 'дня', 'дней') + '</span>' +
        '</div>' +
        '<div class="month-cal-weekdays" aria-hidden="true">' + WEEKDAYS_SHORT.map(function (d) { return '<span>' + d + '</span>'; }).join('') + '</div>' +
        '<div class="month-cal-grid">' + cells.join('') + '</div>' +
      '</section>';
    }
    $('#heat-months').innerHTML = monthHtml;

    var activeDays = Object.keys(rhythm.days).length;
    var summary = fmt(activeDays) + ' ' + plural(activeDays, 'день', 'дня', 'дней') + ' с сообщениями';
    if (rhythm.maxDay) {
      summary += ' · пик — ' + fmtDate(rhythm.maxDay.date, 'long') + ' (' + fmt(rhythm.maxDay.count) + ' ' + messageUnit(rhythm.maxDay.count) + ')';
    }
    $('#rhythm-summary').textContent = summary;

    var topHour = rhythm.topHour;
    if (topHour) {
      var h = topHour.hour;
      var next = (h + 1) % 24;
      var range = String(h).padStart(2, '0') + ':00–' + String(next).padStart(2, '0') + ':00';
      $('#rhythm-top-hour').textContent = range;
      $('#rhythm-top-hour-sub').textContent = fmt(topHour.count) + ' ' + messageUnit(topHour.count) +
        (stats.totals.ownMessages ? ' · ' + fmtPct(topHour.count / stats.totals.ownMessages * 100) + ' от всех твоих сообщений' : '');
    } else {
      $('#rhythm-top-hour').textContent = '—';
      $('#rhythm-top-hour-sub').textContent = 'Сообщений за 2026 год пока нет';
    }

    var hours = rhythm.hours || [];
    var maxHour = Math.max.apply(null, hours.concat([1]));
    var hourBars = [];
    for (var hh = 0; hh < 24; hh++) {
      var c = hours[hh] || 0;
      var height = c ? Math.max(3, Math.round(c / maxHour * 100)) : 0;
      var tip = String(hh).padStart(2, '0') + ':00–' + String((hh + 1) % 24).padStart(2, '0') + ':00 — ' + (c ? fmt(c) + ' ' + messageUnit(c) : 'нет сообщений');
      hourBars.push('<div class="hour-col' + (topHour && hh === topHour.hour ? ' is-top' : '') + '" title="' + esc(tip) + '"><i style="height:' + height + '%"></i></div>');
    }
    $('#hours-chart').innerHTML = hourBars.join('');
  }

  function recordMeta(key) {
    var meta = {
      longestOwn: { title: 'Самое длинное твоё сообщение', unitOne: 'символ', unitFew: 'символа', unitMany: 'символов', unitText: 'символов' },
      longestOther: { title: 'Самое длинное сообщение собеседника', unitOne: 'символ', unitFew: 'символа', unitMany: 'символов', unitText: 'символов' },
      maxEmojiOwn: { title: 'Рекорд по эмодзи', unitOne: 'эмодзи', unitFew: 'эмодзи', unitMany: 'эмодзи', unitText: 'эмодзи' },
      latest: { title: 'Самое позднее время суток', unitOne: 'время', unitFew: 'времени', unitMany: 'времени', unitText: 'время суток' }
    };
    return meta[key] || { title: 'Рекорд переписки', unitOne: 'раз', unitFew: 'раза', unitMany: 'раз', unitText: '' };
  }

  function renderRecords() {
    var records = state.stats.records || [];
    var grid = $('#records-grid');
    if (!grid) return;
    if (!records.length) {
      grid.innerHTML = '<div class="record-empty">' + esc(NO_DATA_TEXT) + '</div>';
      return;
    }
    grid.innerHTML = records.map(function (record, index) {
      var meta = recordMeta(record.key);
      var valueText = record.key === 'latest' ? String(record.value) : fmt(record.value);
      var unitText = record.key === 'latest' ? 'время суток' : plural(record.value, meta.unitOne, meta.unitFew, meta.unitMany);
      var valueHtml = '<span class="record-big">' + esc(valueText) + '</span> <small>' + esc(unitText) + '</small>';
      return '<article class="record-card">' +
        '<div class="record-card-head">' +
          '<span class="record-label">' + esc(meta.title) + '</span>' +
          '<span class="record-index">' + String(index + 1).padStart(2, '0') + '</span>' +
        '</div>' +
        '<div class="record-value">' + valueHtml + '</div>' +
        '<p class="record-preview">' + esc(truncateText(record.message.content, 180)) + '</p>' +
        '<div class="record-meta">' + esc(record.chatName) + ' · ' + esc(fmtDateTime(record.message.date)) + '</div>' +
        '<button class="btn-details record-btn" type="button" data-detail="record:' + esc(record.key) + '">Подробнее <span class="btn-sub">топ-5 и контекст</span>' + ARROW_RIGHT + '</button>' +
      '</article>';
    }).join('');
  }

  var ACH_ICONS = {
    trophy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a3 3 0 0 0 3 3"/><path d="M17 6h3v2a3 3 0 0 1-3 3"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/></svg>',
    flame: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22c3.5 0 6-2.5 6-6 0-3-2-5-3-8-1 2-2 3-3 3 0-4-1-7-4-9 0 4-2 6-2 10 0 4 2.5 10 6 10Z"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><circle cx="17" cy="9" r="2.5"/><path d="M15 20a5 5 0 0 1 6-4.5"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 5.6a5 5 0 0 0-7.1 0L12 7.3l-1.7-1.7a5 5 0 0 0-7.1 7.1L12 21l8.8-8.3a5 5 0 0 0 0-7.1Z"/></svg>',
    comment: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-8 8H7l-4 3V12a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8Z"/><path d="M8 11h8M8 15h5"/></svg>',
    book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M4 21.5A2.5 2.5 0 0 1 6.5 19H20"/><path d="M8 7h8M8 11h6"/></svg>',
    smile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01M15 9h.01"/></svg>',
    sticker: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 1 1-8-8"/><path d="M12 4a8 8 0 0 1 8 8h-5a3 3 0 0 1-3-3V4Z"/><path d="M9 14.5h.01M14.5 14.5h.01"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m13 2-9 12h7l-1 8 9-12h-7l1-8Z"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>',
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 7 4 4 5-7 5 7 4-4-2 12H5L3 7Z"/><path d="M5 19h14"/></svg>'
  };

  function achievementIcon(key) {
    var iconsByKey = {
      messages: 'trophy',
      days: 'calendar',
      streak: 'flame',
      chats: 'users',
      topChat: 'heart',
      comments: 'comment',
      words: 'book',
      emoji: 'smile',
      stickers: 'sticker',
      peak: 'bolt',
      night: 'moon',
      goodnight: 'moon',
      goodmorning: 'sun',
      bothGreetings: 'heart',
      legend: 'crown'
    };
    return ACH_ICONS[iconsByKey[key] || 'trophy'] || ACH_ICONS.trophy;
  }

  function renderAchievements() {
    var items = state.stats.achievements || [];
    var grid = $('#achievements-grid');
    if (!grid) return;
    var unlocked = items.filter(function (item) { return item.unlocked; }).length;
    var summary = $('#achievements-summary');
    if (summary) {
      summary.textContent = items.length
        ? 'Открыто ' + fmt(unlocked) + ' из ' + fmt(items.length) + ' ' + plural(items.length, 'бейджа', 'бейджей', 'бейджей') + '. Закрытые показывают, сколько осталось до цели.'
        : 'Достижений пока нет';
    }
    grid.innerHTML = items.map(function (item) {
      var progress = Math.max(0, Math.min(100, Number(item.progress) || 0));
      var extra = item.extra ? (item.key === 'topChat' ? 'Чат: ' + item.extra : item.extra) : '';
      return '<article class="ach-card' + (item.unlocked ? ' is-unlocked' : ' is-locked') + '">' +
        '<div class="ach-top">' +
          '<span class="ach-mark">' + achievementIcon(item.key) + '</span>' +
          '<span class="ach-status">' + (item.unlocked ? 'Открыт' : 'Закрыт') + '</span>' +
        '</div>' +
        '<div class="ach-title">' + esc(item.title) + '</div>' +
        '<div class="ach-desc">' + esc(item.desc) + '</div>' +
        (extra ? '<div class="ach-extra">' + esc(extra) + '</div>' : '') +
        '<div class="ach-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(progress) + '" aria-label="Прогресс бейджа ' + esc(item.title) + '"><i style="width:' + progress.toFixed(1) + '%"></i></div>' +
        '<div class="ach-meta"><span>' + fmt(item.value) + ' / ' + fmt(item.target) + '</span><span>' + fmtPct(progress) + '</span></div>' +
      '</article>';
    }).join('');
  }

  function renderConversation() {
    var stats = state.stats;
    var conv = stats.conversation;
    if (!conv) return;
    var starters = conv.starters || {};
    var total = starters.total || 0;

    if (total) {
      var share = Number(starters.ownShare) || 0;
      $('#starter-big').textContent = fmtPct(share);
      $('#starter-sub').textContent = 'Ты — ' + fmt(starters.own) + ' ' + plural(starters.own, 'раз', 'раза', 'раз') +
        ' · собеседник — ' + fmt(starters.other) + ' ' + plural(starters.other, 'раз', 'раза', 'раз') +
        ' · всего ' + fmt(total) + ' ' + plural(total, 'разговор', 'разговора', 'разговоров');
      $('#starter-split-head').innerHTML = '<span>Ты — ' + fmtPct(share) + '</span><span>Собеседник — ' + fmtPct(100 - share) + '</span>';
      $('#starter-split-bar').innerHTML = '<i style="width:' + clampPct(share) + '%"></i>';
    } else {
      $('#starter-big').textContent = '—';
      $('#starter-sub').textContent = 'В личных чатах пока нет сообщений';
      $('#starter-split-head').innerHTML = '';
      $('#starter-split-bar').innerHTML = '';
    }

    var replies = conv.replies || {};
    function replyItem(label, data) {
      var count = data && data.count ? data.count : 0;
      var avg = data ? data.avgSeconds : null;
      return '<div class="reply-item">' +
        '<div class="reply-label">' + esc(label) + '</div>' +
        '<div class="reply-val">' + fmtDuration(avg) + '</div>' +
        '<div class="reply-sub">' + (count ? fmt(count) + ' ' + plural(count, 'ответ', 'ответа', 'ответов') : 'пока нет ответов') + '</div>' +
      '</div>';
    }
    $('#reply-grid').innerHTML = replyItem('Ты отвечаешь', replies.own) + replyItem('Собеседник отвечает', replies.other);
  }

  function renderCommentDetails() {
    var details = state.stats.commentDetails;
    if (!details) return;
    var textCount = details.textCount || 0;

    if (textCount) {
      $('#comment-avg-length').textContent = Number(details.avgLength).toFixed(1).replace('.', ',');
      $('#comment-avg-sub').textContent = 'в среднем ' + Number(details.avgWords).toFixed(1).replace('.', ',') + ' слова · ' +
        fmt(textCount) + ' ' + plural(textCount, 'текстовый комментарий', 'текстовых комментария', 'текстовых комментариев');
    } else {
      $('#comment-avg-length').textContent = '—';
      $('#comment-avg-sub').textContent = 'Текстовых комментариев пока нет';
    }

    var longest = details.longest;
    if (longest) {
      $('#comment-longest-length').textContent = fmt(longest.length);
      $('#comment-longest-sub').textContent = fmtDate(longest.date, 'long') + ' · ' +
        fmt(longest.length) + ' ' + plural(longest.length, 'символ', 'символа', 'символов');
      var chars = Array.from(longest.text);
      $('#comment-longest-text').textContent = chars.length > 240 ? chars.slice(0, 240).join('') + '…' : longest.text;
    } else {
      $('#comment-longest-length').textContent = '—';
      $('#comment-longest-sub').textContent = 'Пока нет текстовых комментариев';
      $('#comment-longest-text').textContent = '';
    }

    $('#comment-authors-sub').textContent = fmt(details.authorCount) + ' ' +
      plural(details.authorCount, 'автор', 'автора', 'авторов') + ' · ' +
      fmt(details.videoCount) + ' ' + plural(details.videoCount, 'видео', 'видео', 'видео');

    function rowList(items, isVideo) {
      if (!items || !items.length) return '';
      return items.map(function (item, index) {
        var primary = '@' + item.author;
        var secondary = isVideo ? 'видео ' + item.videoId : 'автор видео';
        var href = isVideo ? item.url : 'https://www.tiktok.com/@' + item.author;
        return '<a class="cd-row" href="' + esc(href) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="cd-rank">' + String(index + 1).padStart(2, '0') + '</span>' +
          '<span class="cd-main"><span class="cd-name">' + esc(primary) + '</span><span class="cd-meta">' + esc(secondary) + '</span></span>' +
          '<span class="cd-count">' + fmt(item.count) + '</span>' +
        '</a>';
      }).join('');
    }

    $('#comment-authors').innerHTML = rowList(details.topAuthors, false) ||
      '<div class="cd-empty">Нет данных об авторах видео</div>';
    $('#comment-videos').innerHTML = rowList(details.topVideos, true) ||
      '<div class="cd-empty">Нет данных о видео</div>';
  }

  function renderWord() {
    var wordStats = state.stats.favWord;
    var el = $('#word-own');
    el.textContent = wordStats.word;
    setWordSize(el, wordStats.word);
    $('#word-own-count').textContent = fmt(wordStats.count) + ' ' + plural(wordStats.count, 'раз', 'раза', 'раз');
    $('#word-own-meta').textContent = wordStats.total
      ? fmtPct(wordStats.share) + ' от всех слов · ' + fmt(wordStats.total) + ' слов в анализе'
      : 'В сообщениях пока нет слов для анализа';
    $('#word-own-root').textContent = wordStats.root ? 'считали по корню ' + wordStats.root : '';
    setDetailButton('words', 'топ-10 корней');
  }

  function renderComments() {
    var stats = state.stats;
    var comments = stats.comments;
    var wordStats = stats.favCommentWord;

    $('#comments-total-text').textContent = 'За 2026 год — ' + fmt(comments.total) + ' ' + plural(comments.total, 'комментарий', 'комментария', 'комментариев') + '. Фото и стикеры считаются отдельно.';

    var wordEl = $('#word-comment');
    wordEl.textContent = wordStats.word;
    setWordSize(wordEl, wordStats.word);
    $('#word-comment-count').textContent = fmt(wordStats.count) + ' ' + plural(wordStats.count, 'раз', 'раза', 'раз');
    $('#word-comment-meta').textContent = wordStats.total
      ? fmtPct(wordStats.share) + ' от всех слов в комментариях · ' + fmt(wordStats.total) + ' слов в анализе'
      : 'В комментариях пока нет слов для анализа';
    $('#word-comment-root').textContent = wordStats.root ? 'считали по корню ' + wordStats.root : '';
    setDetailButton('comment-words', 'топ-10 корней');

    $('#comment-photo').textContent = fmt(comments.photo);
    $('#comment-photo-note').textContent = comments.photo === 0
      ? (comments.total ? 'ни одного из ' + fmt(comments.total) + ' ' + plural(comments.total, 'комментария', 'комментариев', 'комментариев') : 'комментариев пока нет')
      : 'из ' + fmt(comments.total) + ' ' + plural(comments.total, 'комментария', 'комментариев', 'комментариев');

    $('#comment-sticker').textContent = fmt(comments.sticker);
    $('#comment-sticker-note').textContent = comments.total
      ? 'из ' + fmt(comments.total) + ' ' + plural(comments.total, 'комментария', 'комментариев', 'комментариев')
      : 'комментариев пока нет';

    var dates = comments.topDates || [];
    $('#comment-day-count').textContent = fmt(comments.topDayCount);
    $('#comment-day-label').textContent = plural(comments.topDayCount, 'комментарий', 'комментария', 'комментариев');
    $('#comment-day-date').textContent = dates.length ? fmtDate(dates[0], 'long') : '—';

    if (dates.length > 1) {
      $('#comment-day-extra').textContent = 'Ещё ' + dates.slice(1).map(function (date) { return fmtDate(date, 'long'); }).join(', ') + ' — столько же комментариев';
    } else if (dates.length === 1) {
      $('#comment-day-extra').textContent = 'Единственный пик года';
    } else {
      $('#comment-day-extra').textContent = 'За 2026 год комментариев не было';
    }
  }

  function emojiCard(title, data, emptyText) {
    var top = data.top || [];
    if (!top.length) {
      return '<article class="emoji-card">' +
        '<div class="emoji-card-title">' + esc(title) + '</div>' +
        '<div class="emoji-empty">' + esc(emptyText) + '</div>' +
      '</article>';
    }
    var first = top[0];
    return '<article class="emoji-card">' +
      '<div class="emoji-card-title">' + esc(title) + '</div>' +
      '<div class="emoji-top">' +
        '<span class="emoji-glyph">' + esc(first.emoji) + '</span>' +
        '<div>' +
          '<div class="emoji-top-count">' + fmt(first.count) + ' ' + plural(first.count, 'раз', 'раза', 'раз') + '</div>' +
          '<div class="emoji-card-sub">' + fmt(data.total || 0) + ' ' + plural(data.total || 0, 'эмодзи', 'эмодзи', 'эмодзи') + ' всего</div>' +
        '</div>' +
      '</div>' +
      '<div class="emoji-chips">' + top.map(function (item) {
        return '<span class="emoji-chip"><span class="emoji-chip-glyph">' + esc(item.emoji) + '</span><b>' + fmt(item.count) + '</b></span>';
      }).join('') + '</div>' +
    '</article>';
  }

  function mediaCard(title, data, unitOne, unitFew, unitMany, emptyText) {
    var top = data.top || [];
    if (!top.length) {
      return '<article class="emoji-card">' +
        '<div class="emoji-card-title">' + esc(title) + '</div>' +
        '<div class="emoji-empty">' + esc(emptyText) + '</div>' +
      '</article>';
    }
    return '<article class="emoji-card">' +
      '<div class="emoji-card-title">' + esc(title) + '</div>' +
      '<div class="emoji-card-sub">' + fmt(data.total || 0) + ' ' + plural(data.total || 0, unitOne, unitFew, unitMany) +
        ' · ' + fmt(data.unique || 0) + ' ' + plural(data.unique || 0, 'уникальный', 'уникальных', 'уникальных') + '</div>' +
      '<div class="media-list">' + top.map(function (item) {
        return '<div class="media-item">' +
          '<span class="media-thumb"><span class="media-fallback" aria-hidden="true">✦</span>' +
            '<img src="' + esc(item.url) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">' +
          '</span>' +
          '<span class="media-count">' + fmt(item.count) + '×</span>' +
        '</div>';
      }).join('') + '</div>' +
    '</article>';
  }

  function renderChatMedia() {
    var stats = state.stats;
    var emojis = stats.emojis || { own: {} };
    var chatStickers = stats.chatStickers || { total: 0, unique: 0, top: [] };
    $('#chat-media-grid').innerHTML =
      emojiCard('Эмодзи в твоих сообщениях', emojis.own, 'В сообщениях пока нет эмодзи') +
      mediaCard('Стикеры и гифки в личных чатах', chatStickers, 'стикер', 'стикера', 'стикеров', 'Стикеров пока нет');
  }

  function renderEmojis() {
    var stats = state.stats;
    var emojis = stats.emojis || { comments: {} };
    var stickers = stats.stickers || { total: 0, unique: 0, top: [] };
    $('#emoji-grid').innerHTML =
      emojiCard('Эмодзи в комментариях', emojis.comments, 'В комментариях пока нет эмодзи') +
      mediaCard('Любимые стикеры в комментариях', stickers, 'стикер', 'стикера', 'стикеров', 'Стикеров пока нет');
  }

  /* ---------- Modal ---------- */

  function mRow(opts) {
    var pct = opts.value > 0 && opts.max > 0 ? Math.max(2, clampPct(opts.value / opts.max * 100)) : 0;
    var clickable = !!opts.chatId;
    var attrs = clickable
      ? ' role="button" tabindex="0" data-chat-id="' + esc(opts.chatId) + '" aria-label="Открыть статистику: ' + esc(opts.name) + '"'
      : '';
    return '<div class="m-row' + (clickable ? ' is-clickable' : '') + '"' + attrs + '>' +
      '<span class="m-rank">' + opts.rank + '</span>' +
      avatarHTML(opts.name, opts.group, 'avatar-sm', opts.account) +
      '<div class="m-main">' +
        '<div class="m-name">' + esc(opts.name) + (opts.group ? ' <span class="tag-group">групповой</span>' : '') + '</div>' +
        '<div class="m-bar"><i style="--w:' + pct.toFixed(1) + '%"></i></div>' +
        '<div class="m-sub">' + (opts.sub || '') + '</div>' +
      '</div>' +
      '<div class="m-val">' + fmt(opts.value) + '<small>' + esc(opts.unit) + '</small></div>' +
    '</div>';
  }

  function emptyModal() {
    return '<div class="m-empty">' + esc(NO_DATA_TEXT) + '</div>';
  }

  function buildExportModal() {
    var owner = state.stats && state.stats.owner ? '@' + state.stats.owner : 'аккаунт';
    var html = '<div class="export-modal">' +
      '<p class="export-lead">Сохрани отчёт целиком или распечатай его. PDF получается через окно печати браузера — выбери «Сохранить в PDF».</p>' +
      '<div class="export-options">' +
        '<button class="export-option" type="button" data-export-action="png">' +
          '<span class="export-option-icon" aria-hidden="true">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-4.5-4.5L7 21"/></svg>' +
          '</span>' +
          '<span class="export-option-copy"><span class="export-option-title">Скачать PNG</span><span class="export-option-sub">Длинный скриншот всего отчёта без внешних картинок</span></span>' +
        '</button>' +
        '<button class="export-option" type="button" data-export-action="print">' +
          '<span class="export-option-icon" aria-hidden="true">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 17h12v4H6z"/><path d="M17 13h.01"/></svg>' +
          '</span>' +
          '<span class="export-option-copy"><span class="export-option-title">Печать или PDF</span><span class="export-option-sub">Откроется окно печати браузера</span></span>' +
        '</button>' +
      '</div>' +
      '<div class="export-status" id="export-status" role="status" aria-live="polite"></div>' +
    '</div>';
    return {
      kicker: 'Экспорт отчёта',
      title: 'Сохранить итоги',
      subtitle: owner + ' · 2026 год',
      html: html
    };
  }

  function exportReportPrint() {
    $$('.block').forEach(function (block) { block.classList.add('in'); });
    closeModal();
    window.print();
  }

  function exportReportPng() {
    var status = $('#export-status');
    var button = $('[data-export-action="png"]');
    if (!window.html2canvas) {
      if (status) status.textContent = 'Модуль экспорта не загрузился. Обнови страницу и попробуй снова.';
      return;
    }
    if (button) button.disabled = true;
    if (status) status.textContent = 'Готовлю PNG… Это может занять несколько секунд.';

    var report = $('#report');
    var previousScroll = window.scrollY;
    $$('.block').forEach(function (block) { block.classList.add('in'); });
    window.scrollTo(0, 0);

    var fontsReady = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
    var options = {
      backgroundColor: '#07070b',
      scale: 1,
      useCORS: true,
      allowTaint: false,
      logging: false,
      scrollX: 0,
      scrollY: 0,
      ignoreElements: function (el) { return el.tagName === 'IMG'; }
    };

    fontsReady
      .then(function () {
        return new Promise(function (resolve) {
          requestAnimationFrame(function () { requestAnimationFrame(resolve); });
        });
      })
      .then(function () { return window.html2canvas(report, options); })
      .then(function (canvas) {
        return new Promise(function (resolve, reject) {
          try {
            canvas.toBlob(function (blob) {
              if (blob) resolve(blob);
              else reject(new Error('Пустой файл'));
            }, 'image/png');
          } catch (error) {
            reject(error);
          }
        });
      })
      .then(function (blob) {
        var owner = state.stats && state.stats.owner ? String(state.stats.owner).replace(/[^a-z0-9._-]+/gi, '') : '';
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = 'tiktok-itogi-2026' + (owner ? '-' + owner : '') + '.png';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        if (status) status.textContent = 'PNG готов — файл скачан.';
      })
      .catch(function (error) {
        if (status) status.textContent = 'Не удалось сделать PNG: ' + (error && error.message ? error.message : 'неизвестная ошибка');
      })
      .then(function () {
        if (button) button.disabled = false;
        window.scrollTo(0, previousScroll);
      });
  }

  function buildRecordTopModal(recordKey) {
    var stats = state.stats;
    var items = stats.recordsTop && stats.recordsTop[recordKey] ? stats.recordsTop[recordKey] : [];
    if (!items.length) return null;
    var meta = recordMeta(recordKey);
    var html = '<div class="record-top-list">' + items.map(function (record, index) {
      var valueText = recordKey === 'latest' ? String(record.value) : fmt(record.value);
      var unitText = recordKey === 'latest'
        ? 'время суток'
        : plural(record.value, meta.unitOne, meta.unitFew, meta.unitMany);
      return '<article class="record-top-item">' +
        '<div class="record-top-head">' +
          '<span class="record-top-rank">' + String(index + 1).padStart(2, '0') + '</span>' +
          '<span class="record-top-meta">' + esc(record.chatName) + ' · ' + esc(fmtDateTime(record.message.date)) + '</span>' +
        '</div>' +
        '<div class="record-top-value"><span class="record-big">' + esc(valueText) + '</span> <small>' + esc(unitText) + '</small></div>' +
        '<p class="record-top-preview">' + esc(truncateText(record.message.content, 260)) + '</p>' +
        '<button class="btn-details record-btn" type="button" data-detail="record:' + esc(recordKey) + ':' + index + '">Подробнее <span class="btn-sub">полный текст и контекст</span>' + ARROW_RIGHT + '</button>' +
      '</article>';
    }).join('') + '</div>';
    return {
      kicker: 'Рекорды переписки',
      title: meta.title,
      subtitle: 'Топ-5 · выбери сообщение, чтобы открыть полный текст и контекст',
      html: html
    };
  }

  function buildRecordDetailModal(recordKey, index) {
    var stats = state.stats;
    var items = stats.recordsTop && stats.recordsTop[recordKey] ? stats.recordsTop[recordKey] : [];
    var record = items[index];
    if (!record) return null;

    var meta = recordMeta(recordKey);
    var messages = stats.recordMessages && stats.recordMessages[record.chatId] ? stats.recordMessages[record.chatId] : [];
    state.recordContext = {
      recordKey: recordKey,
      chatId: record.chatId,
      recordIndex: record.message.index,
      loadedBefore: 0,
      loadedAfter: 0,
      contextOpen: false
    };

    var sender = record.message.own ? 'Ты' : '@' + (record.message.from || '');
    var valueDesc = recordKey === 'latest'
      ? 'отправлено в ' + record.value
      : fmt(record.value) + ' ' + plural(record.value, meta.unitOne, meta.unitFew, meta.unitMany);
    var html = '<button class="m-back" type="button" data-detail="record:' + esc(recordKey) + '">← К топ-5</button>' +
      '<div class="record-modal">' +
        '<div class="record-full">' +
          '<div class="record-full-head">' +
            '<span class="record-full-sender">' + esc(sender) + '</span>' +
            '<span class="record-full-date">' + esc(fmtDateTime(record.message.date, true)) + '</span>' +
          '</div>' +
          '<div class="record-full-text">' + esc(record.message.content) + '</div>' +
          '<div class="record-full-foot">' + esc(record.chatName) + ' · ' + esc(meta.title) + ' · ' + esc(valueDesc) + '</div>' +
        '</div>';
    if (messages.length) {
      html += '<div class="record-context">' +
        '<div class="record-context-actions" id="record-context-actions">' +
          '<button class="btn-details" type="button" data-context-load="open">Показать контекст <span class="btn-sub">±20 сообщений</span>' + ARROW_RIGHT + '</button>' +
        '</div>' +
        '<div class="record-context-list" id="record-context-list" hidden></div>' +
      '</div>';
    }
    html += '</div>';

    return {
      kicker: 'Рекорды переписки · Топ-5',
      title: meta.title,
      subtitle: '#' + (index + 1) + ' · ' + record.chatName + ' · ' + fmtDateTime(record.message.date),
      html: html
    };
  }

  function renderRecordContext() {
    var ctx = state.recordContext;
    if (!ctx) return;
    var messages = (state.stats.recordMessages && state.stats.recordMessages[ctx.chatId]) || [];
    var total = messages.length;
    if (!total) return;
    var recordIndex = Math.max(0, Math.min(total - 1, ctx.recordIndex));
    var start = Math.max(0, recordIndex - ctx.loadedBefore);
    var end = Math.min(total - 1, recordIndex + ctx.loadedAfter);

    var actions = $('#record-context-actions');
    if (actions) actions.hidden = true;
    var list = $('#record-context-list');
    if (!list) return;
    list.hidden = false;

    var html = '';
    if (start > 0) {
      var beforeCount = Math.min(20, start);
      html += '<button class="ctx-more ctx-more-before" type="button" data-context-load="before">↑ Загрузить ещё ' +
        fmt(beforeCount) + ' ' + plural(beforeCount, 'сообщение', 'сообщения', 'сообщений') + ' до</button>';
    } else {
      html += '<div class="ctx-edge">Начало переписки</div>';
    }

    for (var i = start; i <= end; i++) {
      var msg = messages[i] || {};
      var own = !!msg.own;
      var isRecord = i === recordIndex;
      var content = msg.content === null || msg.content === undefined ? '' : String(msg.content);
      var sender = own ? 'Ты' : '@' + (msg.from || '');
      var contentHtml;
      if (isRecord && Array.from(content).length > 400) {
        contentHtml = '<div class="ctx-record-note">★ Сообщение-рекордсмен · полный текст выше</div>' +
          '<div class="ctx-text">' + esc(truncateText(content, 240)) + '</div>';
      } else {
        contentHtml = '<div class="ctx-text">' + esc(content || 'Без текста') + '</div>';
      }
      html += '<div class="ctx-msg ' + (own ? 'is-own' : 'is-other') + (isRecord ? ' is-record' : '') + '">' +
        '<div class="ctx-msg-head">' +
          '<span class="ctx-sender">' + esc(sender) + '</span>' +
          '<span class="ctx-time">' + esc(fmtShortDateTime(msg.date)) + '</span>' +
        '</div>' +
        contentHtml +
      '</div>';
    }

    if (end < total - 1) {
      var afterCount = Math.min(20, total - 1 - end);
      html += '<button class="ctx-more ctx-more-after" type="button" data-context-load="after">↓ Загрузить ещё ' +
        fmt(afterCount) + ' ' + plural(afterCount, 'сообщение', 'сообщения', 'сообщений') + ' после</button>';
    } else {
      html += '<div class="ctx-edge">Конец переписки</div>';
    }
    list.innerHTML = html;
  }

  function loadRecordContext(direction) {
    var ctx = state.recordContext;
    if (!ctx) return;
    var messages = (state.stats.recordMessages && state.stats.recordMessages[ctx.chatId]) || [];
    var total = messages.length;
    if (!total) return;
    if (direction === 'open') {
      var recordIndex = Math.max(0, Math.min(total - 1, ctx.recordIndex));
      ctx.recordIndex = recordIndex;
      ctx.contextOpen = true;
      ctx.loadedBefore = Math.min(20, recordIndex);
      ctx.loadedAfter = Math.min(20, total - 1 - recordIndex);
      renderRecordContext();
      return;
    }

    var modalBody = $('#modal-body');
    var oldHeight = modalBody ? modalBody.scrollHeight : 0;
    var oldTop = modalBody ? modalBody.scrollTop : 0;
    if (direction === 'before') {
      ctx.loadedBefore = Math.min(ctx.recordIndex, ctx.loadedBefore + 20);
    } else if (direction === 'after') {
      ctx.loadedAfter = Math.min(total - 1 - ctx.recordIndex, ctx.loadedAfter + 20);
    }
    renderRecordContext();
    if (direction === 'before' && modalBody) {
      modalBody.scrollTop = oldTop + (modalBody.scrollHeight - oldHeight);
    }
  }

  function buildPersonModal(chatId, previousKind) {
    var stats = state.stats;
    var chat = stats.chatDetails ? stats.chatDetails[chatId] : null;
    if (!chat) return null;

    var backHtml = '';
    if (previousKind && previousKind.indexOf('person:') !== 0) {
      backHtml = '<button class="m-back" type="button" data-detail="' + esc(previousKind) + '">← Назад к списку</button>';
    }

    var account = isAccountName(chat.name, chat.group);
    var otherLabel = chat.group ? 'другие' : 'собеседник';
    var myPct = chat.total ? chat.my / chat.total * 100 : 0;
    var otherPct = chat.total ? chat.other / chat.total * 100 : 0;

    var ranks = [];
    if (chat.ranks.my) ranks.push('#' + chat.ranks.my + ' по твоим сообщениям');
    if (chat.ranks.total) ranks.push('#' + chat.ranks.total + ' по общему объёму');
    if (chat.ranks.other) ranks.push('#' + chat.ranks.other + (chat.group ? ' по сообщениям других' : ' по сообщениям собеседника'));
    if (chat.ranks.streak) ranks.push('#' + chat.ranks.streak + ' по длине серии');

    var ranksHtml = ranks.length
      ? '<div class="p-ranks">' + ranks.map(function (text) {
          return '<span class="p-rank">' + esc(text) + '</span>';
        }).join('') + '</div>'
      : '';

    var headHtml = '<div class="p-head">' +
      avatarHTML(chat.name, chat.group, 'avatar-lg', account) +
      ranksHtml +
    '</div>';

    var statsHtml = '<div class="p-stats">' +
      '<div class="p-stat"><div class="p-stat-val">' + fmt(chat.total) + '</div><div class="p-stat-label">сообщений всего</div></div>' +
      '<div class="p-stat"><div class="p-stat-val p-stat-pink">' + fmt(chat.my) + '</div><div class="p-stat-label">твоих</div></div>' +
      '<div class="p-stat"><div class="p-stat-val p-stat-cyan">' + fmt(chat.other) + '</div><div class="p-stat-label">' + (chat.group ? 'других участников' : 'собеседника') + '</div></div>' +
      '<div class="p-stat"><div class="p-stat-val">' + fmt(chat.activeDays) + '</div><div class="p-stat-label">' + plural(chat.activeDays, 'день', 'дня', 'дней') + ' с перепиской</div></div>' +
    '</div>';

    var splitHtml = '<div class="p-split">' +
      '<div class="p-split-head"><span>Ты — ' + esc(fmtPct(myPct)) + '</span><span>' + (chat.group ? 'Другие' : 'Собеседник') + ' — ' + esc(fmtPct(otherPct)) + '</span></div>' +
      '<div class="p-split-bar">' +
        '<i class="p-split-my" style="width:' + myPct.toFixed(1) + '%"></i>' +
        '<i class="p-split-other" style="width:' + otherPct.toFixed(1) + '%"></i>' +
      '</div>' +
    '</div>';

    var factRows = [];
    if (chat.firstDay && chat.lastDay) {
      factRows.push('<li><span>Период в 2026 году</span><b>' + esc(fmtDate(chat.firstDay, 'long')) + ' — ' + esc(fmtDate(chat.lastDay, 'long')) + '</b></li>');
    }
    if (chat.activeDays) {
      var avg = chat.total / chat.activeDays;
      factRows.push('<li><span>В среднем за активный день</span><b>' + fmt(avg) + ' ' + plural(Math.round(avg), 'сообщение', 'сообщения', 'сообщений') + '</b></li>');
    }
    if (chat.streak) {
      var streakEnd = chat.streak.ongoing ? 'н.д.' : fmtDate(chat.streak.end, 'long');
      factRows.push('<li><span>Самая длинная серия</span><b>' + fmt(chat.streak.len) + ' ' + plural(chat.streak.len, 'день', 'дня', 'дней') + ' подряд · ' + esc(fmtDate(chat.streak.start, 'long')) + ' → ' + esc(streakEnd) + '</b></li>');
    }
    if (chat.topDay) {
      factRows.push('<li><span>Пик переписки</span><b>' + esc(fmtDate(chat.topDay.date, 'long')) + ' · ' + fmt(chat.topDay.total) + ' ' + messageUnit(chat.topDay.total) + ' <small>(ты — ' + fmt(chat.topDay.my) + ', ' + esc(otherLabel) + ' — ' + fmt(chat.topDay.other) + ')</small></b></li>');
    }
    var factsHtml = factRows.length ? '<ul class="p-facts">' + factRows.join('') + '</ul>' : '';

    function wordsBlock(title, items) {
      if (!items || !items.length) return '';
      return '<div class="p-word-group">' +
        '<div class="p-section-title">' + esc(title) + '</div>' +
        '<div class="p-words">' + items.map(function (item) {
          return '<span class="p-word">' + esc(item.word) + ' <b>' + fmt(item.count) + '</b></span>';
        }).join('') + '</div>' +
      '</div>';
    }

    function compareWordsBlock(title, items, shared) {
      return '<div class="p-word-group">' +
        '<div class="p-section-title">' + esc(title) + '</div>' +
        '<div class="p-words">' + items.map(function (item) {
          if (shared) {
            return '<span class="p-word p-word-shared">' + esc(item.word) + ' <b>' + fmt(item.my) + ' / ' + fmt(item.other) + '</b></span>';
          }
          return '<span class="p-word">' + esc(item.word) + ' <b>' + fmt(item.count) + '</b></span>';
        }).join('') + '</div>' +
      '</div>';
    }

    var compare = chat.wordCompare || {};
    var compareHtml = '';
    if (compare.myTotal || compare.otherTotal) {
      compareHtml = '<div class="p-compare">' +
        '<div class="p-section-title">Сравнение словарей</div>' +
        '<div class="p-compare-grid">' +
          '<div class="p-compare-stat p-compare-main"><b>' + fmtPct(compare.similarity) + '</b><span>совпадение словаря</span></div>' +
          '<div class="p-compare-stat"><b>' + fmt(compare.shared) + '</b><span>общих ' + plural(compare.shared, 'слово', 'слова', 'слов') + '</span></div>' +
          '<div class="p-compare-stat"><b>' + fmt(compare.onlyMy) + '</b><span>только твоих</span></div>' +
          '<div class="p-compare-stat"><b>' + fmt(compare.onlyOther) + '</b><span>только ' + (chat.group ? 'других' : 'его') + '</span></div>' +
        '</div>' +
        '<div class="p-compare-note">Доля общих уникальных слов от всего словаря пары: ' +
          fmt(compare.myTotal) + ' твоих слов · ' + fmt(compare.otherTotal) + ' ' + (chat.group ? 'слов других' : 'слов собеседника') + '.</div>' +
        (compare.topShared && compare.topShared.length ? compareWordsBlock(chat.group ? 'Общие слова (ты / другие)' : 'Общие слова (ты / он)', compare.topShared, true) : '') +
        (compare.topOnlyMy && compare.topOnlyMy.length ? compareWordsBlock('Только твои слова', compare.topOnlyMy, false) : '') +
        (compare.topOnlyOther && compare.topOnlyOther.length ? compareWordsBlock(chat.group ? 'Только слова других' : 'Только его слова', compare.topOnlyOther, false) : '') +
      '</div>';
    }

    var wordStats = chat.words || {};
    var wordsHtml = wordsBlock('Твои частые слова', wordStats.my) +
      wordsBlock(chat.group ? 'Частые слова других участников' : 'Его частые слова', wordStats.other) +
      wordsBlock(chat.group ? 'Твои + другие' : 'Твои + его', wordStats.combined);

    return {
      kicker: chat.group ? 'Групповой чат' : 'Статистика с собеседником',
      title: chat.name,
      subtitle: chat.group ? 'Групповой чат · 2026 год' : 'Личный чат · 2026 год',
      html: backHtml + headHtml + statsHtml + splitHtml + factsHtml + compareHtml + wordsHtml
    };
  }

  function buildModal(kind, previousKind) {
    var stats = state.stats;

    if (kind === 'export') {
      return buildExportModal();
    }

    if (kind.indexOf('record:') === 0) {
      var recordParts = kind.slice(7).split(':');
      if (recordParts.length > 1) {
        return buildRecordDetailModal(recordParts[0], Number(recordParts[1]));
      }
      return buildRecordTopModal(recordParts[0]);
    }

    if (kind.indexOf('person:') === 0) {
      return buildPersonModal(kind.slice(7), previousKind);
    }

    if (kind === 'my') {
      var myRows = stats.myRanking;
      var myMax = myRows.length ? Math.max(myRows[0].my, 1) : 1;
      return {
        kicker: 'Глава 1 · Твои сообщения',
        title: 'Все чаты по твоим сообщениям',
        subtitle: fmt(stats.totals.ownMessages) + ' ' + plural(stats.totals.ownMessages, 'сообщение', 'сообщения', 'сообщений') + ' в ' + fmt(myRows.length) + ' ' + plural(myRows.length, 'чате', 'чатах', 'чатах') + ' · 2026 год',
        html: myRows.length ? myRows.map(function (chat, index) {
          return mRow({
            rank: index + 1,
            chatId: chat.id,
            name: chat.name,
            group: chat.group,
            account: isAccountName(chat.name, chat.group),
            value: chat.my,
            unit: ownUnit(chat.my),
            max: myMax,
            sub: 'всего в чате — ' + fmt(chat.total) + ' · собеседник — ' + fmt(chat.other)
          });
        }).join('') : emptyModal()
      };
    }

    if (kind === 'total') {
      var totalRows = stats.totalRanking;
      var totalMax = totalRows.length ? Math.max(totalRows[0].total, 1) : 1;
      return {
        kicker: 'Глава 1 · Общий объём',
        title: 'Все чаты по общему количеству сообщений',
        subtitle: 'Твои и входящие сообщения за 2026 год · всего ' + fmt(stats.totals.allMessages) + ' ' + messageUnit(stats.totals.allMessages),
        html: totalRows.length ? totalRows.map(function (chat, index) {
          return mRow({
            rank: index + 1,
            chatId: chat.id,
            name: chat.name,
            group: chat.group,
            account: isAccountName(chat.name, chat.group),
            value: chat.total,
            unit: messageUnit(chat.total),
            max: totalMax,
            sub: 'ты — ' + fmt(chat.my) + ' · собеседник — ' + fmt(chat.other)
          });
        }).join('') : emptyModal()
      };
    }

    if (kind === 'other') {
      var otherRows = stats.otherRanking;
      var otherMax = otherRows.length ? Math.max(otherRows[0].other, 1) : 1;
      return {
        kicker: 'Глава 1 · Инициатива собеседника',
        title: 'Все чаты по сообщениям собеседника',
        subtitle: 'Сообщения второй стороны за 2026 год · разница с твоими сообщениями в том же чате',
        html: otherRows.length ? otherRows.map(function (chat, index) {
          return mRow({
            rank: index + 1,
            chatId: chat.id,
            name: chat.name,
            group: chat.group,
            account: isAccountName(chat.name, chat.group),
            value: chat.other,
            unit: otherUnit(chat.other),
            max: otherMax,
            sub: diffText(chat)
          });
        }).join('') : emptyModal()
      };
    }

    if (kind === 'streak') {
      var streakRows = stats.streaksRanking;
      var streakMax = streakRows.length ? Math.max(streakRows[0].len, 1) : 1;
      return {
        kicker: 'Глава 1 · Серии',
        title: 'Все серии переписки',
        subtitle: 'Дни подряд с хотя бы одним сообщением в личном чате · «н.д.» — серия идёт до сих пор · ' + fmt(streakRows.length) + ' ' + chatUnit(streakRows.length),
        html: streakRows.length ? streakRows.map(function (streak, index) {
          return mRow({
            rank: index + 1,
            chatId: streak.id,
            name: streak.name,
            group: false,
            account: isAccountName(streak.name, false),
            value: streak.len,
            unit: daysUnit(streak.len) + ' подряд',
            max: streakMax,
            sub: streakNote(streak)
          });
        }).join('') : emptyModal()
      };
    }

    if (kind === 'words' || kind === 'comment-words') {
      var isComments = kind === 'comment-words';
      var wordStats = isComments ? stats.favCommentWord : stats.favWord;
      var top = wordStats.top || [];
      var maxWord = top.length ? Math.max(top[0].count, 1) : 1;
      var wordRows = top.map(function (item, index) {
        var variants = item.variants || [];
        var variantsHtml = variants.length
          ? '<div class="m-word-variants">' + variants.map(function (variant) {
              return '<span class="m-word-variant">' +
                '<span class="m-word-variant-name">' + esc(variant.word) + '</span>' +
                '<span class="m-word-variant-count">' + fmt(variant.count) + '</span>' +
              '</span>';
            }).join('') + '</div>'
          : '';
        var rowSub = wordStats.total
          ? fmtPct(item.count / wordStats.total * 100) +
            (isComments ? ' от всех слов в комментариях' : ' от всех слов') +
            ' · корень «' + esc(item.root) + '» · ' + variants.length + ' ' + plural(variants.length, 'вариация', 'вариации', 'вариаций')
          : '';
        var row = mRow({
          rank: index + 1,
          name: item.word,
          group: false,
          account: false,
          value: item.count,
          unit: plural(item.count, 'раз', 'раза', 'раз'),
          max: maxWord,
          sub: rowSub
        });

        var commentsHtml = '';
        if (isComments) {
          var comments = item.comments || [];
          if (comments.length) {
            var listId = 'word-comments-' + index;
            var commentItems = comments.map(function (comment) {
              return '<div class="m-comment">' +
                '<div class="m-comment-date">' + esc(fmtDate(comment.date, 'long')) + '</div>' +
                '<div class="m-comment-text">' + esc(comment.text) + '</div>' +
              '</div>';
            }).join('');
            commentsHtml = '<button class="m-word-toggle" type="button" data-word="' + esc(item.root) + '" aria-expanded="false" aria-controls="' + listId + '">' +
                '<span class="m-word-toggle-label">Показать комментарии с корнем «' + esc(item.root) + '»</span>' +
                '<span class="m-word-toggle-count">' + fmt(comments.length) + ' ' + plural(comments.length, 'комментарий', 'комментария', 'комментариев') + '</span>' +
              '</button>' +
              '<div class="m-comment-list" id="' + listId + '" hidden>' + commentItems + '</div>';
          }
        }

        return '<div class="m-word-block">' + row + variantsHtml + commentsHtml + '</div>';
      }).join('');
      return {
        kicker: isComments ? 'Глава 2 · Комментарии' : 'Глава 1 · Слова',
        title: isComments ? 'Топ-10 корней в комментариях' : 'Топ-10 твоих корней',
        subtitle: wordStats.total
          ? (isComments ? 'Нажми на строку, чтобы открыть все комментарии с этим корнем · ' : '') + 'Рядом с каждым корнем — самый частый вариант и количества всех вариаций · ' + fmt(wordStats.total) + ' слов в анализе · 2026 год'
          : 'Слов для анализа пока нет',
        html: top.length ? wordRows : emptyModal()
      };
    }

    if (kind === 'days') {
      var dayRows = stats.topDays;
      var daysHtml = dayRows.length ? dayRows.map(function (day, index) {
        var dayMax = day.breakdown.length ? Math.max(day.breakdown[0].count, 1) : 1;
        var breakdownHtml = day.breakdown.length ? day.breakdown.map(function (part, partIndex) {
          return mRow({
            rank: partIndex + 1,
            chatId: part.id,
            name: part.name,
            group: part.group,
            account: isAccountName(part.name, part.group),
            value: part.count,
            unit: messageUnit(part.count),
            max: dayMax,
            sub: ''
          });
        }).join('') : '<div class="m-empty">В этот день не было сообщений</div>';

        return '<section class="m-day">' +
          '<div class="m-day-head">' +
            '<div>' +
              '<div class="m-day-date">' + esc(fmtDate(day.date, 'long')) + '</div>' +
              '<div class="m-day-sub">' + fmt(day.count) + ' ' + messageUnit(day.count) + ' · ' + fmt(day.breakdown.length) + ' ' + chatUnit(day.breakdown.length) + '</div>' +
            '</div>' +
            '<span class="m-day-badge">День ' + (index + 1) + '</span>' +
          '</div>' +
          '<div class="m-day-list">' + breakdownHtml + '</div>' +
        '</section>';
      }).join('') : emptyModal();

      return {
        kicker: 'Глава 1 · Пиковые дни',
        title: 'Пиковые дни по чатам',
        subtitle: 'Твои сообщения в 5 самых активных дней — по чатам, от большего к меньшему',
        html: daysHtml
      };
    }

    return null;
  }

  function openModal(kind) {
    if (!state.stats) return;
    var previousKind = state.modalKind;
    var content = buildModal(kind, previousKind);
    if (!content) return;

    var modal = $('#modal');
    if (modal.hidden) state.lastFocus = document.activeElement;
    state.modalKind = kind;
    $('#modal-kicker').textContent = content.kicker;
    $('#modal-title').textContent = content.title;
    $('#modal-subtitle').textContent = content.subtitle;
    $('#modal-body').innerHTML = content.html;
    $('#modal-body').scrollTop = 0;
    var modalPanel = $('.modal-panel', modal);
    if (modalPanel) modalPanel.classList.toggle('is-record', kind.indexOf('record:') === 0);
    modal.hidden = false;
    document.body.classList.add('modal-open');
    $('#modal-close').focus();
  }

  function closeModal() {
    var modal = $('#modal');
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove('modal-open');
    state.modalKind = null;
    state.recordContext = null;
    if (state.lastFocus && typeof state.lastFocus.focus === 'function') {
      state.lastFocus.focus();
    }
    state.lastFocus = null;
  }

  /* ---------- Archive loading ---------- */

  function isTikTokData(data) {
    return !!data && typeof data === 'object' && (!!data['Direct Message'] || !!data['Comment']);
  }

  function nextPaint() {
    return new Promise(function (resolve) {
      requestAnimationFrame(function () {
        setTimeout(resolve, 30);
      });
    });
  }

  function showLoading(text) {
    $('#loading-text').textContent = text;
    $('#loading-view').hidden = false;
  }

  function hideLoading() {
    $('#loading-view').hidden = true;
  }

  function showError(message) {
    hideLoading();
    $('#upload-view').hidden = false;
    $('#report').hidden = true;
    var box = $('#error-box');
    box.textContent = message;
    box.hidden = false;
  }

  function hideError() {
    $('#error-box').hidden = true;
  }

  function readZip(buffer, depth) {
    if (depth > 4) {
      return Promise.reject(new Error('Слишком много вложенных архивов.'));
    }
    return JSZip.loadAsync(buffer).catch(function () {
      throw new Error('Не удалось открыть ZIP-архив. Убедись, что это архив из TikTok.');
    }).then(function (zip) {
      var entries = Object.keys(zip.files).map(function (name) { return zip.files[name]; }).filter(function (entry) { return !entry.dir; });
      var jsonEntries = entries.filter(function (entry) { return /\.json$/i.test(entry.name); });
      jsonEntries.sort(function (a, b) {
        var aPreferred = /(^|\/)user_data_tiktok\.json$/i.test(a.name) ? 0 : 1;
        var bPreferred = /(^|\/)user_data_tiktok\.json$/i.test(b.name) ? 0 : 1;
        return aPreferred - bPreferred;
      });

      var chain = Promise.resolve(null);
      jsonEntries.forEach(function (entry) {
        chain = chain.then(function (found) {
          if (found) return found;
          return entry.async('string').then(function (text) {
            if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
            var data;
            try { data = JSON.parse(text); } catch (err) { return null; }
            return isTikTokData(data) ? data : null;
          }).catch(function () { return null; });
        });
      });

      return chain.then(function (found) {
        if (found) return found;
        var zipEntries = entries.filter(function (entry) { return /\.zip$/i.test(entry.name); });
        var nestedChain = Promise.resolve(null);
        zipEntries.forEach(function (entry) {
          nestedChain = nestedChain.then(function (nestedFound) {
            if (nestedFound) return nestedFound;
            return entry.async('arraybuffer').then(function (nestedBuffer) {
              return readZip(nestedBuffer, depth + 1);
            }).catch(function (err) {
              if (depth >= 4) throw err;
              return null;
            });
          });
        });
        return nestedChain.then(function (nestedFound) {
          if (nestedFound) return nestedFound;
          throw new Error('В архиве не найден user_data_tiktok.json с сообщениями и комментариями.');
        });
      });
    });
  }

  function extractTikTokData(buffer, name) {
    var lower = String(name || '').toLowerCase();
    if (lower.endsWith('.json')) {
      var text = new TextDecoder('utf-8').decode(buffer);
      if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
      var data;
      try { data = JSON.parse(text); } catch (err) {
        return Promise.reject(new Error('Не удалось прочитать JSON-файл.'));
      }
      if (isTikTokData(data)) return Promise.resolve(data);
      return Promise.reject(new Error('В этом JSON нет данных TikTok.'));
    }
    if (typeof JSZip === 'undefined') {
      return Promise.reject(new Error('Не загрузилась библиотека для чтения ZIP-архивов.'));
    }
    return readZip(buffer, 0);
  }

  function setupReveal() {
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    var blocks = $$('.block');
    if (!('IntersectionObserver' in window)) {
      blocks.forEach(function (block) { block.classList.add('in'); });
      return;
    }
    state.observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in');
          state.observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.1, rootMargin: '0px 0px -6% 0px' });
    blocks.forEach(function (block) { state.observer.observe(block); });
  }

  function renderReport(stats) {
    state.stats = stats;
    renderHero();
    renderLists();
    renderRhythm();
    renderRecords();
    renderAchievements();
    renderConversation();
    renderWord();
    renderComments();
    renderChatMedia();
    renderEmojis();
    renderCommentDetails();
    $('#upload-view').hidden = true;
    hideLoading();
    $('#report').hidden = false;
    window.scrollTo({ top: 0, behavior: 'auto' });
    setupReveal();
  }

  function handleBuffer(buffer, name) {
    var token = ++state.loadToken;
    hideError();
    showLoading('Распаковываю архив…');
    return nextPaint().then(function () {
      return extractTikTokData(buffer, name);
    }).then(function (data) {
      if (token !== state.loadToken) return null;
      $('#loading-text').textContent = 'Считаю сообщения и комментарии…';
      return nextPaint().then(function () {
        if (token !== state.loadToken) return null;
        var stats = computeStats(data);
        $('#loading-text').textContent = 'Собираю итоги…';
        return nextPaint().then(function () {
          if (token !== state.loadToken) return null;
          renderReport(stats);
        });
      });
    }).catch(function (error) {
      if (token !== state.loadToken) return;
      showError(error && error.message ? error.message : 'Не получилось прочитать архив.');
    });
  }

  function loadFile(file) {
    hideError();
    file.arrayBuffer().then(function (buffer) {
      return handleBuffer(buffer, file.name || '');
    }).catch(function () {
      showError('Не удалось прочитать файл. Попробуй выбрать его ещё раз.');
    });
  }

  function resetView() {
    closeModal();
    state.stats = null;
    state.loadToken++;
    $('#report').hidden = true;
    $('#loading-view').hidden = true;
    $('#upload-view').hidden = false;
    $('#error-box').hidden = true;
    $('#file-input').value = '';
    document.body.classList.remove('modal-open');
    if (state.observer) {
      state.observer.disconnect();
      state.observer = null;
    }
    $$('.block').forEach(function (block) { block.classList.remove('in'); });
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function tryAutoLoad() {
    if (!/^https?:$/.test(location.protocol)) return;
    fetch(ARCHIVE_NAME, { cache: 'no-store' }).then(function (response) {
      if (!response.ok) return null;
      var contentType = response.headers.get('content-type') || '';
      if (!/zip|octet-stream|json/i.test(contentType)) return null;
      return response.arrayBuffer();
    }).then(function (buffer) {
      if (!buffer || buffer.byteLength < 1000) return;
      return handleBuffer(buffer, ARCHIVE_NAME);
    }).catch(function () {
      // Автозагрузка не удалась — пользователь выберет файл вручную.
    });
  }

  /* ---------- Events ---------- */

  function bindEvents() {
    var fileInput = $('#file-input');
    var dropzone = $('#dropzone');

    $('#pick-btn').addEventListener('click', function () {
      fileInput.click();
    });

    fileInput.addEventListener('change', function () {
      var file = fileInput.files && fileInput.files[0];
      if (file) loadFile(file);
    });

    dropzone.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        fileInput.click();
      }
    });

    ['dragenter', 'dragover'].forEach(function (eventName) {
      dropzone.addEventListener(eventName, function (event) {
        event.preventDefault();
        event.stopPropagation();
        dropzone.classList.add('is-over');
      });
    });

    ['dragleave', 'dragend', 'drop'].forEach(function (eventName) {
      dropzone.addEventListener(eventName, function (event) {
        event.preventDefault();
        event.stopPropagation();
        dropzone.classList.remove('is-over');
      });
    });

    dropzone.addEventListener('drop', function (event) {
      var transfer = event.dataTransfer;
      var file = transfer && transfer.files && transfer.files[0];
      if (file) loadFile(file);
    });

    window.addEventListener('dragover', function (event) { event.preventDefault(); });
    window.addEventListener('drop', function (event) { event.preventDefault(); });

    document.addEventListener('click', function (event) {
      if (!(event.target instanceof Element)) return;
      var detailBtn = event.target.closest('[data-detail]');
      if (detailBtn) {
        openModal(detailBtn.getAttribute('data-detail'));
        return;
      }
      var exportOpen = event.target.closest('[data-export-open]');
      if (exportOpen) {
        openModal('export');
        return;
      }
      var exportAction = event.target.closest('[data-export-action]');
      if (exportAction) {
        var action = exportAction.getAttribute('data-export-action');
        if (action === 'png') exportReportPng();
        else if (action === 'print') exportReportPrint();
        return;
      }
      var contextBtn = event.target.closest('[data-context-load]');
      if (contextBtn) {
        loadRecordContext(contextBtn.getAttribute('data-context-load'));
        return;
      }
      var chatHit = event.target.closest('[data-chat-id]');
      if (chatHit) {
        openModal('person:' + chatHit.getAttribute('data-chat-id'));
        return;
      }
      var wordToggle = event.target.closest('.m-word-toggle');
      if (wordToggle) {
        var block = wordToggle.closest('.m-word-block');
        var list = block ? block.querySelector('.m-comment-list') : null;
        if (list) {
          var expanded = wordToggle.getAttribute('aria-expanded') === 'true';
          wordToggle.setAttribute('aria-expanded', expanded ? 'false' : 'true');
          list.hidden = expanded;
          var label = wordToggle.querySelector('.m-word-toggle-label');
          if (label) {
            var word = wordToggle.getAttribute('data-word') || '';
            label.textContent = (expanded ? 'Показать комментарии' : 'Скрыть комментарии') + (word ? ' с корнем «' + word + '»' : '');
          }
        }
        return;
      }
      var closeBtn = event.target.closest('[data-close]');
      if (closeBtn) {
        closeModal();
        return;
      }
      var resetBtn = event.target.closest('[data-reset]');
      if (resetBtn) {
        resetView();
      }
    });

    document.addEventListener('keydown', function (event) {
      if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element) {
        var chatHit = event.target.closest('[data-chat-id]');
        if (chatHit) {
          event.preventDefault();
          openModal('person:' + chatHit.getAttribute('data-chat-id'));
          return;
        }
      }
      var modal = $('#modal');
      if (modal.hidden) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        closeModal();
        return;
      }
      if (event.key === 'Tab') {
        var focusables = $$('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])', modal).filter(function (el) {
          return !el.disabled && el.offsetParent !== null;
        });
        if (!focusables.length) {
          event.preventDefault();
          return;
        }
        var first = focusables[0];
        var last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }

  bindEvents();
  tryAutoLoad();
})();
