(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TikTokStats = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var YEAR = 2026;
  var DAY_MS = 86400000;

  var STOP_WORDS = new Set((
    'и в во не что он на я с со как а то все всё она так его но да ты к у же вы за бы по только ее её мне было вот от меня еще ещё нет о об из ему теперь когда даже ну вдруг ли если уже или ни быть был него до вас нибудь опять уж вам сказал ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой совсем ним здесь эту сказать всех никогда сегодня можно при наконец два другой хоть после над больше тот через эти нас про всего них какая много разве три моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более всегда конечно всю между тебе собой тобой мной нами вами ими эта те тех тем тому этих такая такое такие каких какие какого какое которые который которых которая которое кому кем куда откуда пока хотя поэтому зачем почему также лишь вон вроде типа просто вообще буквально кстати наверно наверное нужно будешь будем будете будут буду были для через среди около возле вокруг сквозь ради либо неужели именно почти весьма очень сейчас туда сюда оттуда сколько столько несколько мало самый самая самое самые своем своей своих твой твоя твое твои твоих твоего твоей ваш ваша ваше ваши наш наша наше наши мой моя мое мои моих моего моей свой своя свое свои чтобы один одна одно одни ' +
    'это этом этому нее нем нему ними чей чья чье чьи сама сами своего своему твоему нашему вашему могут можешь можем можете мог могла могли пусть пускай вместо кроме причем зато однако словно значит четыре пять шесть семь восемь девять десять ' +
    'ахах ахаха ахахах хаха хахаха хахахах хах лол кек окей ага угу ' +
    'the to and of in is it you that for on with this be have are not but was or as at by from your my me i he she we they them his her its an if so do does did just like can will would there what which who when how all no yes get got im ur u r dont doesnt cant wont about into over after before more most some any very too also than then now here www http https com tiktok lol ok okay image camera share url sign key decrypt orig'
  ).split(/\s+/));

  var EMOJI_RE = /(?:\p{Regional_Indicator}{2}|(?:\p{Extended_Pictographic})(?:\uFE0F|\u200D\p{Extended_Pictographic})*[\u{1F3FB}-\u{1F3FF}]?)/gu;
  var TENOR_RE = /https?:\/\/media\.tenor\.com\/[^\s\]\)]+/gi;
  var ANY_URL_RE = /https?:\/\/[^\s\]\)'"]+/gi;

  function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function dateOnly(value) {
    if (typeof value !== 'string') return '';
    var day = value.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return '';
    if (day.slice(0, 4) !== String(YEAR)) return '';
    var parts = day.split('-').map(Number);
    var time = Date.UTC(parts[0], parts[1] - 1, parts[2]);
    var check = new Date(time);
    if (check.getUTCFullYear() !== parts[0] || check.getUTCMonth() !== parts[1] - 1 || check.getUTCDate() !== parts[2]) return '';
    return day;
  }

  function dayNumber(day) {
    var p = day.split('-').map(Number);
    return Date.UTC(p[0], p[1] - 1, p[2]) / DAY_MS;
  }

  function hourOf(value) {
    if (typeof value !== 'string') return -1;
    var match = value.match(/\b(\d{2}):\d{2}/);
    if (!match) return -1;
    var hour = Number(match[1]);
    return hour >= 0 && hour < 24 ? hour : -1;
  }

  function parseTimestamp(value) {
    if (typeof value !== 'string') return NaN;
    var match = value.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
    if (!match) return NaN;
    return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6]));
  }

  function isPresent(value) {
    if (value === null || value === undefined) return false;
    var s = String(value).trim();
    return s !== '' && s.toUpperCase() !== 'N/A';
  }

  function cleanText(text) {
    var t = String(text === null || text === undefined ? '' : text);
    t = t.replace(/(?:https?:\/\/|www\.)\S+/gi, ' ');
    t = t.replace(/Camera_Image\/\S*/gi, ' ');
    t = t.replace(/\[[^\]]*\]/g, ' ');
    return t;
  }

  function normalizeWordText(text) {
    return cleanText(text).toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
  }

  function levenshtein(a, b) {
    if (a === b) return 0;
    var m = a.length;
    var n = b.length;
    if (!m) return n;
    if (!n) return m;
    var prev = new Array(n + 1);
    var curr = new Array(n + 1);
    for (var j = 0; j <= n; j++) prev[j] = j;
    for (var i = 1; i <= m; i++) {
      curr[0] = i;
      for (var k = 1; k <= n; k++) {
        var cost = a[i - 1] === b[k - 1] ? 0 : 1;
        curr[k] = Math.min(prev[k] + 1, curr[k - 1] + 1, prev[k - 1] + cost);
      }
      var tmp = prev;
      prev = curr;
      curr = tmp;
    }
    return prev[n];
  }

  function hasFuzzyWord(text, target) {
    var normalized = String(text === null || text === undefined ? '' : text).toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
    var tokens = normalized.match(/\p{L}+/gu);
    if (!tokens) return false;
    var maxDistance = target.length >= 8 ? 2 : 1;
    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      if (token === target) return true;
      if (Math.abs(token.length - target.length) > maxDistance) continue;
      if (token.charAt(0) !== target.charAt(0)) continue;
      if (levenshtein(token, target) <= maxDistance) return true;
    }
    return false;
  }

  function addDays(day, delta) {
    var p = day.split('-').map(Number);
    var d = new Date(Date.UTC(p[0], p[1] - 1, p[2] + delta));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
  }

  function extractWords(text) {
    var normalized = normalizeWordText(text);
    var tokens = normalized.match(/\p{L}+/gu);
    if (!tokens) return [];
    var words = [];
    for (var i = 0; i < tokens.length; i++) {
      var word = tokens[i];
      if (word.length < 3 || STOP_WORDS.has(word)) continue;
      words.push(word);
    }
    return words;
  }

  function addEmojis(text, target) {
    var matches = String(text === null || text === undefined ? '' : text).match(EMOJI_RE);
    if (!matches) return 0;
    for (var i = 0; i < matches.length; i++) {
      var raw = matches[i];
      var key = raw.replace(/\uFE0F/g, '');
      var entry = target.get(key);
      if (entry) {
        entry.count++;
        if (raw.indexOf('\uFE0F') >= 0) entry.glyph = raw;
      } else {
        target.set(key, { glyph: raw, count: 1 });
      }
    }
    return matches.length;
  }

  function sumEmojiCounts(map) {
    var total = 0;
    map.forEach(function (entry) { total += entry.count; });
    return total;
  }

  function topEmojis(map, limit) {
    return Array.from(map.entries())
      .map(function (entry) { return entry[1]; })
      .sort(function (a, b) { return b.count - a.count || a.glyph.localeCompare(b.glyph); })
      .slice(0, limit)
      .map(function (entry) { return { emoji: entry.glyph, count: entry.count }; });
  }

  function topPairs(map, limit) {
    return Array.from(map.entries())
      .sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); })
      .slice(0, limit)
      .map(function (pair) { return { url: pair[0], count: pair[1] }; });
  }

  function topMedia(map, limit) {
    return Array.from(map.values())
      .sort(function (a, b) { return b.count - a.count || String(a.url).localeCompare(String(b.url)); })
      .slice(0, limit)
      .map(function (entry) { return { url: entry.url, count: entry.count }; });
  }

  function modernImageKey(url) {
    var direct = url.match(/\/im-resource-tiktok\/([^\s?]+)/i);
    if (direct) return 'modern:' + direct[1].toLowerCase();
    var pathHash = url.match(/\/([a-f0-9]{16,})(?:~|\.|\/|$)/i);
    if (pathHash) return 'modern:' + pathHash[1].toLowerCase();
    return 'modern:' + url;
  }

  function isTikTokStickerUrl(url) {
    if (!/tiktokcdn|tiktokd\.net/i.test(url)) return false;
    return /sticker|im-resource-tiktok|photo-comment-full/i.test(url);
  }

  function extractMessageMedia(text) {
    var raw = String(text === null || text === undefined ? '' : text);
    var result = [];
    var seen = new Set();
    function push(key, url, kind) {
      if (seen.has(key + '|' + url)) return;
      seen.add(key + '|' + url);
      result.push({ key: key, url: url, kind: kind });
    }
    var tenorMatches = raw.match(TENOR_RE);
    if (tenorMatches) {
      for (var i = 0; i < tenorMatches.length; i++) {
        push('tenor:' + tenorMatches[i], tenorMatches[i], 'tenor');
      }
    }
    var anyUrls = raw.match(ANY_URL_RE);
    if (anyUrls) {
      for (var u = 0; u < anyUrls.length; u++) {
        var anyUrl = anyUrls[u].replace(/[.,;]+$/, '');
        if (/media\.tenor\.com/i.test(anyUrl)) continue;
        if (isTikTokStickerUrl(anyUrl)) {
          push(modernImageKey(anyUrl), anyUrl, 'modern');
        }
      }
    }
    return result;
  }

  function sumCounts(map) {
    var total = 0;
    map.forEach(function (count) { total += count; });
    return total;
  }

  var WORD_SUFFIXES = (
    'еньками оньками ишками ышками юшками ушками ' +
    'енька онька ишка ышка юшка ушка еньке оньке ишке ышке юшке ушке ' +
    'еньку оньку ишку ышку юшку ушку еньки оньки ишки ышки юшки ушки ' +
    'еньа оньа очка ечка ичка ычка очк ечк ичк ' +
    'иями ями ами ого его ому ему ыми ими ' +
    'ешь ишь ете ите ать ять ить еть ыть оть уть ' +
    'чик щик ник ек ок ик ец ия ие ию ии ией ою ею ' +
    'ей ой ый ий ая яя ое ее ые ие ую юю ых их ым им ' +
    'ом ем ам ям ах ях ов ев ень онь еньк оньк юшк ушк ишк ышк ' +
    'ка ко ку ки ке к ц й ь а я о е ы и у ю'
  ).split(/\s+/).sort(function (a, b) { return b.length - a.length; });

  function collapseRepeats(value) {
    return String(value).replace(/(\p{L})\1+/gu, '$1');
  }

  function wordRoot(word) {
    var normalized = String(word === null || word === undefined ? '' : word).toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
    if (!/^[а-я]+$/u.test(normalized)) return normalized;
    var root = collapseRepeats(normalized);
    var changed = true;
    while (changed) {
      changed = false;
      for (var i = 0; i < WORD_SUFFIXES.length; i++) {
        var suffix = WORD_SUFFIXES[i];
        if (root.length - suffix.length < 3) continue;
        if (root.slice(-suffix.length) !== suffix) continue;
        root = root.slice(0, -suffix.length);
        changed = true;
        break;
      }
    }
    return root;
  }

  function sortVariants(a, b) {
    return b.count - a.count || a.word.localeCompare(b.word, 'ru');
  }

  function groupWordsByRoot(wordMap) {
    var groups = new Map();
    wordMap.forEach(function (count, word) {
      var root = wordRoot(word);
      var group = groups.get(root);
      if (!group) {
        group = { root: root, count: 0, variants: new Map() };
        groups.set(root, group);
      }
      group.count += count;
      group.variants.set(word, (group.variants.get(word) || 0) + count);
    });
    return Array.from(groups.values()).map(function (group) {
      var variants = Array.from(group.variants.entries()).map(function (pair) {
        return { word: pair[0], count: pair[1] };
      }).sort(sortVariants);
      var top = variants[0] || { word: '—', count: 0 };
      return { root: group.root, word: top.word, count: group.count, variants: variants };
    }).sort(function (a, b) {
      return b.count - a.count || a.word.localeCompare(b.word, 'ru');
    });
  }

  function addWords(words, target) {
    for (var i = 0; i < words.length; i++) {
      target.set(words[i], (target.get(words[i]) || 0) + 1);
    }
  }

  function countWords(text, target) {
    var words = extractWords(text);
    addWords(words, target);
    return words.length;
  }

  function topWords(map, limit) {
    return Array.from(map.entries())
      .sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0], 'ru'); })
      .slice(0, limit)
      .map(function (pair) { return { word: pair[0], count: pair[1] }; });
  }

  function recordCandidateBetter(key, a, b) {
    if (key === 'latest') {
      if (a.sortValue !== b.sortValue) return a.sortValue > b.sortValue;
      if (a.message.date !== b.message.date) return a.message.date > b.message.date;
      return a.chat.name < b.chat.name;
    }
    if (a.value !== b.value) return a.value > b.value;
    if (a.message.date !== b.message.date) return a.message.date < b.message.date;
    return a.chat.name < b.chat.name;
  }

  function computeStreak(daysSet, maxDay) {
    if (!daysSet || !daysSet.size) return null;
    var days = Array.from(daysSet).sort();
    var best = null;
    var current = null;
    for (var i = 0; i < days.length; i++) {
      var day = days[i];
      if (current && dayNumber(day) - dayNumber(current.end) === 1) {
        current = { len: current.len + 1, start: current.start, end: day };
      } else {
        current = { len: 1, start: day, end: day };
      }
      if (!best || current.len > best.len) {
        best = { len: current.len, start: current.start, end: current.end };
      }
    }
    if (best && maxDay && best.end === maxDay) best.ongoing = true;
    else if (best) best.ongoing = false;
    return best;
  }

  function plainChat(chat) {
    return {
      id: chat.id,
      name: chat.name,
      group: chat.group,
      my: chat.my,
      other: chat.other,
      total: chat.total
    };
  }

  function computeStats(data) {
    var dmObj = data && data['Direct Message'] && data['Direct Message']['Direct Messages'] && data['Direct Message']['Direct Messages']['ChatHistory'];
    var gcObj = data && data['Direct Message'] && data['Direct Message']['Group Chat'] && data['Direct Message']['Group Chat']['GroupChat'];
    var commentsRaw = data && data['Comment'] && data['Comment']['Comments'] && data['Comment']['Comments']['CommentsList'];

    var dmEntries = isObject(dmObj) ? Object.entries(dmObj) : [];
    var gcEntries = isObject(gcObj) ? Object.entries(gcObj) : [];
    var commentsList = Array.isArray(commentsRaw) ? commentsRaw : [];

    var fromCounts = new Map();
    function scanFrom(arr) {
      if (!Array.isArray(arr)) return;
      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        if (!m || typeof m !== 'object') continue;
        var from = String(m.From === null || m.From === undefined ? '' : m.From);
        fromCounts.set(from, (fromCounts.get(from) || 0) + 1);
      }
    }
    dmEntries.forEach(function (entry) { scanFrom(entry[1]); });
    gcEntries.forEach(function (entry) { scanFrom(entry[1]); });

    var owner = '';
    var ownerMsgs = -1;
    fromCounts.forEach(function (count, from) {
      if (count > ownerMsgs) {
        ownerMsgs = count;
        owner = from;
      }
    });

    var chats = [];
    var chatById = new Map();
    var ownDayTotal = new Map();
    var dayBreakdown = new Map();
    var ownWords = new Map();
    var ownEmojis = new Map();
    var ownGifs = new Map();
    var chatStickers = new Map();
    var chatStickerTotal = 0;
    var chatModernStickerTotal = 0;
    var chatTenorStickerTotal = 0;
    var ownHours = new Array(24).fill(0);
    var goodnightDays = new Set();
    var goodmorningDays = new Set();
    var ownWordTotal = 0;
    var maxDay = '';
    var PAUSE_MS = 6 * 60 * 60 * 1000;
    var startersOwn = 0;
    var startersOther = 0;
    var replyOwnMs = 0;
    var replyOwnCount = 0;
    var replyOtherMs = 0;
    var replyOtherCount = 0;
    var recordCandidates = {};

    function addRecordCandidate(key, candidate) {
      var list = recordCandidates[key] || (recordCandidates[key] = []);
      var pos = list.length;
      for (var i = 0; i < list.length; i++) {
        if (recordCandidateBetter(key, candidate, list[i])) {
          pos = i;
          break;
        }
      }
      if (pos >= 5) return;
      list.splice(pos, 0, candidate);
      if (list.length > 5) list.length = 5;
    }

    function processChat(key, arr, group) {
      if (!Array.isArray(arr)) return;
      var name;
      if (group) {
        var digitMatches = String(key).match(/\d+/g);
        var digits = digitMatches ? digitMatches.join('') : '';
        name = 'Групповой чат' + (digits ? ' · ' + digits.slice(-6) : '');
      } else {
        name = String(key)
          .replace(/^Chat History with\s+/, '')
          .replace(/:$/, '')
          .trim() || 'Без имени';
      }
      var id = (group ? 'g:' : 'd:') + key;
      var chat = {
        id: id,
        name: name,
        group: group,
        my: 0,
        other: 0,
        total: 0,
        days: new Set(),
        dayTotal: new Map(),
        ownDay: new Map(),
        otherDay: new Map(),
        ownWords: new Map(),
        otherWords: new Map(),
        combinedWords: new Map(),
        firstDay: '',
        lastDay: '',
        messages: []
      };
      chats.push(chat);
      chatById.set(id, chat);
      var timed = [];

      for (var i = 0; i < arr.length; i++) {
        var m = arr[i];
        if (!m || typeof m !== 'object') continue;
        var timestamp = parseTimestamp(m.Date);
        var validTimestamp = !isNaN(timestamp) && timestamp >= Date.UTC(2000, 0, 1);
        var from = String(m.From === null || m.From === undefined ? '' : m.From);
        var own = from === owner;
        var raw = typeof m.Content === 'string' ? m.Content : '';
        var stored = null;
        if (validTimestamp) {
          stored = { date: String(m.Date), from: from, own: own, content: raw, time: timestamp };
          chat.messages.push(stored);
        }
        var day = dateOnly(m.Date);
        if (!day) continue;
        if (day > maxDay) maxDay = day;
        if (!chat.firstDay || day < chat.firstDay) chat.firstDay = day;
        if (!chat.lastDay || day > chat.lastDay) chat.lastDay = day;
        chat.total++;
        chat.days.add(day);
        chat.dayTotal.set(day, (chat.dayTotal.get(day) || 0) + 1);
        if (!group && stored) timed.push({ time: timestamp, own: own });

        var mediaItems = extractMessageMedia(raw);
        for (var gi = 0; gi < mediaItems.length; gi++) {
          var mediaItem = mediaItems[gi];
          chatStickerTotal++;
          if (mediaItem.kind === 'tenor') {
            chatTenorStickerTotal++;
            if (own) ownGifs.set(mediaItem.url, (ownGifs.get(mediaItem.url) || 0) + 1);
          } else {
            chatModernStickerTotal++;
          }
          var stickerEntry = chatStickers.get(mediaItem.key);
          if (stickerEntry) {
            stickerEntry.count++;
            stickerEntry.url = mediaItem.url;
          } else {
            chatStickers.set(mediaItem.key, { url: mediaItem.url, count: 1 });
          }
        }

        if (own) {
          chat.my++;
          chat.ownDay.set(day, (chat.ownDay.get(day) || 0) + 1);
          ownDayTotal.set(day, (ownDayTotal.get(day) || 0) + 1);
          var hour = hourOf(m.Date);
          if (hour >= 0) ownHours[hour]++;
          if (hasFuzzyWord(raw, 'спокойной')) {
            var nightDay = day;
            if (hour >= 0 && hour < 6) {
              var previousDay = addDays(day, -1);
              nightDay = previousDay < String(YEAR) + '-01-01' ? day : previousDay;
            }
            goodnightDays.add(nightDay);
          }
          if (hasFuzzyWord(raw, 'доброе')) {
            goodmorningDays.add(day);
          }
          var breakdown = dayBreakdown.get(day);
          if (!breakdown) {
            breakdown = new Map();
            dayBreakdown.set(day, breakdown);
          }
          breakdown.set(id, (breakdown.get(id) || 0) + 1);

          addEmojis(raw, ownEmojis);
          var trimmed = raw.trim();
          if (trimmed && !trimmed.startsWith('http') && !trimmed.startsWith('{') && !trimmed.startsWith('<')) {
            var words = extractWords(raw);
            ownWordTotal += words.length;
            addWords(words, ownWords);
            addWords(words, chat.ownWords);
            addWords(words, chat.combinedWords);
          }
        } else {
          chat.other++;
          chat.otherDay.set(day, (chat.otherDay.get(day) || 0) + 1);
          var otherTrimmed = raw.trim();
          if (otherTrimmed && !otherTrimmed.startsWith('http') && !otherTrimmed.startsWith('{') && !otherTrimmed.startsWith('<')) {
            var otherWordsList = extractWords(raw);
            addWords(otherWordsList, chat.otherWords);
            addWords(otherWordsList, chat.combinedWords);
          }
        }

        if (stored) {
          var recordTrimmed = raw.trim();
          var textLike = recordTrimmed && !recordTrimmed.startsWith('http') && !recordTrimmed.startsWith('{') && !recordTrimmed.startsWith('<');
          if (textLike) {
            var recordLength = Array.from(recordTrimmed).length;
            if (own) {
              addRecordCandidate('longestOwn', { key: 'longestOwn', value: recordLength, chat: chat, message: stored });
            } else {
              addRecordCandidate('longestOther', { key: 'longestOther', value: recordLength, chat: chat, message: stored });
            }
          }
          if (own) {
            var recordEmojis = raw.match(EMOJI_RE);
            var recordEmojiCount = recordEmojis ? recordEmojis.length : 0;
            if (recordEmojiCount > 0) {
              addRecordCandidate('maxEmojiOwn', { key: 'maxEmojiOwn', value: recordEmojiCount, chat: chat, message: stored });
            }
          }
          var timePart = String(m.Date).slice(11, 19);
          if (/^\d{2}:\d{2}:\d{2}$/.test(timePart)) {
            addRecordCandidate('latest', {
              key: 'latest',
              value: timePart.slice(0, 5),
              sortValue: timePart,
              chat: chat,
              message: stored
            });
          }
        }
      }

      if (chat.messages.length) {
        chat.messages.sort(function (a, b) { return a.time - b.time; });
        for (var mi = 0; mi < chat.messages.length; mi++) {
          chat.messages[mi].index = mi;
        }
      }

      if (!group && timed.length) {
        timed.sort(function (a, b) { return a.time - b.time; });
        var prev = null;
        for (var t = 0; t < timed.length; t++) {
          var item = timed[t];
          if (!prev || item.time - prev.time > PAUSE_MS) {
            if (item.own) startersOwn++;
            else startersOther++;
          } else if (item.own !== prev.own) {
            var gap = item.time - prev.time;
            if (item.own) {
              replyOwnMs += gap;
              replyOwnCount++;
            } else {
              replyOtherMs += gap;
              replyOtherCount++;
            }
          }
          prev = item;
        }
      }
    }

    dmEntries.forEach(function (entry) { processChat(entry[0], entry[1], false); });
    gcEntries.forEach(function (entry) { processChat(entry[0], entry[1], true); });

    var records = [];
    var recordsTop = {};
    var recordMessages = {};
    ['longestOwn', 'longestOther', 'maxEmojiOwn', 'latest'].forEach(function (key) {
      var candidates = recordCandidates[key] || [];
      var top = [];
      for (var ci = 0; ci < candidates.length; ci++) {
        var candidate = candidates[ci];
        if (!candidate || !candidate.message || candidate.message.index === undefined) continue;
        var candidateChat = candidate.chat;
        var candidateMessage = candidate.message;
        top.push({
          key: key,
          rank: top.length + 1,
          value: candidate.value,
          chatId: candidateChat.id,
          chatName: candidateChat.name,
          group: candidateChat.group,
          message: {
            index: candidateMessage.index,
            date: candidateMessage.date,
            from: candidateMessage.from,
            own: candidateMessage.own,
            content: candidateMessage.content
          }
        });
        if (!recordMessages[candidateChat.id]) {
          recordMessages[candidateChat.id] = candidateChat.messages.map(function (msg) {
            return { date: msg.date, from: msg.from, own: msg.own, content: msg.content };
          });
        }
      }
      if (!top.length) return;
      recordsTop[key] = top;
      var best = top[0];
      records.push({
        key: key,
        value: best.value,
        chatId: best.chatId,
        chatName: best.chatName,
        group: best.group,
        message: best.message
      });
    });

    var activeChats = chats.filter(function (c) { return c.total > 0; });

    var byMy = activeChats.slice().sort(function (a, b) {
      return b.my - a.my || b.total - a.total || a.name.localeCompare(b.name, 'ru');
    });
    var byTotal = activeChats.slice().sort(function (a, b) {
      return b.total - a.total || b.my - a.my || a.name.localeCompare(b.name, 'ru');
    });
    var byOther = activeChats.slice().sort(function (a, b) {
      return b.other - a.other || b.total - a.total || a.name.localeCompare(b.name, 'ru');
    });

    var streaks = activeChats
      .filter(function (c) { return !c.group; })
      .map(function (c) {
        var streak = computeStreak(c.days, maxDay);
        return {
          id: c.id,
          name: c.name,
          group: false,
          len: streak ? streak.len : 0,
          start: streak ? streak.start : '',
          end: streak ? streak.end : '',
          ongoing: streak ? !!streak.ongoing : false
        };
      })
      .filter(function (s) { return s.len > 0; })
      .sort(function (a, b) {
        return b.len - a.len || a.start.localeCompare(b.start) || a.name.localeCompare(b.name, 'ru');
      });

    var topDays = Array.from(ownDayTotal.entries())
      .sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); })
      .slice(0, 5)
      .map(function (pair) {
        var day = pair[0];
        var breakdown = dayBreakdown.get(day) || new Map();
        var parts = Array.from(breakdown.entries())
          .map(function (entry) {
            var chat = chatById.get(entry[0]);
            return {
              id: chat ? chat.id : '',
              name: chat ? chat.name : 'Чат',
              group: chat ? chat.group : false,
              count: entry[1]
            };
          })
          .sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name, 'ru'); });
        return { date: day, count: pair[1], breakdown: parts };
      });

    var calendarDays = {};
    var maxCalendarDate = '';
    var maxCalendarCount = 0;
    ownDayTotal.forEach(function (count, day) {
      calendarDays[day] = count;
      if (count > maxCalendarCount || (count === maxCalendarCount && (!maxCalendarDate || day < maxCalendarDate))) {
        maxCalendarCount = count;
        maxCalendarDate = day;
      }
    });
    var topHour = 0;
    for (var h = 1; h < 24; h++) {
      if (ownHours[h] > ownHours[topHour]) topHour = h;
    }

    var myRankById = new Map();
    var totalRankById = new Map();
    var otherRankById = new Map();
    var streakRankById = new Map();
    byMy.forEach(function (chat, index) { myRankById.set(chat.id, index + 1); });
    byTotal.forEach(function (chat, index) { totalRankById.set(chat.id, index + 1); });
    byOther.forEach(function (chat, index) { otherRankById.set(chat.id, index + 1); });
    streaks.forEach(function (streak, index) { streakRankById.set(streak.id, index + 1); });

    var chatDetails = {};
    activeChats.forEach(function (chat) {
      var streak = chat.group ? null : computeStreak(chat.days, maxDay);
      var topDayDate = '';
      var topDayTotal = -1;
      chat.dayTotal.forEach(function (count, day) {
        if (count > topDayTotal || (count === topDayTotal && (!topDayDate || day < topDayDate))) {
          topDayDate = day;
          topDayTotal = count;
        }
      });
      var myWordMap = chat.ownWords || new Map();
      var otherWordMap = chat.otherWords || new Map();
      var sharedWords = [];
      var onlyMyWords = [];
      var onlyOtherWords = [];
      myWordMap.forEach(function (count, word) {
        if (otherWordMap.has(word)) {
          var otherCount = otherWordMap.get(word);
          sharedWords.push({ word: word, my: count, other: otherCount, count: count + otherCount });
        } else {
          onlyMyWords.push({ word: word, count: count });
        }
      });
      otherWordMap.forEach(function (count, word) {
        if (!myWordMap.has(word)) onlyOtherWords.push({ word: word, count: count });
      });
      function sortWordItems(items, valueKey) {
        return items.sort(function (a, b) {
          return b[valueKey] - a[valueKey] || a.word.localeCompare(b.word, 'ru');
        });
      }
      var sharedCount = sharedWords.length;
      var unionCount = myWordMap.size + otherWordMap.size - sharedCount;
      var wordCompare = {
        myTotal: myWordMap.size,
        otherTotal: otherWordMap.size,
        shared: sharedCount,
        onlyMy: myWordMap.size - sharedCount,
        onlyOther: otherWordMap.size - sharedCount,
        similarity: unionCount ? sharedCount / unionCount * 100 : 0,
        topShared: sortWordItems(sharedWords, 'count').slice(0, 5),
        topOnlyMy: sortWordItems(onlyMyWords, 'count').slice(0, 5),
        topOnlyOther: sortWordItems(onlyOtherWords, 'count').slice(0, 5)
      };

      chatDetails[chat.id] = {
        id: chat.id,
        name: chat.name,
        group: chat.group,
        my: chat.my,
        other: chat.other,
        total: chat.total,
        activeDays: chat.days.size,
        firstDay: chat.firstDay,
        lastDay: chat.lastDay,
        streak: streak ? {
          len: streak.len,
          start: streak.start,
          end: streak.end,
          ongoing: !!streak.ongoing
        } : null,
        topDay: topDayDate ? {
          date: topDayDate,
          total: topDayTotal,
          my: chat.ownDay.get(topDayDate) || 0,
          other: chat.otherDay.get(topDayDate) || 0
        } : null,
        topWords: topWords(chat.ownWords, 5),
        words: {
          my: topWords(chat.ownWords, 5),
          other: topWords(chat.otherWords, 5),
          combined: topWords(chat.combinedWords, 5)
        },
        wordCompare: wordCompare,
        ranks: {
          my: myRankById.get(chat.id) || 0,
          total: totalRankById.get(chat.id) || 0,
          other: otherRankById.get(chat.id) || 0,
          streak: chat.group ? 0 : (streakRankById.get(chat.id) || 0)
        }
      };
    });

    var ownWordGroups = groupWordsByRoot(ownWords);
    var ownWordTopList = ownWordGroups.slice(0, 10);
    var ownWordTop = ownWordTopList[0] || { word: '—', count: 0, root: '', variants: [] };
    var favWord = {
      word: ownWordTop.word,
      root: ownWordTop.root,
      variants: ownWordTop.variants,
      count: ownWordTop.count,
      total: ownWordTotal,
      share: ownWordTotal ? (ownWordTop.count / ownWordTotal) * 100 : 0,
      top: ownWordTopList
    };

    var commentDays = new Map();
    var commentWords = new Map();
    var commentWordComments = new Map();
    var commentEmojis = new Map();
    var stickerCounts = new Map();
    var commentWordTotal = 0;
    var commentsCount = 0;
    var photoCount = 0;
    var stickerCount = 0;
    var commentTextCount = 0;
    var commentCharTotal = 0;
    var commentRawWordsTotal = 0;
    var longestComment = null;
    var commentAuthors = new Map();
    var commentVideos = new Map();

    for (var i = 0; i < commentsList.length; i++) {
      var c = commentsList[i];
      if (!c || typeof c !== 'object') continue;
      var day = dateOnly(c.date !== undefined ? c.date : c.Date);
      if (!day) continue;
      commentsCount++;
      if (isPresent(c.photo !== undefined ? c.photo : c.Photo)) photoCount++;
      var stickerVal = c.sticker !== undefined ? c.sticker : c.Sticker;
      if (isPresent(stickerVal)) {
        stickerCount++;
        var stickerUrl = String(stickerVal);
        stickerCounts.set(stickerUrl, (stickerCounts.get(stickerUrl) || 0) + 1);
      }
      commentDays.set(day, (commentDays.get(day) || 0) + 1);

      var postUrl = c.originalPostUrl !== undefined ? c.originalPostUrl : c['original post link'];
      if (typeof postUrl === 'string') {
        var postMatch = postUrl.match(/@([^/]+)\/video\/(\d+)/);
        if (postMatch) {
          var postAuthor = postMatch[1];
          var postVideoId = postMatch[2];
          commentAuthors.set(postAuthor, (commentAuthors.get(postAuthor) || 0) + 1);
          var videoEntry = commentVideos.get(postVideoId);
          if (videoEntry) {
            videoEntry.count++;
          } else {
            commentVideos.set(postVideoId, {
              author: postAuthor,
              videoId: postVideoId,
              url: 'https://www.tiktok.com/@' + postAuthor + '/video/' + postVideoId,
              count: 1
            });
          }
        }
      }

      var text = c.comment !== undefined ? c.comment : c.Comment;
      if (typeof text === 'string' && text.trim()) {
        var trimmedComment = text.trim();
        if (trimmedComment.toUpperCase() !== 'N/A') {
          var commentLength = Array.from(trimmedComment).length;
          commentTextCount++;
          commentCharTotal += commentLength;
          commentRawWordsTotal += trimmedComment.split(/\s+/).filter(function (part) { return part.length > 0; }).length;
          if (!longestComment || commentLength > longestComment.length) {
            longestComment = { date: day, text: trimmedComment, length: commentLength };
          }
        }
        addEmojis(text, commentEmojis);
        var words = extractWords(text);
        commentWordTotal += words.length;
        if (words.length) {
          var seenWords = new Set();
          for (var j = 0; j < words.length; j++) {
            var word = words[j];
            commentWords.set(word, (commentWords.get(word) || 0) + 1);
            seenWords.add(word);
          }
          seenWords.forEach(function (seenWord) {
            var wordComments = commentWordComments.get(seenWord);
            if (!wordComments) {
              wordComments = [];
              commentWordComments.set(seenWord, wordComments);
            }
            wordComments.push({ date: day, text: text });
          });
        }
      }
    }

    var sortedCommentDays = Array.from(commentDays.entries())
      .sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); });
    var topCommentCount = sortedCommentDays.length ? sortedCommentDays[0][1] : 0;
    var topCommentDates = sortedCommentDays
      .filter(function (pair) { return pair[1] === topCommentCount; })
      .map(function (pair) { return pair[0]; });

    var commentWordTopList = groupWordsByRoot(commentWords).slice(0, 10).map(function (group) {
      var seenComments = new Set();
      var matching = [];
      var variants = group.variants.map(function (variant) {
        var variantComments = (commentWordComments.get(variant.word) || []).slice().sort(function (a, b) {
          return b.date.localeCompare(a.date);
        });
        for (var k = 0; k < variantComments.length; k++) {
          var key = variantComments[k].date + '|' + variantComments[k].text;
          if (seenComments.has(key)) continue;
          seenComments.add(key);
          matching.push(variantComments[k]);
        }
        return { word: variant.word, count: variant.count, comments: variantComments };
      });
      matching.sort(function (a, b) { return b.date.localeCompare(a.date); });
      return { root: group.root, word: group.word, count: group.count, variants: variants, comments: matching };
    });
    var commentWordTop = commentWordTopList[0] || { word: '—', count: 0, root: '', variants: [], comments: [] };
    var favCommentWord = {
      word: commentWordTop.word,
      root: commentWordTop.root,
      variants: commentWordTop.variants,
      count: commentWordTop.count,
      total: commentWordTotal,
      share: commentWordTotal ? (commentWordTop.count / commentWordTotal) * 100 : 0,
      top: commentWordTopList
    };

    var topCommentAuthors = Array.from(commentAuthors.entries())
      .sort(function (a, b) { return b[1] - a[1] || a[0].localeCompare(b[0]); })
      .slice(0, 5)
      .map(function (pair) { return { author: pair[0], count: pair[1] }; });
    var topCommentVideos = Array.from(commentVideos.values())
      .sort(function (a, b) { return b.count - a.count || a.url.localeCompare(b.url); })
      .slice(0, 5);
    var commentDetails = {
      textCount: commentTextCount,
      avgLength: commentTextCount ? commentCharTotal / commentTextCount : 0,
      avgWords: commentTextCount ? commentRawWordsTotal / commentTextCount : 0,
      longest: longestComment,
      authorCount: commentAuthors.size,
      videoCount: commentVideos.size,
      topAuthors: topCommentAuthors,
      topVideos: topCommentVideos
    };

    var totalOwn = 0;
    var totalOther = 0;
    var totalAll = 0;
    activeChats.forEach(function (c) {
      totalOwn += c.my;
      totalOther += c.other;
      totalAll += c.total;
    });

    var nightMessages = 0;
    for (var nightHour = 0; nightHour < 6; nightHour++) nightMessages += ownHours[nightHour];
    var bothGreetingDays = new Set(Array.from(goodnightDays).filter(function (day) { return goodmorningDays.has(day); }));
    var goodnightStreak = computeStreak(goodnightDays, maxDay);
    var goodmorningStreak = computeStreak(goodmorningDays, maxDay);
    var bothGreetingStreak = computeStreak(bothGreetingDays, maxDay);
    var goodnightBest = goodnightStreak ? goodnightStreak.len : 0;
    var goodmorningBest = goodmorningStreak ? goodmorningStreak.len : 0;
    var bothGreetingBest = bothGreetingStreak ? bothGreetingStreak.len : 0;
    var ownEmojiTotal = sumEmojiCounts(ownEmojis);
    var topChatEntry = byMy.length ? byMy[0] : null;
    var topStreakLength = streaks.length ? streaks[0].len : 0;
    function makeAchievement(key, title, desc, value, target, extra) {
      return {
        key: key,
        title: title,
        desc: desc,
        value: value,
        target: target,
        progress: target > 0 ? Math.min(100, value / target * 100) : 0,
        unlocked: value >= target,
        extra: extra || ''
      };
    }
    var achievements = [
      makeAchievement('messages', 'Тысячник', 'Отправить 10 000 сообщений', totalOwn, 10000),
      makeAchievement('days', 'Почти каждый день', 'Переписываться 300 дней в году', ownDayTotal.size, 300),
      makeAchievement('streak', 'Неразлучные', 'Серия переписки 100 дней подряд', topStreakLength, 100),
      makeAchievement('chats', 'Широкий круг', 'Активные переписки в 100 чатах', activeChats.length, 100),
      makeAchievement('topChat', 'Главный собеседник', '10 000 сообщений в одном чате', topChatEntry ? topChatEntry.my : 0, 10000, topChatEntry ? topChatEntry.name : ''),
      makeAchievement('comments', 'Комментатор', 'Оставить 1 000 комментариев', commentsCount, 1000),
      makeAchievement('words', 'Словарный запас', '50 000 слов в сообщениях', ownWordTotal, 50000),
      makeAchievement('emoji', 'Эмодзи-мастер', '1 000 эмодзи в сообщениях', ownEmojiTotal, 1000),
      makeAchievement('stickers', 'Коллекционер', '500 стикеров в комментариях', stickerCount, 500),
      makeAchievement('peak', 'Суперпик', '1 000 сообщений за один день', maxCalendarCount, 1000),
      makeAchievement('night', 'Полуночник', '3 000 сообщений с 00:00 до 06:00', nightMessages, 3000),
      makeAchievement('goodnight', 'Спокойной ночи', '30 дней подряд желать спокойной ночи', goodnightBest, 30),
      makeAchievement('goodmorning', 'Доброе утро', '30 дней подряд писать «доброе утро»', goodmorningBest, 30),
      makeAchievement('bothGreetings', 'Утро и ночь вместе', '30 дней подряд — и «доброе утро», и «спокойной ночи»', bothGreetingBest, 30),
      makeAchievement('legend', 'Легенда года', '100 000 твоих сообщений', totalOwn, 100000)
    ];

    return {
      year: YEAR,
      owner: owner,
      totals: {
        ownMessages: totalOwn,
        otherMessages: totalOther,
        allMessages: totalAll,
        activeChats: activeChats.length,
        activeDays: ownDayTotal.size,
        comments: commentsCount
      },
      myRanking: byMy.map(plainChat),
      totalRanking: byTotal.map(plainChat),
      otherRanking: byOther.map(plainChat),
      streaksRanking: streaks,
      chatDetails: chatDetails,
      topDays: topDays,
      conversation: {
        pauseHours: 6,
        starters: {
          own: startersOwn,
          other: startersOther,
          total: startersOwn + startersOther,
          ownShare: startersOwn + startersOther ? startersOwn / (startersOwn + startersOther) * 100 : 0
        },
        replies: {
          own: {
            count: replyOwnCount,
            avgSeconds: replyOwnCount ? replyOwnMs / 1000 / replyOwnCount : null
          },
          other: {
            count: replyOtherCount,
            avgSeconds: replyOtherCount ? replyOtherMs / 1000 / replyOtherCount : null
          }
        }
      },
      records: records,
      recordsTop: recordsTop,
      recordMessages: recordMessages,
      achievements: achievements,
      greetings: {
        goodnight: { days: goodnightDays.size, best: goodnightBest },
        goodmorning: { days: goodmorningDays.size, best: goodmorningBest },
        both: { days: bothGreetingDays.size, best: bothGreetingBest }
      },
      rhythm: {
        days: calendarDays,
        maxDay: maxCalendarDate ? { date: maxCalendarDate, count: maxCalendarCount } : null,
        hours: ownHours,
        topHour: ownHours[topHour] ? { hour: topHour, count: ownHours[topHour] } : null
      },
      favWord: favWord,
      favCommentWord: favCommentWord,
      emojis: {
        own: {
          total: sumEmojiCounts(ownEmojis),
          top: topEmojis(ownEmojis, 10)
        },
        comments: {
          total: sumEmojiCounts(commentEmojis),
          top: topEmojis(commentEmojis, 10)
        }
      },
      stickers: {
        total: stickerCount,
        unique: stickerCounts.size,
        top: topPairs(stickerCounts, 5)
      },
      gifs: {
        total: sumCounts(ownGifs),
        unique: ownGifs.size,
        top: topPairs(ownGifs, 5)
      },
      chatStickers: {
        total: chatStickerTotal,
        unique: chatStickers.size,
        top: topMedia(chatStickers, 20),
        formats: {
          tenor: chatTenorStickerTotal,
          modern: chatModernStickerTotal
        }
      },
      commentDetails: commentDetails,
      comments: {
        total: commentsCount,
        photo: photoCount,
        sticker: stickerCount,
        topDayCount: topCommentCount,
        topDates: topCommentDates,
        topDaysRanking: sortedCommentDays.slice(0, 5).map(function (pair) {
          return { date: pair[0], count: pair[1] };
        })
      }
    };
  }

  return {
    YEAR: YEAR,
    computeStats: computeStats,
    _internal: { cleanText: cleanText, dateOnly: dateOnly, computeStreak: computeStreak }
  };
});
