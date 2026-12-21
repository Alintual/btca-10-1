(function () {
  "use strict";

  var MODEL_REL = "voice/vosk-model-small-ru-0.22.tar.gz";
  var TERMS_REL = "voice/billiard-terms.json";
  var VOSK_REL = "vendor/vosk/vosk.js";
  var modelPromise = null;
  var modelBlobUrl = "";
  var termsPromise = null;
  var termIndex = [];
  var active = null;

  var ONES = {
    ноль: 0, нуль: 0, один: 1, одна: 1, два: 2, две: 2, три: 3, четыре: 4,
    пять: 5, шесть: 6, семь: 7, восемь: 8, девять: 9
  };
  var TEENS = {
    десять: 10, одиннадцать: 11, двенадцать: 12, тринадцать: 13, четырнадцать: 14,
    пятнадцать: 15, шестнадцать: 16, семнадцать: 17, восемнадцать: 18, девятнадцать: 19
  };
  var TENS = {
    двадцать: 20, тридцать: 30, сорок: 40, пятьдесят: 50,
    шестьдесят: 60, семьдесят: 70, восемьдесят: 80, девяносто: 90
  };
  var HUNDREDS = {
    сто: 100, двести: 200, триста: 300, четыреста: 400, пятьсот: 500,
    шестьсот: 600, семьсот: 700, восемьсот: 800, девятьсот: 900
  };

  function assetUrl(rel) {
    var base = window.__BTCA_BASE__ || "/btca-10-1/";
    return String(base).replace(/\/?$/, "/") + String(rel || "").replace(/^\//, "");
  }

  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      if (window.Vosk && window.Vosk.createModel) {
        resolve();
        return;
      }
      var existing = document.querySelector('script[data-btca-vosk="1"]');
      if (existing) {
        existing.addEventListener("load", function () { resolve(); });
        existing.addEventListener("error", function () { reject(new Error("vosk load")); });
        return;
      }
      var script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.setAttribute("data-btca-vosk", "1");
      script.onload = function () { resolve(); };
      script.onerror = function () { reject(new Error("vosk load")); };
      document.head.appendChild(script);
    });
  }

  function normKey(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/ё/g, "е")
      .replace(/[^a-zа-я0-9+\s-]/g, " ")
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function editDistance(a, b) {
    var left = String(a || "");
    var right = String(b || "");
    if (left === right) return 0;
    if (!left.length) return right.length;
    if (!right.length) return left.length;
    var prev = [];
    var cur = [];
    var i;
    var j;
    for (j = 0; j <= right.length; j += 1) prev[j] = j;
    for (i = 1; i <= left.length; i += 1) {
      cur[0] = i;
      for (j = 1; j <= right.length; j += 1) {
        var cost = left.charAt(i - 1) === right.charAt(j - 1) ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      var swap = prev;
      prev = cur;
      cur = swap;
    }
    return prev[right.length];
  }

  function maxDistance(alias) {
    var len = alias.replace(/\s+/g, "").length;
    if (len <= 4) return 0;
    if (len <= 7) return 1;
    if (len <= 12) return 2;
    return 3;
  }

  function ensureTerms() {
    if (termsPromise) return termsPromise;
    termsPromise = fetch(assetUrl(TERMS_REL), { cache: "force-cache" }).then(function (response) {
      if (!response || !response.ok) throw new Error("terms fetch");
      return response.json();
    }).then(function (data) {
      var rows = data && Array.isArray(data.terms) ? data.terms : [];
      termIndex = rows.map(function (row) {
        var alias = String(row.alias || row.term || "").trim();
        var term = String(row.term || alias).trim();
        var key = normKey(alias);
        return {
          term: term,
          alias: alias,
          key: key,
          compact: key.replace(/\s+/g, "")
        };
      }).filter(function (row) { return row.key; });
      return termIndex;
    }).catch(function () {
      termIndex = [];
      return termIndex;
    });
    return termsPromise;
  }

  function correctDictionaryPhrase(text) {
    var phrase = String(text || "").replace(/\s+/g, " ").trim();
    if (!phrase || !termIndex.length) return phrase;
    var key = normKey(phrase);
    var compact = key.replace(/\s+/g, "");
    var i;
    for (i = 0; i < termIndex.length; i += 1) {
      if (termIndex[i].key === key || termIndex[i].compact === compact) return termIndex[i].term;
    }
    var best = null;
    var bestDist = 99;
    for (i = 0; i < termIndex.length; i += 1) {
      var row = termIndex[i];
      var limit = maxDistance(row.key);
      if (!limit) continue;
      var dist = Math.min(editDistance(key, row.key), editDistance(compact, row.compact));
      if (dist > 0 && dist <= limit && dist < bestDist) {
        best = row;
        bestDist = dist;
      }
    }
    if (best && key.length >= 4) return best.term;

    var words = key.split(" ").filter(Boolean);
    if (words.length < 2) return phrase;
    var changed = false;
    var out = words.slice();
    for (var span = Math.min(4, words.length); span >= 1; span -= 1) {
      for (var start = 0; start <= out.length - span; start += 1) {
        var chunk = out.slice(start, start + span).join(" ");
        var fixed = correctDictionaryPhrase(chunk);
        if (fixed && normKey(fixed) !== chunk && fixed !== chunk) {
          out.splice(start, span, fixed);
          changed = true;
          start += 0;
        }
      }
    }
    return changed ? out.join(" ") : phrase;
  }

  function ensureModel() {
    if (modelPromise) return modelPromise;
    modelPromise = Promise.all([
      loadScript(assetUrl(VOSK_REL)),
      ensureTerms()
    ]).then(function () {
      if (!window.Vosk || !window.Vosk.createModel) throw new Error("vosk api");
      return fetch(assetUrl(MODEL_REL), { cache: "force-cache" }).then(function (response) {
        if (!response || !response.ok) throw new Error("model fetch");
        return response.blob();
      });
    }).then(function (blob) {
      if (modelBlobUrl) URL.revokeObjectURL(modelBlobUrl);
      modelBlobUrl = URL.createObjectURL(blob);
      return window.Vosk.createModel(modelBlobUrl);
    }).catch(function (error) {
      modelPromise = null;
      throw error;
    });
    return modelPromise;
  }

  function wordValue(word) {
    if (Object.prototype.hasOwnProperty.call(ONES, word)) return ONES[word];
    if (Object.prototype.hasOwnProperty.call(TEENS, word)) return TEENS[word];
    if (Object.prototype.hasOwnProperty.call(TENS, word)) return TENS[word];
    if (Object.prototype.hasOwnProperty.call(HUNDREDS, word)) return HUNDREDS[word];
    return null;
  }

  function parseRussianNumber(text) {
    var raw = String(text || "").toLowerCase().replace(/ё/g, "е");
    raw = raw.replace(/[^0-9a-zа-я\s-]/g, " ").replace(/-/g, " ").replace(/\s+/g, " ").trim();
    if (!raw) return "";
    if (/^\d+$/.test(raw)) return raw;
    raw = raw.replace(/^номер\s+/, "");
    if (/^\d+$/.test(raw)) return raw;
    var parts = raw.split(" ").filter(Boolean);
    if (!parts.length) return "";
    var total = 0;
    var current = 0;
    var seen = false;
    for (var i = 0; i < parts.length; i += 1) {
      var word = parts[i];
      if (/^\d+$/.test(word)) {
        current += parseInt(word, 10);
        seen = true;
        continue;
      }
      if (word === "тысяча" || word === "тысячи" || word === "тысяч") {
        if (current === 0) current = 1;
        total += current * 1000;
        current = 0;
        seen = true;
        continue;
      }
      var value = wordValue(word);
      if (value == null) return "";
      current += value;
      seen = true;
    }
    if (!seen) return "";
    return String(total + current);
  }

  function normalizeSearchPhrase(text) {
    var phrase = String(text || "").replace(/\s+/g, " ").trim();
    if (!phrase) return "";
    var asNumber = parseRussianNumber(phrase);
    if (asNumber) return asNumber;
    return correctDictionaryPhrase(phrase);
  }

  var NOTE_FIXES = {
    "щас": "сейчас",
    "че": "что",
    "чо": "что",
    "ниче": "ничего",
    "вообщем": "в общем",
    "извени": "извини",
    "извените": "извините",
    "пожалуйсто": "пожалуйста",
    "пожалста": "пожалуйста",
    "севодня": "сегодня",
    "тренирока": "тренировка",
    "тренирову": "тренировку",
    "упражнене": "упражнение",
    "упражненя": "упражнения",
    "бильярд": "бильярд",
    "бильярда": "бильярда"
  };

  var NOTE_QUESTION = /^(кто|что|где|когда|куда|откуда|почему|зачем|как|сколько|какой|какая|какое|какие|чей|чья|чьё|чьи)(\s|$)/i;
  var NOTE_COMMA_BEFORE = ["потому что", "так как", "несмотря на", "для того чтобы", "чтобы", "который", "которая", "которое", "которые", "которого", "которой", "которых", "если", "когда", "хотя", "пока", "чтобы"];

  function capitalizeRu(text) {
    return String(text || "").replace(/(^|\n|[.!?…]\s+)([a-zа-яё])/gi, function (all, lead, ch) {
      return lead + ch.toUpperCase();
    });
  }

  function correctNoteWords(text) {
    var words = String(text || "").split(" ");
    var out = [];
    for (var i = 0; i < words.length; i += 1) {
      var word = words[i];
      var key = word.toLowerCase().replace(/ё/g, "е");
      if (NOTE_FIXES[key]) {
        out.push(NOTE_FIXES[key]);
        continue;
      }
      var fixed = correctDictionaryPhrase(word);
      out.push(fixed && fixed !== word ? fixed : word);
    }
    return out.join(" ");
  }

  function trimNoteEdges(text) {
    return String(text || "").replace(/^[^\S\n]+|[^\S\n]+$/g, "");
  }

  var NOTE_NO_AUTO_PERIOD = /(?:[xх/=+\-—()"»]|«|\d\/\d)$/i;

  function punctuateNote(text) {
    var phrase = trimNoteEdges(String(text || "").replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n"));
    if (!phrase) return "";
    var lower = phrase.toLowerCase();
    NOTE_COMMA_BEFORE.forEach(function (conj) {
      var re = new RegExp("([^,;:.!?\\s])\\s+(" + conj.replace(/\s+/g, "\\s+") + ")(?=\\s|$)", "gi");
      phrase = phrase.replace(re, "$1, $2");
    });
    phrase = phrase.replace(/([^,;:.!?\s])\s+(а|но|однако)\s+/gi, "$1, $2 ");
    phrase = phrase.replace(/(\d)\.(\d)/g, "$1,$2");
    phrase = phrase.replace(/\s+([,.!?])/g, "$1");
    phrase = phrase.replace(/([.!?])([^\s])/g, "$1 $2");
    phrase = phrase.replace(/,([^\s\d])/g, ", $1");
    phrase = phrase.replace(/([^\d\s]),(\d)/g, "$1, $2");
    phrase = phrase.replace(/\.(\S)/g, ". $1");
    phrase = capitalizeRu(phrase);
    if (!/[.!?…]$/.test(phrase) && !NOTE_NO_AUTO_PERIOD.test(phrase)) {
      phrase += NOTE_QUESTION.test(lower) ? "?" : ".";
    }
    phrase = phrase.replace(/\.(\S)/g, ". $1");
    if (/\.$/.test(phrase)) phrase += " ";
    return phrase;
  }

  var NOTE_NEWLINE = [
    "перейди на новую строку",
    "начни с новой строки",
    "перенос на новую строку",
    "с новой строки",
    "с новой строчки",
    "на новую строку",
    "перенос строки",
    "новая строка",
    "новая строчка",
    "с нового абзаца",
    "новый абзац",
    "абзац"
  ];

  var NOTE_PUNCT = [
    ["восклицательный знак", "!"],
    ["вопросительный знак", "?"],
    ["точка с запятой", ";"],
    ["открывающая кавычка", "«"],
    ["закрывающая кавычка", "»"],
    ["скобка слева", "("],
    ["скобка справа", ")"],
    ["левая скобка", "("],
    ["правая скобка", ")"],
    ["открывающая скобка", "("],
    ["закрывающая скобка", ")"],
    ["многоточие", "…"],
    ["знак процента", "%"],
    ["процентов", "%"],
    ["процента", "%"],
    ["процент", "%"],
    ["знак равенства", "="],
    ["знак плюса", "+"],
    ["умножить на", "х"],
    ["умножить", "х"],
    ["разделить на", "/"],
    ["разделить", "/"],
    ["кавычки", "\""],
    ["кавычка", "\""],
    ["двоеточие", ":"],
    ["запятая", ","],
    ["пробел", " "],
    ["прочерк", "—"],
    ["равно", "="],
    ["плюс", "+"],
    ["точка", "."],
    ["тире", "-"],
    ["дефис", "-"],
    ["минус", "-"]
  ];

  var NOTE_COMMON_FRACTIONS = [
    ["пол\\s*шара", "1/2"],
    ["полшара", "1/2"],
    ["одн(?:а|ой|у)\\s+втор(?:ая|ой|ую|ые|ых)", "1/2"],
    ["одн(?:а|ой|у)\\s+треть(?:я|ей|ю|и)", "1/3"],
    ["одн(?:а|ой|у)\\s+четверт(?:ая|ой|ую|ые|ых)", "1/4"],
    ["одн(?:а|ой|у)\\s+четвёрт(?:ая|ой|ую|ые|ых)", "1/4"],
    ["одн(?:а|ой|у)\\s+восьм(?:ая|ой|ую|ые|ых)", "1/8"],
    ["две\\s+трет(?:и|ьих|ьи)", "2/3"],
    ["двух\\s+трет(?:ей|ьих)", "2/3"],
    ["три\\s+четверт(?:ых|и|ые)", "3/4"],
    ["три\\s+четвёрт(?:ых|и|ые)", "3/4"],
    ["трех\\s+четверт(?:ых|ей)", "3/4"],
    ["трёх\\s+четверт(?:ых|ей)", "3/4"],
    ["трех\\s+четвёрт(?:ых|ей)", "3/4"],
    ["трёх\\s+четвёрт(?:ых|ей)", "3/4"],
    ["три\\s+восьм(?:ых|ые|и)", "3/8"],
    ["трех\\s+восьм(?:ых|ых|ей)", "3/8"],
    ["трёх\\s+восьм(?:ых|ых|ей)", "3/8"],
    ["пять\\s+восьм(?:ых|ые|и)", "5/8"],
    ["пяти\\s+восьм(?:ых|ых|ей)", "5/8"],
    ["семь\\s+восьм(?:ых|ые|и)", "7/8"],
    ["семи\\s+восьм(?:ых|ых|ей)", "7/8"]
  ];

  var NOTE_MULTIPLIERS = [
    ["дважды", "2х"],
    ["двойным", "2х"],
    ["двойной", "2х"],
    ["трижды", "3х"],
    ["тройным", "3х"],
    ["тройной", "3х"],
    ["четырежды", "4х"],
    ["четверным", "4х"],
    ["четвёрным", "4х"],
    ["четверной", "4х"],
    ["четвёрной", "4х"]
  ];

  function replaceSpokenPunctuation(text) {
    var phrase = " " + trimNoteEdges(String(text || "").replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n")) + " ";
    NOTE_NEWLINE.forEach(function (spoken) {
      var re = new RegExp("\\s" + spoken + "\\s", "gi");
      phrase = phrase.replace(re, "\n");
    });
    NOTE_COMMON_FRACTIONS.forEach(function (pair) {
      var re = new RegExp("\\s" + pair[0] + "\\s", "gi");
      phrase = phrase.replace(re, " " + pair[1] + " ");
    });
    NOTE_MULTIPLIERS.forEach(function (pair) {
      var re = new RegExp("\\s" + pair[0] + "\\s", "gi");
      phrase = phrase.replace(re, " " + pair[1] + " ");
    });
    NOTE_PUNCT.forEach(function (pair) {
      var re = new RegExp("[^\\S\\n]" + pair[0] + "[^\\S\\n]", "gi");
      var mark;
      if (pair[1] === " " || pair[1] === "\n") mark = pair[1];
      else if (/^[xх/=+\-—]$/i.test(pair[1])) mark = " " + pair[1] + " ";
      else if (pair[1] === "(" || pair[1] === "\"") mark = " " + pair[1];
      else if (pair[1] === ")") mark = pair[1] + " ";
      else mark = pair[1] + " ";
      phrase = phrase.replace(re, mark);
    });
    return trimNoteEdges(phrase.replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/(\d)\s+%/g, "$1%"));
  }

  function fractionWidth(denom) {
    if (denom === 10) return 1;
    if (denom === 100) return 2;
    return 3;
  }

  function formatDecimal(intPart, fracPart, denom) {
    var whole = Number(intPart) || 0;
    var frac = Number(fracPart) || 0;
    if (denom > 0 && frac >= denom) {
      whole += Math.floor(frac / denom);
      frac = frac % denom;
    }
    if (!denom || frac === 0) return String(whole);
    var digits = String(frac);
    var width = fractionWidth(denom);
    while (digits.length < width) digits = "0" + digits;
    digits = digits.replace(/0+$/, "");
    return digits ? whole + "," + digits : String(whole);
  }

  function replaceSpokenFractions(text) {
    var phrase = String(text || "");
    phrase = phrase.replace(/(\d+)\s+цел(?:ых|ая|ые)\s+(\d+)\s+(десят(?:ых|ая|ые)|сот(?:ых|ая|ые)|тысячн(?:ых|ая|ые))/gi, function (all, whole, frac, unit) {
      var denom = /^десят/i.test(unit) ? 10 : /^сот/i.test(unit) ? 100 : 1000;
      return formatDecimal(whole, frac, denom);
    });
    phrase = phrase.replace(/(\d+)\s+(десят(?:ых|ая|ые)|сот(?:ых|ая|ые)|тысячн(?:ых|ая|ые))/gi, function (all, frac, unit) {
      var denom = /^десят/i.test(unit) ? 10 : /^сот/i.test(unit) ? 100 : 1000;
      return formatDecimal(0, frac, denom);
    });
    phrase = phrase.replace(/(\d+)\s*,\s*(\d+)/g, "$1,$2");
    phrase = phrase.replace(/(\d+)\.(\d+)/g, "$1,$2");
    return phrase;
  }

  function isNumberToken(word) {
    var key = String(word || "").toLowerCase().replace(/ё/g, "е");
    if (/^\d+$/.test(key)) return true;
    if (key === "тысяча" || key === "тысячи" || key === "тысяч") return true;
    return wordValue(key) != null;
  }

  function replaceSpokenNumbers(text) {
    var parts = String(text || "")
      .replace(/([^\s\n])-/g, "$1 -")
      .replace(/-([^\s\n])/g, "- $1")
      .split(/(\n|[^\S\n]+|[,.:;!?…«»%\-+=—"()])/);
    var out = [];
    var run = [];
    function flush() {
      if (!run.length) return;
      var parsed = parseRussianNumber(run.join(" "));
      var piece = parsed || run.join(" ");
      if (out.length && !/\s$/.test(String(out[out.length - 1])) && !/[,.:;!?…«]$/.test(String(out[out.length - 1]))) {
        out.push(" ");
      }
      out.push(piece);
      run = [];
    }
    parts.forEach(function (part) {
      if (!part) return;
      if (part === "\n") {
        flush();
        out.push("\n");
        return;
      }
      if (/^[^\S\n]+$/.test(part)) {
        if (!run.length) out.push(part);
        return;
      }
      if (/^[,.:;!?…«»%\-+=—"()]$/.test(part)) {
        flush();
        if (/^[-+=—]$/.test(part) && out.length && !/[\s\n]$/.test(String(out[out.length - 1]))) out.push(" ");
        out.push(part);
        if (/^[-+=—]$/.test(part)) out.push(" ");
        return;
      }
      if (isNumberToken(part)) {
        if (run.length) run.push(part);
        else run.push(part);
        return;
      }
      flush();
      if (out.length && !/[\s\n]$/.test(String(out[out.length - 1])) && !/^[,.:;!?…%\-+=—"()]/.test(part)) out.push(" ");
      out.push(part);
    });
    flush();
    return trimNoteEdges(out.join("").replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/[^\S\n]+([,.:;!?…%/"()])/g, "$1"));
  }

  function normalizeNoteSymbols(text) {
    return String(text || "")
      .replace(/(\d)\s*\/\s*(\d)/g, "$1/$2")
      .replace(/\(\s+/g, "(")
      .replace(/\s+\)/g, ")")
      .replace(/"\s*(.*?)\s*"/g, "\"$1\"")
      .replace(/(\d)\s+%/g, "$1%");
  }

  function liveNoteLine(text) {
    var phrase = trimNoteEdges(String(text || "").replace(/[^\S\n]+/g, " "));
    if (!phrase) return "";
    phrase = replaceSpokenPunctuation(phrase);
    phrase = replaceSpokenNumbers(phrase);
    phrase = replaceSpokenFractions(phrase);
    return trimNoteEdges(normalizeNoteSymbols(phrase));
  }

  function liveNoteText(text) {
    var raw = String(text || "");
    if (!raw.trim()) return "";
    return raw.split("\u001e").map(function (chunk) {
      return chunk.split("\n").map(liveNoteLine).join("\n");
    }).join("\u001e").replace(/^\u001e+|\u001e+$/g, "");
  }

  function recordingNoteText(text) {
    var raw = String(text || "");
    if (!raw.trim()) return "";
    return joinNoteUtterances(
      raw.split("\u001e").map(function (chunk) {
        return chunk.split("\n").map(liveNoteLine).join("\n");
      })
    );
  }

  function joinNoteUtterances(parts) {
    var acc = "";
    parts.forEach(function (part) {
      var piece = String(part || "");
      if (!piece) return;
      if (!acc) {
        acc = piece;
        return;
      }
      if (/\n$/.test(acc) || /^\n/.test(piece)) acc += piece;
      else acc = acc.replace(/[^\S\n]+$/g, "") + " " + piece.replace(/^[^\S\n]+/g, "");
    });
    return acc;
  }

  function polishNoteText(text) {
    var raw = String(text || "");
    if (!raw.trim()) return "";
    var polished = raw.split("\u001e").map(function (chunk) {
      var live = liveNoteLine(chunk);
      if (!live) return "";
      return live.split("\n").map(function (line) {
        var piece = trimNoteEdges(line);
        if (!piece) return "";
        return punctuateNote(correctNoteWords(piece));
      }).join("\n");
    });
    return joinNoteUtterances(polished);
  }

  function applyLanguageTool(text, matches) {
    var next = String(text || "");
    var list = Array.isArray(matches) ? matches.slice() : [];
    list.sort(function (a, b) { return (b.offset || 0) - (a.offset || 0); });
    list.forEach(function (match) {
      var repl = match && match.replacements && match.replacements[0] && match.replacements[0].value;
      if (!repl || match.offset == null || match.length == null) return;
      next = next.slice(0, match.offset) + repl + next.slice(match.offset + match.length);
    });
    return next;
  }

  function refineNoteText(text) {
    var local = polishNoteText(text);
    if (!local || typeof fetch !== "function") return Promise.resolve(local);
    var body = "language=ru-RU&text=" + encodeURIComponent(local);
    return fetch("https://api.languagetool.org/v2/check", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body
    }).then(function (response) {
      if (!response || !response.ok) return local;
      return response.json().then(function (data) {
        var fixed = applyLanguageTool(local, data && data.matches);
        return polishNoteText(fixed) || local;
      });
    }).catch(function () { return local; });
  }

  function resultText(detail) {
    if (!detail) return "";
    if (detail.result && typeof detail.result.text === "string") return detail.result.text;
    if (typeof detail.text === "string") return detail.text;
    if (detail.partial && typeof detail.partial === "string") return detail.partial;
    if (detail.result && typeof detail.result.partial === "string") return detail.result.partial;
    return "";
  }

  function stopTracks(stream) {
    if (!stream) return;
    stream.getTracks().forEach(function (track) {
      try { track.stop(); } catch (e) { /* ignore */ }
    });
  }

  function stopActive(finalize) {
    var session = active;
    if (!session) return Promise.resolve("");
    active = null;
    if (session.silenceTimer) window.clearInterval(session.silenceTimer);
    if (session.maxTimer) window.clearTimeout(session.maxTimer);
    try { session.processor.disconnect(); } catch (e) { /* ignore */ }
    try { session.source.disconnect(); } catch (e) { /* ignore */ }
    try { session.mute.disconnect(); } catch (e) { /* ignore */ }
    stopTracks(session.stream);
    try { session.context.close(); } catch (e) { /* ignore */ }

    if (!finalize) {
      try { session.recognizer.remove(); } catch (e) { /* ignore */ }
      return Promise.resolve("");
    }

    return new Promise(function (resolve) {
      var done = false;
      function finish(text) {
        if (done) return;
        done = true;
        try { session.recognizer.remove(); } catch (e) { /* ignore */ }
        var full = session.accumulate && typeof session.transcript === "function"
          ? session.transcript()
          : String(text || session.lastText || "");
        resolve(String(full || "").replace(/^[^\S\n]+|[^\S\n]+$/g, ""));
      }
      session.recognizer.addEventListener("result", function (event) {
        if (session.accumulate && typeof session.transcript === "function") {
          finish(session.transcript());
          return;
        }
        finish(resultText(event.detail) || session.lastText);
      });
      try {
        session.recognizer.retrieveFinalResult();
      } catch (e) {
        finish(session.lastText);
        return;
      }
      window.setTimeout(function () { finish(session.lastText); }, 1600);
    });
  }

  function startListening(handlers) {
    handlers = handlers || {};
    var maxListenMs = Number(handlers.maxListenMs) > 0 ? Number(handlers.maxListenMs) : 10000;
    var silenceMs = handlers.silenceMs == null ? 1400 : Number(handlers.silenceMs);
    var utterancePauseMs = Number(handlers.utterancePauseMs) > 0 ? Number(handlers.utterancePauseMs) : 0;
    if (active) return stopActive(true);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return Promise.reject(new Error("mic unavailable"));
    }
    var AudioCtx = window.AudioContext || window.webkitAudioContext;
    var context = new AudioCtx();
    var resume = context.state === "suspended" ? context.resume() : Promise.resolve();
    var mic = navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      video: false
    });
    return Promise.all([resume, mic, ensureModel()]).then(function (ready) {
      var stream = ready[1];
      var model = ready[2];
      if (!model) throw new Error("model");
      return Promise.resolve().then(function () {
          var recognizer = new model.KaldiRecognizer(context.sampleRate || 48000);
          var session = {
            stream: stream,
            context: context,
            recognizer: recognizer,
            lastText: "",
            heard: false,
            lastVoiceAt: Date.now(),
            silenceTimer: 0,
            maxTimer: 0,
            source: null,
            processor: null,
            mute: null,
            accumulate: Boolean(handlers.accumulate),
            committedParts: [],
            partialRaw: "",
            pauseArmed: false,
            transcript: null
          };
          session.transcript = function () {
            var parts = session.committedParts.slice();
            if (session.partialRaw) parts.push(session.partialRaw);
            return parts.join("\u001e");
          };
          function emitNote(text) {
            session.lastText = text;
            if (typeof handlers.onPartial === "function") handlers.onPartial(text);
          }
          function noteText(text) {
            text = String(text || "").trim();
            if (!text) return;
            session.heard = true;
            session.lastVoiceAt = Date.now();
            session.pauseArmed = true;
            if (!session.accumulate) {
              emitNote(text);
              return;
            }
            session.partialRaw = text;
            emitNote(session.transcript());
          }
          function commitUtterance(text) {
            text = String(text || "").trim();
            session.heard = true;
            session.lastVoiceAt = Date.now();
            session.pauseArmed = true;
            if (!session.accumulate) {
              if (text) emitNote(text);
              return;
            }
            var piece = text || session.partialRaw;
            if (piece) session.committedParts.push(piece);
            session.partialRaw = "";
            var full = session.transcript();
            if (full) emitNote(full);
          }
          recognizer.addEventListener("partialresult", function (event) {
            noteText(resultText(event.detail));
          });
          recognizer.addEventListener("result", function (event) {
            commitUtterance(resultText(event.detail));
          });
          var source = context.createMediaStreamSource(stream);
          var processor = context.createScriptProcessor(4096, 1, 1);
          var mute = context.createGain();
          mute.gain.value = 0;
          processor.onaudioprocess = function (event) {
            if (active !== session) return;
            try {
              recognizer.acceptWaveformFloat(event.inputBuffer.getChannelData(0), context.sampleRate);
            } catch (e) { /* ignore */ }
          };
          source.connect(processor);
          processor.connect(mute);
          mute.connect(context.destination);
          session.source = source;
          session.processor = processor;
          session.mute = mute;
          active = session;
          if (silenceMs > 0 || (session.accumulate && utterancePauseMs > 0)) {
            session.silenceTimer = window.setInterval(function () {
              if (active !== session || !session.heard) return;
              var idleFor = Date.now() - session.lastVoiceAt;
              if (session.accumulate && utterancePauseMs > 0 && session.pauseArmed && idleFor >= utterancePauseMs) {
                session.pauseArmed = false;
                if (session.partialRaw) {
                  session.committedParts.push(session.partialRaw);
                  session.partialRaw = "";
                }
                var paused = session.transcript();
                if (paused) emitNote(paused);
                if (typeof handlers.onUtterancePause === "function") handlers.onUtterancePause(paused);
                return;
              }
              if (silenceMs > 0 && idleFor >= silenceMs) {
                if (typeof handlers.onSilence === "function") handlers.onSilence();
              }
            }, 200);
          }
          session.maxTimer = window.setTimeout(function () {
            if (active !== session) return;
            if (typeof handlers.onSilence === "function") handlers.onSilence();
          }, maxListenMs);
          if (typeof handlers.onStart === "function") handlers.onStart();
          return "";
        }).catch(function (error) {
          stopTracks(stream);
          try { context.close(); } catch (e) { /* ignore */ }
          throw error;
        });
    }).catch(function (error) {
      mic.then(function (stream) { stopTracks(stream); }).catch(function () { /* ignore */ });
      try { context.close(); } catch (e) { /* ignore */ }
      throw error;
    });
  }

  window.BTCA_VOICE = {
    preload: function () {
      return ensureModel().then(function () { return true; }).catch(function () { return false; });
    },
    isListening: function () { return Boolean(active); },
    start: startListening,
    stop: function () { return stopActive(true); },
    cancel: function () { return stopActive(false); },
    normalizeSearchPhrase: normalizeSearchPhrase,
    liveNoteText: liveNoteText,
    recordingNoteText: recordingNoteText,
    polishNoteText: polishNoteText,
    refineNoteText: refineNoteText
  };
})();
