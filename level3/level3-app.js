(function () {
  "use strict";

  var DB = window.BTCA_LEVEL3_DB;
  var BAZA = window.BTCA_LEVEL3_BAZA;
  var VERSION = "10.1.235";
  var BRANDING_UP = "branding/up.png";
  var BRANDING_UP_LIST = "branding/up_list.png";
  var BRANDING_BAZA = "branding/baza.png";
  var BRANDING_INFO = "branding/info.png";
  var BRANDING_CLEAR = "branding/clear.png";
  var BRANDING_MIC_IDLE = "branding/micr_0_.png";
  var BRANDING_MIC_READY = "branding/micr_1_.png";
  var BRANDING_MIC_LISTEN = "branding/micr_3_.png";
  var BRANDING_CLIP = "branding/clip.png";
  var BRANDING_GAL = "branding/gal.png";
  var TRAILING_SLOT_W = 112;
  var NAV_FILTER_ALL = "all";
  var POLEZ_ALL = "all";
  var POLEZ_DICT_ID = "dict";
  var PICK_DELAY_MS = 1500;
  var PICKER_ROW_SIMPLE = 40;
  var PICKER_ROW_GROUP = 40;
  var PICKER_ROW_IMPORT = 64;
  var PICKER_LIST_PAD = 4;
  var SCREEN_EDGE_GUTTER = 4;
  var SWIPE_DISTANCE_PX = 56;
  var SWIPE_HORIZONTAL_DOMINANCE = 1.6;

  /** Mac PWA: широкий UI как Windows — без iOS portrait/«←» chrome. */
  function isMacDesktopUi() {
    return typeof document !== "undefined" &&
      document.body &&
      document.body.classList.contains("btca-mac-desktop");
  }

  function bindHorizontalSwipe(el, handlers) {
    if (!el || !handlers) return;
    var startX = 0;
    var startY = 0;
    var tracking = false;
    el.addEventListener("touchstart", function (event) {
      if (!event.touches || event.touches.length !== 1) return;
      var t = event.target;
      // Не перехватывать жесты на <video> / controls — иначе не играет медиа
      if (t && (t.closest && (t.closest("video") || t.closest("audio")))) {
        tracking = false;
        return;
      }
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      tracking = true;
    }, { passive: true });
    el.addEventListener("touchend", function (event) {
      if (!tracking) return;
      tracking = false;
      var touch = event.changedTouches && event.changedTouches[0];
      if (!touch) return;
      var dx = touch.clientX - startX;
      var dy = touch.clientY - startY;
      if (Math.abs(dx) < 12 || Math.abs(dx) <= Math.abs(dy) * SWIPE_HORIZONTAL_DOMINANCE) return;
      if (dx >= SWIPE_DISTANCE_PX && handlers.onSwipeRight) handlers.onSwipeRight();
      else if (dx <= -SWIPE_DISTANCE_PX && handlers.onSwipeLeft) handlers.onSwipeLeft();
    }, { passive: true });
    bindMouseSwipe(el, handlers);
    bindTrackpadSwipe(el, handlers);
  }

  function isSwipeExcludedTarget(t) {
    return !!(t && t.closest && t.closest("video, audio, button, a, input, select, textarea, [contenteditable]"));
  }

  /** Mac/ПК: перетаскивание мышью по горизонтали = свайп пальцем. */
  function bindMouseSwipe(el, handlers) {
    if (typeof window.PointerEvent !== "function") return;
    var startX = 0;
    var startY = 0;
    var tracking = false;
    var suppressClickUntil = 0;
    el.addEventListener("pointerdown", function (event) {
      if (event.pointerType !== "mouse" || event.button !== 0) return;
      suppressClickUntil = 0;
      if (isSwipeExcludedTarget(event.target)) return;
      startX = event.clientX;
      startY = event.clientY;
      tracking = true;
    });
    el.addEventListener("pointerup", function (event) {
      if (!tracking || event.pointerType !== "mouse") return;
      tracking = false;
      var dx = event.clientX - startX;
      var dy = event.clientY - startY;
      if (Math.abs(dx) < SWIPE_DISTANCE_PX || Math.abs(dx) <= Math.abs(dy) * SWIPE_HORIZONTAL_DOMINANCE) return;
      var handler = dx > 0 ? handlers.onSwipeRight : handlers.onSwipeLeft;
      if (!handler) return;
      suppressClickUntil = Date.now() + 400;
      try {
        var selection = window.getSelection && window.getSelection();
        if (selection && selection.removeAllRanges) selection.removeAllRanges();
      } catch (e) { /* ignore */ }
      handler();
    });
    el.addEventListener("pointercancel", function () {
      tracking = false;
    });
    el.addEventListener("click", function (event) {
      if (Date.now() >= suppressClickUntil) return;
      suppressClickUntil = 0;
      event.preventDefault();
      event.stopPropagation();
    }, true);
    el.addEventListener("dragstart", function (event) {
      if (tracking) event.preventDefault();
    });
  }

  function hasHorizontalScroll(from, stopAt) {
    var node = from;
    while (node && node !== stopAt && node.nodeType === 1) {
      if (node.scrollWidth > node.clientWidth + 1) {
        var ox = window.getComputedStyle(node).overflowX;
        if (ox === "auto" || ox === "scroll") return true;
      }
      node = node.parentNode;
    }
    return false;
  }

  /**
   * Тачпад Mac: горизонтальный жест двумя пальцами приходит как wheel с deltaX.
   * При «естественной» прокрутке движение пальцев вправо даёт deltaX < 0.
   * После срабатывания поток инерции гасится до паузы между событиями.
   */
  function bindTrackpadSwipe(el, handlers) {
    var TRACKPAD_SWIPE_PX = 90;
    var GESTURE_GAP_MS = 300;
    var accum = 0;
    var lastWheelAt = 0;
    var locked = false;
    el.addEventListener("wheel", function (event) {
      if (event.ctrlKey) return;
      var dx = event.deltaX;
      var dy = event.deltaY;
      if (Math.abs(dx) <= Math.abs(dy) * SWIPE_HORIZONTAL_DOMINANCE) return;
      if (hasHorizontalScroll(event.target, el.parentNode)) return;
      if (!handlers.onSwipeRight && !handlers.onSwipeLeft) return;
      if (event.cancelable) event.preventDefault();
      var now = Date.now();
      var newGesture = now - lastWheelAt > GESTURE_GAP_MS;
      lastWheelAt = now;
      if (locked && !newGesture) return;
      locked = false;
      if (newGesture) accum = 0;
      accum += event.deltaMode === 1 ? dx * 16 : dx;
      if (accum <= -TRACKPAD_SWIPE_PX && handlers.onSwipeRight) {
        accum = 0;
        locked = true;
        handlers.onSwipeRight();
      } else if (accum >= TRACKPAD_SWIPE_PX && handlers.onSwipeLeft) {
        accum = 0;
        locked = true;
        handlers.onSwipeLeft();
      }
    }, { passive: false });
  }

  /** Двойной тап / dblclick → как кнопка «Назад». */
  function bindDoubleTapBack(el, onBack) {
    if (!el || typeof onBack !== "function") return;
    var lastTap = 0;
    el.addEventListener("dblclick", function (e) {
      e.preventDefault();
      onBack();
    });
    el.addEventListener(
      "touchend",
      function (event) {
        if (!event.changedTouches || event.changedTouches.length !== 1) return;
        var t = event.target;
        if (t && t.closest && (t.closest("video") || t.closest("audio") || t.closest("button") || t.closest("a"))) {
          return;
        }
        var now = Date.now();
        if (now - lastTap < 320) {
          lastTap = 0;
          onBack();
          return;
        }
        lastTap = now;
      },
      { passive: true }
    );
  }

  function bindBackGestures(el, onBack, swipeExtra) {
    if (!el || typeof onBack !== "function") return;
    var handlers = { onSwipeLeft: onBack };
    if (swipeExtra && typeof swipeExtra.onSwipeRight === "function") {
      handlers.onSwipeRight = swipeExtra.onSwipeRight;
    }
    bindHorizontalSwipe(el, handlers);
    bindDoubleTapBack(el, onBack);
  }

  function openNavExerciseImage(payload) {
    openExerciseImage({
      exerciseValue: payload.exerciseValue,
      title: payload.title,
      returnTo: "nav",
      step: "portrait",
    });
  }

  var SHEETS = [
    { key: "forma", label: "Форма", title: "Форма ввода" },
    { key: "baza", label: "База", title: "База данных" },
    { key: "nav", label: "Упражнения", title: "Упражнения" },
    { key: "polez", label: "Полезности", title: "Полезности" },
  ];

  var bootPromise = null;
  var booted = false;

  function syncUiFromDb() {
    if (DB && DB.getUiState) state.ui = DB.getUiState();
  }

  function applyUiPatch(patch) {
    if (!DB || !DB.patchUiState) return;
    DB.patchUiState(patch);
    syncUiFromDb();
  }
  var state = {
    root: null,
    ui: null,
    data: {
      exercises: [],
      polezCatalog: [],
      polezNavCatalog: { sections: [] },
      polezSourceIndex: {},
      polezLinks: [],
      polezDescriptions: {},
    },
    formaFlags: {},
    bazaStats: { empty: true, fillText: "пуста", hasOwn: false, hasForeign: false },
    bazaRows: [],
    bazaExpandedRows: [],
    bazaOwnKeys: [],
    bazaForeignKeys: [],
    bazaForeignAvailable: false,
    bazaImportLabelId: "",
    bazaOwnEmpty: true,
    bazaNoExercisesInPeriod: false,
    bazaRuleTasks: [],
    bazaMenuOpen: false,
    bazaDeleteSubmenuOpen: false,
    bazaImportSubmenuOpen: false,
    bazaDeleteConfirm: null,
    bazaIdentifierMode: null,
    bazaIdentifierDraft: "",
    bazaIdentifierError: "",
    bazaExportConfirmStep: null,
    bazaExportUserId: "",
    bazaUserFileId: "",
    bazaToast: null,
    bazaToastTimer: null,
    pickTimer: null,
    mounted: false,
  };

  function escapeHtml(v) {
    return String(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* Как в «О проекте» / Описаниях: <b>/<i>, *текст*, ссылки; перевод строк → <br> */
  function renderSheetInfoRichText(value) {
    var html = escapeHtml(value)
      .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/gi, "<strong>$1</strong>")
      .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/gi, "<em>$1</em>")
      .replace(
        /&lt;a href=&quot;([^&]+)&quot;&gt;([\s\S]*?)&lt;\/a&gt;/g,
        '<a href="$1" target="_blank" rel="noopener noreferrer">$2</a>'
      )
      .replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>")
      .replace(/\n/g, "<br>");
    html = html.replace(
      /(^|[^">])(https?:\/\/[^\s<]+)/g,
      function (_m, prefix, url) {
        var clean = url.replace(/[.,;:!?)]+$/, "");
        var trail = url.slice(clean.length);
        return (
          prefix +
          '<a href="' +
          clean +
          '" target="_blank" rel="noopener noreferrer">' +
          clean +
          "</a>" +
          trail
        );
      }
    );
    return html;
  }

  /** Тексты Инфо с листов — public/level3/data/sheetInfo.json (fallback ниже). */
  var SHEET_INFO_BY_TAB = {
    forma: { title: "Форма ввода — Функционал", body: "В разработке..." },
    baza: { title: "База данных — Функционал", body: "В разработке..." },
    nav: { title: "Упражнения — Функционал", body: "В разработке..." },
    polez: { title: "Полезности — Функционал", body: "В разработке..." },
  };

  function formatIsoDateAsDdMmYyyy(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
    return m ? m[3] + "-" + m[2] + "-" + m[1] : iso;
  }

  function numericB5(b5) {
    if (typeof b5 === "number" && Number.isFinite(b5)) return b5;
    if (typeof b5 === "string") {
      if (b5.indexOf("Тест") === 0) return null;
      var n = Number(b5);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  function b5FromSelectValue(selValue) {
    var s = String(selValue || "").trim();
    if (s.indexOf("Тест") === 0) return s;
    var n = Number(s);
    return Number.isFinite(n) ? n : s;
  }


  var FORMA_LEVEL3_DEFAULT_EXERCISE = "10";
  var NAV_SECTION_FILTER_ALL = "all";
  var NAV_TRAINING_KIND_ORDER = [
    "1. Тренировка чужих прямых",
    "2. Тренировка чужих на резке",
    "3. Тренировка свояков",
    "4. Тренировка отыгрышей",
    "5. Тренировка выходов",
    "6. Тренировка одиночными",
    "7. Игровые тренировки",
    "8. Тренировочные тесты",
  ];

  function exerciseSectionNameL2(b5) {
    if (typeof b5 === "string" && b5.indexOf("Тест") === 0) return "8. Тренировочные тесты";
    var n = numericB5(b5);
    if (n === null || !Number.isFinite(n)) return "—";
    if (n >= 1 && n <= 5) return "1. Тренировка чужих прямых";
    if (n >= 6 && n <= 13) return "2. Тренировка чужих на резке";
    if (n >= 14 && n <= 22) return "3. Тренировка свояков";
    if (n === 23) return "4. Тренировка отыгрышей";
    if (n === 24) return "5. Тренировка выходов";
    if (n >= 25 && n <= 30) return "6. Тренировка одиночными";
    if (n >= 31 && n <= 32) return "7. Игровые тренировки";
    return "8. Тренировочные тесты";
  }

  /** Путь к картинке упражнения в zip: chapterN/N-k.jpg (k — внутри раздела). */
  function exerciseChapterForB5(b5) {
    if (typeof b5 === "string" && b5.indexOf("Тест") === 0) return 8;
    var n = numericB5(b5);
    if (n === null || !Number.isFinite(n)) return 0;
    if (n >= 1 && n <= 5) return 1;
    if (n >= 6 && n <= 13) return 2;
    if (n >= 14 && n <= 22) return 3;
    if (n === 23) return 4;
    if (n === 24) return 5;
    if (n >= 25 && n <= 30) return 6;
    if (n >= 31 && n <= 32) return 7;
    return 0;
  }

  /** Локальный индекс картинки внутри chapter (не сквозной номер упражнения). */
  function exerciseImageLocalIndex(n) {
    var nn = Math.trunc(n);
    if (nn >= 1 && nn <= 5) return nn;
    if (nn >= 6 && nn <= 13) return nn - 5;
    if (nn >= 14 && nn <= 22) return nn - 13;
    if (nn === 23) return 1;
    if (nn === 24) return 1;
    if (nn >= 25 && nn <= 30) return nn - 24;
    if (nn >= 31 && nn <= 32) return nn - 30;
    return 0;
  }

  function test5to8(b5) {
    return b5 === "Тест5" || b5 === "Тест6" || b5 === "Тест7" || b5 === "Тест8";
  }

  function tests1to7(b5) {
    return ["Тест1", "Тест2", "Тест3", "Тест4", "Тест5", "Тест6", "Тест7"].indexOf(String(b5)) >= 0;
  }

  function orC11to14(b5) {
    var n = numericB5(b5);
    if (n !== null) {
      if (n >= 12 && n <= 25) return true;
      if (n >= 26 && n <= 32) return true;
    }
    return b5 === "Тест1" || b5 === "Тест2" || b5 === "Тест3" || b5 === "Тест4" || test5to8(b5);
  }

  function orC15to16(b5) {
    var n = numericB5(b5);
    if (n === 6 || n === 7) return true;
    if (n !== null && n >= 12 && n <= 32) return true;
    return b5 === "Тест1" || b5 === "Тест2" || b5 === "Тест3" || b5 === "Тест4" || test5to8(b5);
  }

  function taskActiveFormL1(b5, task) {
    if (b5 === "" || b5 == null) return false;
    var n = numericB5(b5);
    if (n === 6 || n === 7) return task >= 1 && task <= 10;
    if (task === 1) return true;
    if (task === 2) return !(n === 25 || n === 32 || b5 === "Тест2" || b5 === "Тест8");
    if (task === 3 || task === 4) {
      return !(n === 22 || n === 23 || n === 25 || n === 28 || n === 32 || b5 === "Тест2" || b5 === "Тест8");
    }
    if (task === 5) {
      return !(
        n === 22 || n === 23 || n === 25 || n === 27 || n === 31 || n === 28 || n === 32 ||
        b5 === "Тест1" || b5 === "Тест2" || b5 === "Тест8"
      );
    }
    if (task === 6) {
      return !(
        n === 13 || n === 22 || n === 23 || n === 25 || n === 27 || n === 28 || n === 31 || n === 32 ||
        b5 === "Тест1" || b5 === "Тест2" || b5 === "Тест8"
      );
    }
    if (task === 7 || task === 8 || task === 9) return !orC11to14(b5);
    if (task === 10 || task === 11 || task === 12) return !orC15to16(b5);
    return false;
  }

  function requiredStrikesFormL1(b5, task) {
    if (!taskActiveFormL1(b5, task)) return null;
    var n = numericB5(b5);
    if (n === 6 || n === 7) return 15;
    if (task <= 2) {
      if (n === 26) return 15;
      if (n === 28) return 25;
      if (n === 32) return 40;
      if (b5 === "Тест8") return 80;
      if (tests1to7(b5)) return 30;
      return 15;
    }
    if (task >= 3 && task <= 9) {
      if (n === 26) return 15;
      if (n === 32) return 40;
      if (b5 === "Тест8") return 80;
      if (tests1to7(b5)) return 30;
      return 15;
    }
    if (task === 10) {
      if (n === 26) return 10;
      if (n === 32) return 40;
      if (b5 === "Тест8") return 80;
      if (tests1to7(b5)) return 30;
      return 15;
    }
    if (task === 11 || task === 12) {
      if (n === 26) return 15;
      if (n === 32) return 40;
      if (b5 === "Тест8") return 80;
      if (tests1to7(b5)) return 30;
      return 15;
    }
    return null;
  }

  function exerciseRulesL1(b5) {
    var requiredByTask = [];
    for (var task = 1; task <= 12; task += 1) requiredByTask.push(requiredStrikesFormL1(b5, task));
    return { requiredByTask: requiredByTask };
  }

  function activeTaskCountL2(b5) {
    var count = 0;
    for (var task = 1; task <= 12; task += 1) {
      if (taskActiveFormL1(b5, task)) count += 1;
    }
    return count;
  }

  function taskNumbersForExercise(exerciseKey) {
    var rules = exerciseRulesL1(b5FromSelectValue(exerciseKey));
    var out = [];
    for (var i = 0; i < rules.requiredByTask.length; i += 1) {
      if (rules.requiredByTask[i] != null) out.push(i + 1);
    }
    return out;
  }

  function sectionForDbKey(exerciseKey) {
    return exerciseSectionNameL2(b5FromSelectValue(exerciseKey));
  }

  function buildNavSectionOptions() {
    var opts = [{ value: NAV_SECTION_FILTER_ALL, label: "Все" }];
    var present = {};
    state.data.exercises.forEach(function (it) {
      if (it.section && it.section !== "—") present[it.section] = true;
    });
    NAV_TRAINING_KIND_ORDER.forEach(function (sec) {
      if (present[sec]) opts.push({ value: sec, label: sec });
    });
    Object.keys(present).forEach(function (sec) {
      if (NAV_TRAINING_KIND_ORDER.indexOf(sec) < 0) opts.push({ value: sec, label: sec });
    });
    return opts;
  }

  function buildNavExercisePickerOptions(sectionKey) {
    if (sectionKey !== NAV_SECTION_FILTER_ALL) {
      var scoped = [{ value: NAV_FILTER_ALL, label: "Все" }];
      state.data.exercises.forEach(function (it) {
        if (it.section === sectionKey) scoped.push({ value: it.value, label: it.label });
      });
      return scoped;
    }
    var bySection = {};
    state.data.exercises.forEach(function (it) {
      var sec = it.section || "—";
      if (!bySection[sec]) bySection[sec] = [];
      bySection[sec].push({ value: it.value, label: it.label });
    });
    var secOrder = NAV_TRAINING_KIND_ORDER.filter(function (s) { return bySection[s]; });
    var extraSections = Object.keys(bySection).filter(function (s) {
      return NAV_TRAINING_KIND_ORDER.indexOf(s) < 0;
    });
    extraSections.sort(function (a, b) { return a.localeCompare(b, "ru"); });
    extraSections.forEach(function (s) { secOrder.push(s); });
    var grouped = [];
    secOrder.forEach(function (sec) {
      grouped.push({ value: "__group:" + sec, label: sec, groupHeader: true, sectionHeader: true });
      bySection[sec].forEach(function (row) { grouped.push(row); });
    });
    return grouped;
  }

  function filterNavCardItems(sectionKey, exerciseFilterKey) {
    if (exerciseFilterKey !== NAV_FILTER_ALL) {
      return state.data.exercises.filter(function (it) { return it.value === exerciseFilterKey; });
    }
    if (sectionKey !== NAV_SECTION_FILTER_ALL) {
      return state.data.exercises.filter(function (it) { return it.section === sectionKey; });
    }
    return state.data.exercises.slice();
  }

  function sectionKeyForExerciseValue(exerciseValue) {
    var sec = exerciseSectionNameL2(b5FromSelectValue(exerciseValue));
    return sec === "—" ? NAV_SECTION_FILTER_ALL : sec;
  }

  function labelForNavSection(sectionKey, options) {
    var row = options.filter(function (o) { return o.value === sectionKey; })[0];
    return row ? row.label : "Все";
  }

  function bazaExercisePickerValue(exercise, dataSource) {
    var FOREIGN = BAZA ? BAZA.BAZA_FOREIGN_DATA : "__foreign_data__";
    var ALL = BAZA ? BAZA.BAZA_EXERCISE_ALL : "all";
    if (exercise === FOREIGN) return FOREIGN;
    if (exercise === ALL && dataSource === "foreign") return FOREIGN;
    return exercise;
  }

  function buildBazaExercisePickerOptions() {
    if (!BAZA) return [{ value: "all", label: "Все" }];
    var BAZA_ALL = BAZA.BAZA_EXERCISE_ALL;
    var BAZA_FOREIGN = BAZA.BAZA_FOREIGN_DATA;
    var GROUP_OWN = BAZA.BAZA_GROUP_OWN;
    var GROUP_FOREIGN = BAZA.BAZA_GROUP_FOREIGN;
    var ownKeys = state.bazaOwnKeys;
    var foreignKeys = state.bazaForeignKeys;
    var foreignAvailable = state.bazaForeignAvailable;
    var importId = state.bazaImportLabelId;
    var ownDbEmpty = state.bazaOwnEmpty;
    var out = [];

    function appendExerciseRows(source, keys) {
      var bySection = {};
      keys.forEach(function (key) {
        var section = sectionForDbKey(key);
        if (!section || section === "—") {
          out.push({ value: key, label: labelForExerciseValue(key), source: source });
          return;
        }
        if (!bySection[section]) bySection[section] = [];
        bySection[section].push(key);
      });
      Object.keys(bySection).forEach(function (section) {
        out.push({ value: "__section:" + source + ":" + section, label: section, groupHeader: true, sectionHeader: true });
        bySection[section].forEach(function (key) {
          out.push({ value: key, label: labelForExerciseValue(key), source: source });
        });
      });
    }

    if (ownDbEmpty) {
      /* Раздел «Текущие» не показываем, если своих данных нет (У2). */
    } else {
      out.push({ value: GROUP_OWN, label: "--- ТЕКУЩИЕ ---", groupHeader: true });
      out.push({ value: BAZA_ALL, label: "Все", source: "own" });
      appendExerciseRows("own", ownKeys);
    }

    if (foreignAvailable) {
      var importIdStr = String(importId || "").trim();
      out.push({
        value: GROUP_FOREIGN,
        label: BAZA.buildBazaImportGroupLabel(),
        groupHeader: true,
        importHeader: true,
        importId: importIdStr,
        source: "foreign",
      });
      out.push({ value: BAZA_FOREIGN, label: "Все", source: "foreign" });
      appendExerciseRows("foreign", foreignKeys);
    }
    return out;
  }

  function bazaExerciseFaceLabel(exercise, dataSource, disabled, options) {
    if (disabled) return "---";
    if (exercise === "all" || exercise === "__foreign_data__") return "Все";
    var opts = options || buildBazaExercisePickerOptions();
    var row = opts.filter(function (o) {
      return !o.groupHeader && o.value === exercise && (o.source || dataSource) === dataSource;
    })[0];
    return row ? row.label : labelForExerciseValue(exercise);
  }

  function isBazaExerciseSelectionValid(exercise, dataSource) {
    if (exercise === "all" || exercise === "__foreign_data__") return true;
    var keys = dataSource === "foreign" ? state.bazaForeignKeys : state.bazaOwnKeys;
    return keys.indexOf(exercise) >= 0;
  }

  function formaBannerText() {
    return exerciseSectionNameL2(b5FromSelectValue(state.ui.exerciseValue));
  }


  function parseNonNegativeInt(raw) {
    var s = String(raw || "").trim();
    if (!s) return null;
    if (!/^\d+$/.test(s)) return NaN;
    return Number(s);
  }

  function exerciseOptionLabel(b5) {
    var testMatch = typeof b5 === "string" ? /^Тест\s*(\d+)$/i.exec(b5) : null;
    if (testMatch) return "8-" + testMatch[1];
    var n = numericB5(b5);
    if (n === null || !Number.isFinite(n)) return String(b5);
    var chapter = exerciseChapterForB5(n);
    var local = exerciseImageLocalIndex(n);
    if (!chapter || !local) return String(Math.trunc(n));
    return chapter + "-" + local;
  }

  function optionValueForB5(b5) {
    return typeof b5 === "number" ? String(b5) : b5;
  }

  function neighborActiveOkTask(fromTask, dir, b5) {
    for (var t = fromTask + dir; t >= 1 && t <= 12; t += dir) {
      if (!taskActiveFormL1(b5, t)) continue;
      if (requiredStrikesFormL1(b5, t) === null) continue;
      return t;
    }
    return null;
  }

  function isFormaOkValueValid(okRaw, req) {
    if (req === null) return false;
    var ok = parseNonNegativeInt(okRaw);
    if (ok === null || Number.isNaN(ok)) return false;
    return ok >= 1 && ok <= req;
  }

  function syncFormaSaveButton(content, canSave) {
    var saveBtn = content.querySelector("[data-btca-forma-save]");
    if (!saveBtn) return;
    saveBtn.setAttribute("data-btca-forma-can-save", canSave ? "1" : "0");
    saveBtn.classList.toggle("btca-l1-save--disabled", !canSave);
    var icon = saveBtn.querySelector(".btca-l1-save__icon");
    var label = saveBtn.querySelector(".btca-l1-save__label");
    if (icon) icon.classList.toggle("btca-l1-save__icon--disabled", !canSave);
    if (label) label.classList.toggle("btca-l1-save__label--disabled", !canSave);
  }

  var formaOkFocusState = { task: null, blockDismissUntil: 0 };
  var formaSaveInFlight = false;
  var formaNoteDraft = { date: "", exercise: "", text: "", stored: "", hydrated: false, userEdited: false };
  var formaNoteSaveSeq = 0;
  var formaNoteVoiceBusy = false;
  var formaNoteVoiceBase = "";
  var formaNoteFieldCleared = false;
  var formaNoteVoiceTimer = null;
  var formaNoteVoiceEndsAt = 0;
  var formaSaveWatchdog = null;

  function readTaskOkFromDom(content) {
    var taskOk = {};
    if (!content) return taskOk;
    if (useFormaCustomNumpad()) {
      content.querySelectorAll("[data-btca-forma-ok-cell]").forEach(function (cell) {
        var task = cell.getAttribute("data-btca-forma-ok-cell");
        var valueEl = cell.querySelector("[data-btca-forma-ok-value]");
        var raw = valueEl ? String(valueEl.textContent || "").trim() : "";
        if (task) taskOk[String(task)] = raw.replace(/[^\d]/g, "");
      });
    } else {
      content.querySelectorAll("[data-btca-forma-ok-input]").forEach(function (input) {
        var task = input.getAttribute("data-btca-forma-ok-input");
        if (task) taskOk[String(task)] = String(input.value || "").replace(/[^\d]/g, "");
      });
    }
    return taskOk;
  }

  function mergeDomTaskOkIntoState(content) {
    if (!content) return;
    if (!content.querySelector("[data-btca-forma-ok-cell], [data-btca-forma-ok-input]")) return;
    var domTaskOk = readTaskOkFromDom(content);
    applyUiPatch({ taskOk: Object.assign({}, state.ui.taskOk || {}, domTaskOk) });
  }

  function clearFormaSaveWatchdog() {
    if (formaSaveWatchdog) {
      window.clearTimeout(formaSaveWatchdog);
      formaSaveWatchdog = null;
    }
  }

  function armFormaSaveWatchdog() {
    clearFormaSaveWatchdog();
    formaSaveWatchdog = window.setTimeout(function () {
      formaSaveWatchdog = null;
      if (!formaSaveInFlight) return;
      formaSaveInFlight = false;
      state.formaFlags.statusOverride = { text: "Ошибка записи", tone: "error" };
      renderTitleBar();
    }, 8000);
  }

  function markFormaNumpadInteraction() {
    formaOkFocusState.blockDismissUntil = Date.now() + 450;
  }

  function shouldBlockFormaNumpadDismiss() {
    return Date.now() < formaOkFocusState.blockDismissUntil;
  }

  function isAppleTouchDevice() {
    var ua = navigator.userAgent || "";
    return /iPhone|iPad|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  function useFormaCustomNumpad() {
    return isAppleTouchDevice();
  }

  function reinforceFormaOkInputKeyboard(input) {
    if (!input) return;
    input.type = "text";
    input.inputMode = "numeric";
    input.setAttribute("inputmode", "numeric");
    input.setAttribute("pattern", "[0-9]*");
    input.setAttribute("autocomplete", "off");
    input.removeAttribute("name");
    input.removeAttribute("lang");
  }

  function blurActiveField() {
    var active = document.activeElement;
    if (active && active !== document.body && typeof active.blur === "function") active.blur();
  }

  function createFormaOkInput(task, row) {
    var input = document.createElement("input");
    input.className = "btca-l1-ok-input" + (row.invalid ? " btca-l1-ok-input--invalid" : "");
    input.setAttribute("data-btca-forma-ok-input", String(task));
    input.setAttribute("autocorrect", "off");
    input.setAttribute("autocapitalize", "off");
    input.setAttribute("spellcheck", "false");
    input.setAttribute("enterkeyhint", "done");
    input.setAttribute("aria-label", "Успешные удары задача " + task);
    reinforceFormaOkInputKeyboard(input);
    input.value = row.okRaw || "";
    return input;
  }

  function mountFormaOkCellButton(slot, task, row) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btca-l1-ok-cell" + (row.invalid ? " btca-l1-ok-cell--invalid" : "");
    btn.setAttribute("data-btca-forma-ok-cell", String(task));
    btn.setAttribute("aria-label", "Успешные удары задача " + task);
    var display = document.createElement("span");
    display.className = "btca-l1-ok-display";
    display.setAttribute("data-btca-forma-ok-display", "");
    var value = document.createElement("span");
    value.className = "btca-l1-ok-value";
    value.setAttribute("data-btca-forma-ok-value", "");
    value.textContent = row.okRaw || "";
    var caret = document.createElement("span");
    caret.className = "btca-l1-ok-caret";
    caret.setAttribute("data-btca-forma-ok-caret", "");
    caret.setAttribute("aria-hidden", "true");
    caret.hidden = true;
    display.appendChild(value);
    display.appendChild(caret);
    btn.appendChild(display);
    slot.textContent = "";
    slot.appendChild(btn);
  }

  function getFormaOkInput(content, task) {
    return content.querySelector('[data-btca-forma-ok-input="' + task + '"]');
  }

  function getFormaOkCell(content, task) {
    return content.querySelector('[data-btca-forma-ok-cell="' + task + '"]');
  }

  function getFormaOkAnchor(content, task) {
    return useFormaCustomNumpad() ? getFormaOkCell(content, task) : getFormaOkInput(content, task);
  }

  function getFormaNumpad(content) {
    return content.querySelector("[data-btca-forma-numpad]");
  }

  function createFormaNumpadKey(label, value, opts) {
    opts = opts || {};
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btca-l1-forma-numpad-key";
    if (opts.action) btn.className += " btca-l1-forma-numpad-key--action";
    if (opts.enter) btn.className += " btca-l1-forma-numpad-key--enter";
    btn.setAttribute("data-btca-forma-numpad-key", value);
    if (value === "backspace") btn.setAttribute("aria-label", "Стереть");
    else if (value === "enter") btn.setAttribute("aria-label", "Ввод");
    else btn.setAttribute("aria-label", "Цифра " + label);
    if (opts.enter) {
      btn.innerHTML = '<span class="btca-l1-forma-numpad-enter-glyph" aria-hidden="true">' +
        '<span class="btca-l1-forma-numpad-enter-arrow">→</span>' +
        '<span class="btca-l1-forma-numpad-enter-bar">|</span></span>';
    } else {
      btn.textContent = label;
    }
    return btn;
  }

  function ensureFormaNumpad(content) {
    var existing = getFormaNumpad(content);
    if (existing) return existing;
    var host = content.querySelector(".btca-l1-forma");
    if (!host) return null;
    var dock = document.createElement("div");
    dock.className = "btca-l1-forma-numpad-dock";
    dock.setAttribute("data-btca-forma-numpad", "");

    var grid = document.createElement("div");
    grid.className = "btca-l1-forma-numpad-grid";
    ["1", "2", "3", "4", "5", "6", "7", "8", "9"].forEach(function (digit) {
      grid.appendChild(createFormaNumpadKey(digit, digit));
    });
    grid.appendChild(createFormaNumpadKey("⌫", "backspace", { action: true }));
    grid.appendChild(createFormaNumpadKey("0", "0"));
    grid.appendChild(createFormaNumpadKey("", "enter", { action: true, enter: true }));
    dock.appendChild(grid);

    host.appendChild(dock);
    wireFormaNumpad(content, dock);
    return dock;
  }

  function setFormaNumpadOpen(content, open) {
    var forma = content.querySelector(".btca-l1-forma");
    var dock = ensureFormaNumpad(content);
    if (!forma || !dock) return;
    forma.classList.toggle("btca-l1-forma--numpad-open", !!open);
    if (open) blurActiveField();
  }

  function closeFormaOkCell(content) {
    setFormaNumpadOpen(content, false);
    setActiveFormaOkCell(content, null);
  }

  function setActiveFormaOkCell(content, task) {
    formaOkFocusState.task = task;
    if (useFormaCustomNumpad()) {
      content.querySelectorAll("[data-btca-forma-ok-cell]").forEach(function (cell) {
        var cellTask = Number(cell.getAttribute("data-btca-forma-ok-cell"));
        cell.classList.toggle("btca-l1-ok-cell--active", cellTask === task);
      });
      syncFormaOkCaret(content);
      return;
    }
    content.querySelectorAll("[data-btca-forma-ok-input]").forEach(function (input) {
      var cellTask = Number(input.getAttribute("data-btca-forma-ok-input"));
      input.classList.toggle("btca-l1-ok-input--active", cellTask === task);
    });
  }

  function mountFormaOkCells(content, forma) {
    forma.rows.forEach(function (row) {
      if (!row.active || row.required === null) return;
      var slot = content.querySelector('[data-btca-forma-ok-slot="' + row.task + '"]');
      if (!slot) return;
      if (useFormaCustomNumpad()) {
        mountFormaOkCellButton(slot, row.task, row);
      } else {
        slot.textContent = "";
        slot.appendChild(createFormaOkInput(row.task, row));
      }
    });
    if (useFormaCustomNumpad()) ensureFormaNumpad(content);
  }

  function openFormaOkCell(content, task, opts) {
    opts = opts || {};
    markFormaNumpadInteraction();
    setActiveFormaOkCell(content, task);
    if (useFormaCustomNumpad()) {
      setFormaNumpadOpen(content, true);
      syncFormaOkCaret(content);
      scrollFormaOkRowIntoView(content, task);
      return;
    }
    if (opts.scroll) scrollFormaOkRowIntoView(content, task);
    var input = getFormaOkInput(content, task);
    if (!input) return;
    var digits = state.ui.taskOk[String(task)] || "";
    var b5 = b5FromSelectValue(state.ui.exerciseValue);
    var nextOk = neighborActiveOkTask(task, 1, b5);
    input.setAttribute("enterkeyhint", nextOk !== null ? "next" : "done");
    input.value = digits;
    reinforceFormaOkInputKeyboard(input);
    input.focus({ preventScroll: true });
  }

  function syncFormaOkCaret(content) {
    if (!useFormaCustomNumpad()) return;
    var activeTask = formaOkFocusState.task;
    content.querySelectorAll("[data-btca-forma-ok-caret]").forEach(function (caret) {
      var cell = caret.closest("[data-btca-forma-ok-cell]");
      if (!cell) return;
      var cellTask = Number(cell.getAttribute("data-btca-forma-ok-cell"));
      caret.hidden = cellTask !== activeTask;
    });
  }

  function syncFormaOkTableDom(content, forma) {
    forma.rows.forEach(function (row) {
      if (useFormaCustomNumpad()) {
        var cell = getFormaOkCell(content, row.task);
        if (!cell) return;
        var valueEl = cell.querySelector("[data-btca-forma-ok-value]");
        if (valueEl) valueEl.textContent = row.okRaw || "";
        cell.classList.toggle("btca-l1-ok-cell--invalid", !!row.invalid);
        cell.classList.toggle("btca-l1-ok-cell--active", formaOkFocusState.task === row.task);
      } else {
        var input = getFormaOkInput(content, row.task);
        if (!input) return;
        if (document.activeElement !== input && input.value !== (row.okRaw || "")) {
          input.value = row.okRaw || "";
        }
        input.classList.toggle("btca-l1-ok-input--invalid", !!row.invalid);
        input.classList.toggle("btca-l1-ok-input--active", formaOkFocusState.task === row.task);
      }
      var anchor = getFormaOkAnchor(content, row.task);
      if (!anchor) return;
      var rowEl = anchor.closest(".btca-l1-table-row");
      if (!rowEl) return;
      var okCell = rowEl.querySelector(".btca-l1-col--ok");
      if (okCell) okCell.classList.toggle("btca-l1-table-cell--invalid", !!row.invalid);
      var pctCell = rowEl.querySelector(".btca-l1-col--pct .btca-l1-td");
      if (pctCell) pctCell.textContent = row.pct;
    });
    syncFormaOkCaret(content);
    refreshFormaSaveButton(content);
  }

  function getFormaNumpadObstruction(content) {
    if (!useFormaCustomNumpad()) return 16;
    var forma = content.querySelector(".btca-l1-forma");
    if (!forma || !forma.classList.contains("btca-l1-forma--numpad-open")) return 16;
    var dock = getFormaNumpad(content);
    if (!dock) return 220;
    var h = dock.getBoundingClientRect().height;
    return h > 0 ? h + 8 : 220;
  }

  function scrollFormaTableToTop(content) {
    var scroll = content && content.querySelector("[data-btca-forma-table-scroll]");
    if (scroll) scroll.scrollTop = 0;
  }

  function scrollFormaTableToBottom(content) {
    var scroll = content && content.querySelector("[data-btca-forma-table-scroll]");
    if (!scroll) return;
    function apply() {
      scroll.scrollTop = scroll.scrollHeight;
    }
    apply();
    if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(apply);
  }

  function scrollFormaOkRowIntoView(content, task) {
    var scroll = content.querySelector("[data-btca-forma-table-scroll]");
    var anchor = getFormaOkAnchor(content, task);
    if (!scroll || !anchor) return;
    var rowEl = anchor.closest(".btca-l1-table-row");
    if (!rowEl) return;

    function apply() {
      var scrollRect = scroll.getBoundingClientRect();
      var rowRect = rowEl.getBoundingClientRect();
      var margin = 8;
      var obstruction = getFormaNumpadObstruction(content);
      var visibleBottom = Math.min(scrollRect.bottom, window.innerHeight - obstruction) - margin;
      var visibleTop = scrollRect.top + margin;
      if (rowRect.bottom > visibleBottom) {
        scroll.scrollTop += rowRect.bottom - visibleBottom;
      } else if (rowRect.top < visibleTop) {
        scroll.scrollTop -= visibleTop - rowRect.top;
      }
    }

    requestAnimationFrame(function () {
      requestAnimationFrame(apply);
    });
    window.setTimeout(apply, 80);
  }

  function finishOrAdvanceFormaOkTask(content, task) {
    var b5 = b5FromSelectValue(state.ui.exerciseValue);
    var req = requiredStrikesFormL1(b5, task);
    var digits = state.ui.taskOk[String(task)] || "";
    if (!isFormaOkValueValid(digits, req)) return;
    var next = neighborActiveOkTask(task, 1, b5);
    if (next !== null) {
      openFormaOkCell(content, next, { scroll: true });
      return;
    }
    if (!useFormaCustomNumpad()) {
      var input = getFormaOkInput(content, task);
      if (input) input.blur();
    }
    closeFormaOkCell(content);
    var scroll = content.querySelector("[data-btca-forma-table-scroll]");
    if (scroll) scroll.scrollTop = 0;
  }

  function handleFormaOkDigits(content, task, digits) {
    var nextTaskOk = Object.assign({}, (state.ui && state.ui.taskOk) || {});
    nextTaskOk[String(task)] = digits;
    applyUiPatch({ taskOk: nextTaskOk });
    state.formaFlags.suppressExerciseActive = false;
    state.formaFlags.statusOverride = null;
    var forma = computeFormaRows();
    state.formaFlags.invalidData = !forma.allActiveOkAreEmptyOrValid;
    syncFormaOkTableDom(content, forma);
    renderTitleBar();
    var b5 = b5FromSelectValue(state.ui.exerciseValue);
    var req = requiredStrikesFormL1(b5, task);
    if (req !== null && digits && isFormaOkValueValid(digits, req) && digits.length >= String(req).length) {
      finishOrAdvanceFormaOkTask(content, task);
    }
  }

  function appendFormaOkDigit(content, task, digit) {
    var digits = String(state.ui.taskOk[String(task)] || "") + String(digit);
    handleFormaOkDigits(content, task, digits);
  }

  function backspaceFormaOkDigit(content, task) {
    var digits = String(state.ui.taskOk[String(task)] || "");
    if (!digits) return;
    handleFormaOkDigits(content, task, digits.slice(0, -1));
  }

  function handleFormaNumpadKey(content, key) {
    var task = formaOkFocusState.task;
    if (task === null) return;
    if (key === "backspace") backspaceFormaOkDigit(content, task);
    else if (key === "enter") {
      var b5 = b5FromSelectValue(state.ui.exerciseValue);
      var req = requiredStrikesFormL1(b5, task);
      var digits = state.ui.taskOk[String(task)] || "";
      if (isFormaOkValueValid(digits, req)) finishOrAdvanceFormaOkTask(content, task);
      else closeFormaOkCell(content);
    } else appendFormaOkDigit(content, task, key);
  }

  function wireFormaNumpad(content, dock) {
    if (!dock || dock.getAttribute("data-btca-forma-numpad-wired") === "1") return;
    dock.setAttribute("data-btca-forma-numpad-wired", "1");
    dock.querySelectorAll("[data-btca-forma-numpad-key]").forEach(function (keyBtn) {
      function onNumpadPress(event) {
        event.preventDefault();
        event.stopPropagation();
        markFormaNumpadInteraction();
        handleFormaNumpadKey(content, keyBtn.getAttribute("data-btca-forma-numpad-key"));
      }
      keyBtn.addEventListener("pointerdown", onNumpadPress);
      keyBtn.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
      });
    });
    dock.addEventListener("pointerdown", function (event) {
      event.stopPropagation();
      markFormaNumpadInteraction();
    });
    if (!content._formaNumpadDismissWired) {
      content._formaNumpadDismissWired = true;
      document.addEventListener("click", function (event) {
        if (shouldBlockFormaNumpadDismiss()) return;
        var forma = content.querySelector(".btca-l1-forma");
        if (!forma || !forma.classList.contains("btca-l1-forma--numpad-open")) return;
        if (event.target.closest("[data-btca-forma-numpad]")) return;
        if (event.target.closest("[data-btca-forma-ok-cell]")) return;
        if (event.target.closest("[data-btca-forma-save]")) return;
        closeFormaOkCell(content);
      });
    }
  }

  function wireFormaOkInputs(content) {
    if (useFormaCustomNumpad()) {
      content.querySelectorAll("[data-btca-forma-ok-cell]").forEach(function (cell) {
        cell.addEventListener("click", function (event) {
          event.stopPropagation();
          openFormaOkCell(content, Number(cell.getAttribute("data-btca-forma-ok-cell")));
        });
      });
      return;
    }
    content.querySelectorAll("[data-btca-forma-ok-input]").forEach(function (input) {
      var task = Number(input.getAttribute("data-btca-forma-ok-input"));
      input.addEventListener("pointerdown", function () {
        reinforceFormaOkInputKeyboard(input);
      });
      input.addEventListener("focus", function () {
        setActiveFormaOkCell(content, task);
        reinforceFormaOkInputKeyboard(input);
      });
      input.addEventListener("blur", function () {
        if (formaOkFocusState.task === task) setActiveFormaOkCell(content, null);
      });
      input.addEventListener("input", function () {
        var digits = String(input.value || "").replace(/[^\d]/g, "");
        if (input.value !== digits) input.value = digits;
        handleFormaOkDigits(content, task, digits);
      });
      input.addEventListener("keydown", function (event) {
        if (event.key !== "Enter") return;
        event.preventDefault();
        finishOrAdvanceFormaOkTask(content, task);
      });
    });
  }

  function exerciseImageFile(level, exerciseValue) {
    var k = String(exerciseValue || "").trim();
    var testMatch = /^Тест\s*(\d+)$/i.exec(k);
    if (testMatch) {
      var tk = testMatch[1];
      return "chapter8/8-" + tk + ".jpg";
    }
    var b5 = b5FromSelectValue(k);
    if (typeof b5 === "number" && Number.isFinite(b5)) {
      var n = Math.trunc(b5);
      var chapter = exerciseChapterForB5(n);
      var local = exerciseImageLocalIndex(n);
      if (!chapter || !local) return null;
      if (level === 1 && n >= 1 && n <= 14) return "chapter" + chapter + "/" + chapter + "-" + local + ".jpg";
      if (level === 2 && n >= 1 && n <= 32) return "chapter" + chapter + "/" + chapter + "-" + local + ".jpg";
    }
    return null;
  }

  function assetPath(relativePath) {
    var base = window.__BTCA_BASE__ || "/btca-10-1/";
    var rel = String(relativePath || "").replace(/^\//, "");
    return base.replace(/\/?$/, "/") + rel;
  }

  function mediaUrl(packId, fileName) {
    if (!fileName) return "";
    return assetPath("offline-unpacked/" + packId + "/" + fileName);
  }

  function exerciseImageUrl(exerciseValue) {
    var file = exerciseImageFile(2, exerciseValue);
    return file ? mediaUrl("level3/exercises", file) : "";
  }

  function polezImageUrl(file) {
    return file ? mediaUrl("level3/polez", file) : "";
  }

  function isPolezVideoFile(file) {
    return /\.mp4$/i.test(String(file || ""));
  }

  function polezSheetMediaHtml(url, label, file) {
    if (isPolezVideoFile(file)) {
      // src через blob после fetch — Safari/iOS не играет video из Cache API (нет Range)
      return '<video class="btca-l1-polez-video" data-btca-polez-video-src="' + escapeHtml(url) +
        '" controls playsinline webkit-playsinline preload="metadata" ' +
        'controlslist="nodownload" title="' + escapeHtml(label) + '"></video>';
    }
    return '<img src="' + escapeHtml(url) + '" alt="' + escapeHtml(label) + '" loading="lazy" draggable="false">';
  }

  function bindPolezVideos(root) {
    if (!root) return;
    root.querySelectorAll("video.btca-l1-polez-video[data-btca-polez-video-src]").forEach(function (video) {
      if (video.getAttribute("data-btca-video-bound")) return;
      video.setAttribute("data-btca-video-bound", "1");
      var src = video.getAttribute("data-btca-polez-video-src");
      if (!src) return;
      // Safari: Cache API без Range → blob URL. Не revoke на emptied — иначе URL
      // отзывается в момент назначения src и play-кнопка зачёркивается.
      fetch(src)
        .then(function (res) {
          if (!res.ok) throw new Error("video HTTP " + res.status);
          return res.arrayBuffer();
        })
        .then(function (buf) {
          if (!buf || !buf.byteLength) throw new Error("video empty");
          var objUrl = URL.createObjectURL(new Blob([buf], { type: "video/mp4" }));
          video.setAttribute("data-btca-video-blob", objUrl);
          video.src = objUrl;
          try { video.load(); } catch (e) { /* ignore */ }
        })
        .catch(function () {
          // Прямой src из Cache API на Safari почти всегда ломается — не ставим.
        });
    });
  }

  function revokePolezVideoBlobs(root) {
    if (!root) return;
    root.querySelectorAll("video.btca-l1-polez-video[data-btca-video-blob]").forEach(function (video) {
      var objUrl = video.getAttribute("data-btca-video-blob");
      if (objUrl) {
        try { URL.revokeObjectURL(objUrl); } catch (e) { /* ignore */ }
        video.removeAttribute("data-btca-video-blob");
      }
    });
  }

  function closeSheetInfoOverlay(immediate) {
    var overlay = state.root && state.root.querySelector(".btca-sheet-info-root");
    if (!overlay) return;
    if (immediate || !overlay.classList.contains("is-open")) {
      overlay.remove();
      return;
    }
    var panel = overlay.querySelector(".btca-sheet-info-panel");
    var finished = false;
    function finish() {
      if (finished) return;
      finished = true;
      overlay.remove();
    }
    overlay.classList.remove("is-open");
    if (panel) {
      panel.addEventListener("transitionend", function onEnd(e) {
        if (e.propertyName !== "transform") return;
        panel.removeEventListener("transitionend", onEnd);
        finish();
      });
    }
    window.setTimeout(finish, 320);
  }

  function openSheetInfoOverlay() {
    var sheet = sheetByKey(state.ui.tab);
    if (!sheet || !state.root) return;
    closeSheetInfoOverlay(true);
    var info = SHEET_INFO_BY_TAB[state.ui.tab] || {
      title: sheet.title + " - Функционал",
      body: "В разработке...",
    };
    var titlebar = state.root.querySelector("[data-btca-level3-titlebar]");
    var rootRect = state.root.getBoundingClientRect();
    var barBottom = titlebar
      ? titlebar.getBoundingClientRect().bottom
      : rootRect.top + 46;
    var topPx = Math.max(0, Math.round(barBottom - rootRect.top));
    // Верх у titlebar; низ — до низа экрана (без лимита 2/3)
    var bottomOnScreen = Math.round(window.innerHeight - safeGutter());
    var bottomPx = Math.max(topPx + 120, Math.round(bottomOnScreen - rootRect.top));
    var panelH = Math.max(120, bottomPx - topPx);
    var overlay = document.createElement("div");
    overlay.className = "btca-sheet-info-root";
    overlay.innerHTML =
      '<button type="button" class="btca-sheet-info-backdrop" data-btca-sheet-info-close aria-label="Закрыть"></button>' +
      '<div class="btca-sheet-info-clip" style="top:' + topPx + "px;height:" + panelH + 'px">' +
      '<div class="btca-sheet-info-panel" role="dialog" aria-modal="true">' +
      '<h3 class="btca-sheet-info-panel__title">' + escapeHtml(info.title) + "</h3>" +
      '<div class="btca-sheet-info-panel__body"><p>' +
      renderSheetInfoRichText(String(info.body || "").trim()) +
      "</p></div></div></div>";
    state.root.appendChild(overlay);
    overlay.querySelectorAll("[data-btca-sheet-info-close]").forEach(function (el) {
      el.addEventListener("click", closeSheetInfoOverlay);
    });
    var infoPanel = overlay.querySelector(".btca-sheet-info-panel");
    bindBackGestures(infoPanel || overlay, closeSheetInfoOverlay);
    void overlay.offsetWidth;
    window.setTimeout(function () {
      overlay.classList.add("is-open");
    }, 20);
  }

  function sheetInfoIconHtml() {
    return (
      '<button type="button" class="btca-level1-titlebar__info" data-btca-sheet-info aria-label="Инфо">' +
      '<img src="' + escapeHtml(brandingUrl(BRANDING_INFO)) + '" alt="" draggable="false"></button>'
    );
  }

  function brandingUrl(name) {
    return assetPath(name);
  }

  function dateFaceHtml(label, dataAttr) {
    return '<button type="button" class="btca-l1-face btca-l1-date-face" ' + dataAttr + ">" +
      '<span class="btca-l1-date-face__icon" aria-hidden="true">📅</span>' +
      '<span class="btca-l1-face__text">' + escapeHtml(label) + "</span></button>";
  }

  function filterFaceHtml(label, opts) {
    opts = opts || {};
    var cls = "btca-l1-face btca-l1-face--filter";
    if (opts.wide) cls += " btca-l1-face--wide";
    if (opts.disabled) cls += " btca-l1-face--disabled";
    if (opts.extraClass) cls += " " + opts.extraClass;
    var attrs = opts.dataAttr || "";
    if (opts.disabled) attrs += " disabled";
    return '<button type="button" class="' + cls + '" ' + attrs + ">" +
      '<span class="btca-l1-face__text">' + escapeHtml(label) + "</span>" +
      '<span class="btca-l1-face__chevron" aria-hidden="true">▼</span></button>';
  }

  function sectionFaceHtml(label) {
    return '<div class="btca-l1-face btca-l1-face--filter btca-l1-face--section btca-l1-face--disabled">' +
      '<span class="btca-l1-face__text">' + escapeHtml(label) + "</span>" +
      '<span class="btca-l1-face__chevron" aria-hidden="true">▼</span></div>';
  }

  function greenArrowHtml(opts) {
    opts = opts || {};
    var cls = "btca-l1-green-arrow";
    if (opts.disabled) cls += " btca-l1-green-arrow--disabled";
    if (opts.extraClass) cls += " " + opts.extraClass;
    var attrs = opts.dataAttr || "";
    if (opts.disabled) attrs += " disabled";
    return '<button type="button" class="' + cls + '" ' + attrs + ">" +
      '<img class="btca-l1-green-arrow__img" src="' + escapeHtml(brandingUrl(BRANDING_UP)) +
      '" alt="" draggable="false"></button>';
  }

  function saveButtonHtml(canSave, dataAttr) {
    return '<button type="button" class="btca-l1-save' + (canSave ? "" : " btca-l1-save--disabled") +
      '" ' + dataAttr + ' data-btca-forma-can-save="' + (canSave ? "1" : "0") + '">' +
      '<img class="btca-l1-save__icon' + (canSave ? "" : " btca-l1-save__icon--disabled") +
      '" src="' + escapeHtml(brandingUrl(BRANDING_BAZA)) + '" alt="" draggable="false">' +
      '<span class="btca-l1-save__label' + (canSave ? "" : " btca-l1-save__label--disabled") +
      '">Записать</span></button>';
  }

  function formaTableHeadHtml(b5) {
    var count = activeTaskCountL2(b5);
    return '<div class="btca-l1-table-head"><div class="btca-l1-table-row">' +
      '<div class="btca-l1-table-cell btca-l1-col--task"><span class="btca-l1-th">Задача (' + count + ")</span></div>" +
      '<div class="btca-l1-table-cell btca-l1-col--req"><span class="btca-l1-th">Требуемое<br>число ударов</span></div>' +
      '<div class="btca-l1-table-cell btca-l1-col--ok"><span class="btca-l1-th">Число успешных<br>ударов</span></div>' +
      '<div class="btca-l1-table-cell btca-l1-col--pct"><span class="btca-l1-th">%</span></div>' +
      "</div></div>";
  }

  function periodDateFaceHtml(label, dataAttr, disabled) {
    return '<button type="button" class="btca-l1-face btca-l1-period-face' + (disabled ? " btca-l1-face--disabled" : "") +
      '" ' + dataAttr + (disabled ? " disabled" : "") + ">" +
      '<span class="btca-l1-period-face__icon" aria-hidden="true">📅</span>' +
      '<span class="btca-l1-face__text">' + escapeHtml(label) + "</span></button>";
  }

  function getBazaChartTitle(exercise, exerciseFieldDisabled, dbEmpty, hasDiagramData) {
    var isAll =
      exercise === "all" || exercise === "__foreign_data__" || !String(exercise || "").trim();
    var showChart = !exerciseFieldDisabled && !isAll && hasDiagramData !== false;
    return {
      text: showChart
        ? "Успешные удары по упражнению за период"
        : "Нет данных по упражнению",
      arrowDisabled: Boolean(dbEmpty) || Boolean(exerciseFieldDisabled),
      showChart: showChart,
    };
  }

  function getBazaChartMeta(baza, exerciseFilterDisabled) {
    var hasDiagramData =
      baza.exercise === "all" || baza.exercise === "__foreign_data__"
        ? false
        : state.bazaExpandedRows.length > 0;
    return getBazaChartTitle(baza.exercise, exerciseFilterDisabled, state.bazaStats.empty, hasDiagramData);
  }

  function buildBazaTableTitle(baza, fullDb) {
    if (fullDb) return "БД по всем упражнениям (вся база)";
    var period = DB.normalizeBazaPeriod(baza.periodFrom, baza.periodTo);
    var from = period.from;
    var to = period.to;
    var fromLabel = formatIsoDateAsDdMmYyyy(from) || from;
    var toLabel = formatIsoDateAsDdMmYyyy(to) || to;
    var exercisePart = baza.exercise === "all" || baza.exercise === "__foreign_data__"
      ? "по всем упражнениям"
      : "по Упражнению " + labelForExerciseValue(baza.exercise);
    var periodPart = from && to && from === to
      ? "на " + fromLabel
      : "за период с " + fromLabel + " по " + toLabel;
    return "БД " + exercisePart + " " + periodPart;
  }

  function setBazaTableLandscape(on) {
    document.body.classList.toggle("btca-force-landscape-table", !!on);
    if (on && screen.orientation && typeof screen.orientation.lock === "function") {
      screen.orientation.lock("landscape").catch(function () { });
    } else if (!on && screen.orientation && typeof screen.orientation.unlock === "function") {
      screen.orientation.unlock().catch(function () { });
    }
  }

  function loadBazaTableRows(baza) {
    var src = baza.dataSource === "foreign" ? "foreign" : "own";
    var queryEx = bazaExerciseForQuery(baza.exercise);
    var task = baza.task === "all" ? "all" : baza.task;
    return DB.bazaQueryForSource(src, {
      from: baza.periodFrom,
      to: baza.periodTo,
      exercise: queryEx,
      task: task,
    }).then(function (result) {
      if (!BAZA) return result.rows || [];
      return BAZA.expandBazaRows(result.rows || [], queryEx, exerciseRulesL1, b5FromSelectValue);
    });
  }

  var BAZA_TABLE_SECTION_CURRENT = "--- ТЕКУЩИЕ ---";

  function buildBazaImportTableSectionTitle(importId) {
    var id = String(importId || "").trim();
    return id ? "--- ИМПОРТ - " + id + " ---" : "--- ИМПОРТ ---";
  }

  function bazaTableIncludeSource(baza, showAllMode, source) {
    if (showAllMode) return source === "own" ? true : !!state.bazaStats.hasForeign;
    if (baza.exercise === "__foreign_data__") return source === "foreign";
    if (baza.exercise === "all") return source === "own";
    var src = baza.dataSource === "foreign" ? "foreign" : "own";
    return src === source;
  }

  function loadBazaTableDisplayItems(baza, fullDb) {
    var showAllMode = fullDb || !!baza.showAll;
    var queryEx = showAllMode ? "all" : bazaExerciseForQuery(baza.exercise);
    /** Как Android/Win: фильтр Задачи только при конкретном упражнении. */
    var taskForTable =
      showAllMode ||
      baza.exercise === "all" ||
      baza.exercise === "__foreign_data__" ||
      queryEx === "all"
        ? "all"
        : (baza.task === "all" ? "all" : baza.task);
    var query = showAllMode
      ? { from: "", to: "", exercise: "all", task: "all" }
      : {
        from: baza.periodFrom,
        to: baza.periodTo,
        exercise: queryEx,
        task: taskForTable,
      };
    var items = [];
    var chain = Promise.resolve();

    if (bazaTableIncludeSource(baza, showAllMode, "own")) {
      items.push({ kind: "section", key: "sec-own", title: BAZA_TABLE_SECTION_CURRENT });
      chain = chain.then(function () {
        return DB.bazaQueryForSource("own", query).then(function (ownRes) {
          var ownRows = BAZA
            ? BAZA.expandBazaRows(
              ownRes.rows || [],
              queryEx,
              exerciseRulesL1,
              b5FromSelectValue,
              taskForTable
            )
            : (ownRes.rows || []);
          ownRows.forEach(function (row, i) {
            items.push({ kind: "row", key: "own-" + i, row: row });
          });
        });
      });
    }

    if (bazaTableIncludeSource(baza, showAllMode, "foreign")) {
      chain = chain.then(function () {
        items.push({
          kind: "section",
          key: "sec-for",
          title: buildBazaImportTableSectionTitle(state.bazaImportLabelId),
        });
        return DB.bazaQueryForSource("foreign", query).then(function (forRes) {
          var forRows = BAZA
            ? BAZA.expandBazaRows(
              forRes.rows || [],
              queryEx,
              exerciseRulesL1,
              b5FromSelectValue,
              taskForTable
            )
            : (forRes.rows || []);
          forRows.forEach(function (row, i) {
            items.push({ kind: "row", key: "for-" + i, row: row });
          });
        });
      });
    }

    return chain.then(function () { return attachBazaNotes(items); });
  }

  function attachBazaNotes(items) {
    if (!DB || typeof DB.listNotes !== "function") return Promise.resolve(items);
    return DB.listNotes().then(function (notes) {
      var map = {};
      (notes || []).forEach(function (note) {
        var text = String(note && note.text || "").trim();
        if (!text) return;
        map[String(note.date || "") + "|" + String(note.exercise || "")] = text;
      });
      (items || []).forEach(function (item) {
        if (!item || item.kind !== "row" || String(item.key || "").indexOf("own-") !== 0) return;
        var row = item.row;
        if (!row || row.isAttempt || row.clusterFirst === false) return;
        var date = String(row.date || "").trim();
        var ex = String(row.exerciseKey || row.exercise || "").trim();
        var text = map[date + "|" + ex];
        if (!text) return;
        row.noteText = text;
        row.noteDate = date;
        row.noteExercise = ex;
      });
      return items;
    }).catch(function () { return items; });
  }

  function bazaTableColumnsHeadHtml() {
    return '<div class="btca-l1-baza-table-head"><div class="btca-l1-baza-table-row btca-l1-baza-table-row--head">' +
      '<div class="btca-l1-baza-col btca-l1-baza-col--date"><span>Дата</span></div>' +
      '<div class="btca-l1-baza-col btca-l1-baza-col--ex"><span>Упражнение</span></div>' +
      '<div class="btca-l1-baza-col btca-l1-baza-col--task"><span>Задачи</span></div>' +
      '<div class="btca-l1-baza-col btca-l1-baza-col--req"><span>Требуется</span></div>' +
      '<div class="btca-l1-baza-col btca-l1-baza-col--approach"><span>Подход</span></div>' +
      '<div class="btca-l1-baza-col btca-l1-baza-col--ok"><span>Успех</span></div>' +
      '<div class="btca-l1-baza-col btca-l1-baza-col--pct"><span>%</span></div>' +
      "</div></div>";
  }

  function renderBazaTableRowHtml(row) {
    var rowClass = "btca-l1-baza-table-row";
    var approachText = BAZA && typeof BAZA.formatBazaApproachCell === "function"
      ? BAZA.formatBazaApproachCell(row)
      : "";
    if (row.isAttempt) {
      return '<div class="' + rowClass + '">' +
        '<div class="btca-l1-baza-col btca-l1-baza-col--date"><span></span></div>' +
        '<div class="btca-l1-baza-col btca-l1-baza-col--ex"><span></span></div>' +
        '<div class="btca-l1-baza-col btca-l1-baza-col--task"><span></span></div>' +
        '<div class="btca-l1-baza-col btca-l1-baza-col--req"><span></span></div>' +
        '<div class="btca-l1-baza-col btca-l1-baza-col--approach"><span>' + escapeHtml(approachText) + "</span></div>" +
        '<div class="btca-l1-baza-col btca-l1-baza-col--ok"><span>' + (row.ok == null ? "" : row.ok) + "</span></div>" +
        '<div class="btca-l1-baza-col btca-l1-baza-col--pct"><span>' + (row.pct == null ? "" : row.pct) + "</span></div></div>";
    }
    var exKey = row.exerciseKey || row.exercise;
    var exLabel = row.exercise ? labelForExerciseValue(exKey) : "";
    var reqText = BAZA
      ? BAZA.formatBazaReqCell(exerciseRulesL1, b5FromSelectValue, exKey, row.task, row.ok, row.sets)
      : (row.req == null ? "—" : String(row.req));
    if (!reqText && row.req != null) reqText = String(row.req);
    if (!reqText) reqText = "—";
    if (row.clusterFirst === true) rowClass += " btca-l1-baza-table-row--cluster-first";
    if (row.clusterFirst === false) rowClass += " btca-l1-baza-table-row--cluster";
    if (row.multiBold) rowClass += " btca-l1-baza-table-row--multi-bold";
    var boldOpen = row.multiBold ? '<span style="font-weight:600">' : "<span>";
    var noteText = String(row.noteText || "").trim();
    var noteBtn = noteText
      ? '<button type="button" class="btca-l1-baza-note-clip" data-btca-baza-note="' + escapeHtml(noteText) +
        '" aria-label="Примечание"><img src="' + escapeHtml(brandingUrl(BRANDING_CLIP)) +
        '" alt="" draggable="false"></button>'
      : "";
    return '<div class="' + rowClass + '">' +
      '<div class="btca-l1-baza-col btca-l1-baza-col--date"><span>' +
      escapeHtml(row.date ? formatIsoDateAsDdMmYyyy(row.date) : "") + "</span></div>" +
      '<div class="btca-l1-baza-col btca-l1-baza-col--ex' + (noteText ? " btca-l1-baza-col--has-note" : "") +
      '"><span>' + escapeHtml(exLabel) + "</span>" + noteBtn + "</div>" +
      '<div class="btca-l1-baza-col btca-l1-baza-col--task">' + boldOpen + (row.task == null ? "" : row.task) + "</span></div>" +
      '<div class="btca-l1-baza-col btca-l1-baza-col--req"><span>' + escapeHtml(reqText) + "</span></div>" +
      '<div class="btca-l1-baza-col btca-l1-baza-col--approach"><span>' + escapeHtml(approachText) + "</span></div>" +
      '<div class="btca-l1-baza-col btca-l1-baza-col--ok">' + boldOpen + (row.ok == null ? "" : row.ok) + "</span></div>" +
      '<div class="btca-l1-baza-col btca-l1-baza-col--pct">' + boldOpen + (row.pct == null ? "" : row.pct) + "</span></div></div>";
  }

  function renderBazaTableBodyHtml(rows) {
    return rows.map(function (row) { return renderBazaTableRowHtml(row); }).join("");
  }

  function renderBazaTableItemsHtml(items) {
    return items.map(function (item) {
      if (item.kind === "section") {
        return '<div class="btca-l1-baza-table-row btca-l1-baza-table-row--section">' +
          '<div class="btca-l1-baza-col btca-l1-baza-col--section"><span>' + escapeHtml(item.title) + "</span></div></div>";
      }
      return renderBazaTableRowHtml(item.row);
    }).join("");
  }

  function safeGutter() {
    return SCREEN_EDGE_GUTTER;
  }

  function computeAnchoredPickerLayout(anchorEl, opts) {
    var rect = anchorEl.getBoundingClientRect();
    var gap = 6;
    var panelW = Math.max(96, Math.round(rect.width));
    var gutterL = safeGutter();
    var gutterR = safeGutter();
    var left = Math.max(gutterL, Math.min(Math.round(rect.left), window.innerWidth - gutterR - panelW));
    // Верх — сразу под полем; по умолчанию низ на 2/3; toBottom — до низа экрана (Каталог Полезностей)
    var top = Math.round(rect.bottom + gap);
    var bottomOnScreen =
      opts && opts.toBottom
        ? Math.round(window.innerHeight - safeGutter())
        : Math.round(window.innerHeight * (2 / 3));
    var panelH = Math.max(120, bottomOnScreen - top);
    return { top: top, left: left, width: panelW, height: panelH };
  }

  /** Меню «База» — якорь под кнопкой «⋯» (top задаёт BTCA_SLIDE_MENU.positionHostBelow). */
  function positionBazaSheetMenuBelowTrigger(layer) {
    var SL = window.BTCA_SLIDE_MENU;
    if (!SL || !state.root) return;
    SL.positionHostBelow(state.root, "[data-btca-baza-menu]", layer);
  }

  /** Подменю удаления — ширина панели как на Android (≈½ меню, мин. 200px). */
  function bazaDeleteSubmenuPanelWidth(menuW) {
    var half = Math.round(menuW * 0.5);
    return Math.min(menuW, Math.max(200, half));
  }

  function bazaMenuTriIconHtml(kind) {
    var up = kind === "export";
    return (
      '<span class="btca-l2-baza-menu__icon btca-l2-baza-menu__icon--tri btca-l2-baza-menu__icon--' +
      kind +
      '" aria-hidden="true">' +
      '<svg class="btca-l2-baza-menu__tri-svg" viewBox="0 0 18 13" width="18" height="13" focusable="false" aria-hidden="true">' +
      (up ? '<path d="M9 0 L18 13 H0 Z"/>' : '<path d="M0 0 H18 L9 13 Z"/>') +
      "</svg></span>"
    );
  }

  function buildBazaImportSubmenuItems(caps) {
    return (
      '<button type="button" class="btca-l1-baza-sheet-menu__item btca-l2-baza-menu__sub-item' +
      (caps.canImportView ? "" : " btca-l1-baza-sheet-menu__item--disabled") +
      '" data-btca-baza-action="importView">' +
      bazaMenuTriIconHtml("import-view") +
      "<span>Просмотр</span></button>" +
      '<button type="button" class="btca-l1-baza-sheet-menu__item btca-l2-baza-menu__sub-item' +
      (caps.canImportOverwrite ? "" : " btca-l1-baza-sheet-menu__item--disabled") +
      '" data-btca-baza-action="importOverwrite">' +
      bazaMenuTriIconHtml("import-overwrite") +
      "<span>Перезапись</span></button>"
    );
  }

  function buildBazaImportSubmenuAnchor(subPanelHtml) {
    var subOpen = state.bazaImportSubmenuOpen;
    return (
      '<div class="btca-l2-baza-menu__sub-anchor btca-l2-baza-menu__sub-anchor--import' +
      (subOpen ? " is-open" : "") +
      '" data-btca-baza-import-sub' +
      (subOpen ? "" : " hidden") +
      ">" +
      '<div class="btca-l2-baza-menu__sub-panel" role="group" aria-label="Импорт">' +
      subPanelHtml +
      "</div></div>"
    );
  }

  function positionBazaImportSubmenu(layer) {
    var host = layer && layer.querySelector(".btca-level1-slide-menu-host--baza");
    var toggle = layer && layer.querySelector("[data-btca-baza-import-toggle]");
    var anchor = layer && layer.querySelector("[data-btca-baza-import-sub]");
    var panel = anchor && anchor.querySelector(".btca-l2-baza-menu__sub-panel");
    if (!layer || !toggle || !anchor || !panel) return;
    var layerRect = layer.getBoundingClientRect();
    var toggleRect = toggle.getBoundingClientRect();
    var hostRect = host ? host.getBoundingClientRect() : toggleRect;
    var menuW = Math.round(hostRect.width);
    panel.style.width = bazaDeleteSubmenuPanelWidth(menuW) + "px";
    anchor.style.top = Math.round(toggleRect.bottom - layerRect.top + 4) + "px";
    anchor.style.left = Math.round(hostRect.left - layerRect.left) + "px";
    anchor.style.width = menuW + "px";
  }

  function updateBazaImportSubmenu(layer) {
    var anchor = layer && layer.querySelector("[data-btca-baza-import-sub]");
    var toggle = layer && layer.querySelector("[data-btca-baza-import-toggle]");
    if (!anchor || !toggle || !layer) return;
    layer.classList.toggle("btca-level1-menu-layer--import-sub-open", !!state.bazaImportSubmenuOpen);
    if (state.bazaImportSubmenuOpen) {
      anchor.removeAttribute("hidden");
      toggle.setAttribute("aria-expanded", "true");
      toggle.classList.add("btca-l2-baza-menu__delete-toggle--open");
      positionBazaImportSubmenu(layer);
      anchor.classList.remove("is-open");
      void anchor.offsetWidth;
      anchor.classList.add("is-open");
    } else {
      anchor.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.classList.remove("btca-l2-baza-menu__delete-toggle--open");
      anchor.setAttribute("hidden", "hidden");
      layer.classList.remove("btca-level1-menu-layer--import-sub-open");
    }
  }

  function closeBazaImportSubmenu() {
    state.bazaImportSubmenuOpen = false;
  }

  function buildBazaDeleteSubmenuItems(caps) {
    return (
      '<button type="button" class="btca-l1-baza-sheet-menu__item btca-l2-baza-menu__sub-item' +
      (caps.canDeleteOwn ? "" : " btca-l1-baza-sheet-menu__item--disabled") +
      '" data-btca-baza-action="deleteOwn"><span class="btca-l2-baza-menu__dot btca-l2-baza-menu__dot--own"></span><span>Текущие</span></button>' +
      '<button type="button" class="btca-l1-baza-sheet-menu__item btca-l2-baza-menu__sub-item' +
      (caps.canDeleteForeign ? "" : " btca-l1-baza-sheet-menu__item--disabled") +
      '" data-btca-baza-action="deleteForeign"><span class="btca-l2-baza-menu__dot btca-l2-baza-menu__dot--import"></span><span>По импорту</span></button>'
    );
  }

  function buildBazaSlideMenuHost(menuItemsHtml) {
    return (
      '<div class="btca-level1-slide-menu-host btca-level1-slide-menu-host--baza">' +
      '<div class="btca-level1-slide-menu-panel btca-l1-baza-sheet-menu" role="navigation" aria-label="Меню базы">' +
      menuItemsHtml +
      "</div></div>"
    );
  }

  function buildBazaDeleteSubmenuAnchor(subPanelHtml) {
    var subOpen = state.bazaDeleteSubmenuOpen;
    return (
      '<div class="btca-l2-baza-menu__sub-anchor' +
      (subOpen ? " is-open" : "") +
      '" data-btca-baza-delete-sub' +
      (subOpen ? "" : " hidden") +
      ">" +
      '<div class="btca-l2-baza-menu__sub-panel" role="group" aria-label="Удалить данные">' +
      subPanelHtml +
      "</div></div>"
    );
  }

  function positionBazaDeleteSubmenu(layer) {
    var host = layer && layer.querySelector(".btca-level1-slide-menu-host--baza");
    var toggle = layer && layer.querySelector("[data-btca-baza-delete-toggle]");
    var anchor = layer && layer.querySelector("[data-btca-baza-delete-sub]");
    var panel = layer && layer.querySelector(".btca-l2-baza-menu__sub-panel");
    if (!layer || !toggle || !anchor || !panel) return;
    var layerRect = layer.getBoundingClientRect();
    var toggleRect = toggle.getBoundingClientRect();
    var hostRect = host ? host.getBoundingClientRect() : toggleRect;
    var menuW = Math.round(hostRect.width);
    panel.style.width = bazaDeleteSubmenuPanelWidth(menuW) + "px";
    anchor.style.top = Math.round(toggleRect.bottom - layerRect.top + 4) + "px";
    anchor.style.left = Math.round(hostRect.left - layerRect.left) + "px";
    anchor.style.width = menuW + "px";
  }

  function updateBazaDeleteSubmenu(layer) {
    var anchor = layer && layer.querySelector("[data-btca-baza-delete-sub]");
    var toggle = layer && layer.querySelector("[data-btca-baza-delete-toggle]");
    if (!anchor || !toggle || !layer) return;
    layer.classList.toggle("btca-level1-menu-layer--delete-sub-open", !!state.bazaDeleteSubmenuOpen);
    if (state.bazaDeleteSubmenuOpen) {
      anchor.removeAttribute("hidden");
      toggle.setAttribute("aria-expanded", "true");
      toggle.classList.add("btca-l2-baza-menu__delete-toggle--open");
      positionBazaDeleteSubmenu(layer);
      anchor.classList.remove("is-open");
      void anchor.offsetWidth;
      anchor.classList.add("is-open");
    } else {
      anchor.classList.remove("is-open");
      toggle.setAttribute("aria-expanded", "false");
      toggle.classList.remove("btca-l2-baza-menu__delete-toggle--open");
      anchor.setAttribute("hidden", "hidden");
      layer.classList.remove("btca-level1-menu-layer--delete-sub-open");
    }
  }

  function closeBazaDeleteSubmenu() {
    state.bazaDeleteSubmenuOpen = false;
  }

  function closeBazaSubmenus() {
    closeBazaDeleteSubmenu();
    closeBazaImportSubmenu();
  }

  function closeSlideMenuLayer(layer, done) {
    var SL = window.BTCA_SLIDE_MENU;
    if (SL) SL.closeLayer(layer, done);
    else {
      layer.setAttribute("hidden", "hidden");
      layer.innerHTML = "";
      if (done) done();
    }
  }

  function computeCenteredDateSheetLayout() {
    var gutterL = safeGutter();
    var gutterR = safeGutter();
    return {
      top: Math.round(window.innerHeight * 0.2),
      left: gutterL,
      width: Math.max(280, window.innerWidth - gutterL - gutterR),
    };
  }

  function scrollPickerListActiveToCenter(listEl) {
    if (!listEl) return;
    function run() {
      var viewportH = listEl.clientHeight;
      if (viewportH <= 0) return;
      var active = listEl.querySelector(".btca-level1-picker__item--active");
      if (!active) return;
      var itemTop = active.offsetTop;
      var itemH = active.offsetHeight;
      var maxScroll = Math.max(0, listEl.scrollHeight - viewportH);
      var centered = itemTop - (viewportH - itemH) / 2;
      listEl.scrollTop = Math.min(maxScroll, Math.max(0, centered));
    }
    requestAnimationFrame(function () {
      requestAnimationFrame(run);
    });
    window.setTimeout(run, 50);
    window.setTimeout(run, 150);
  }

  function pickerOptionRowHeight(opt, rowHeight) {
    if (opt && opt.importHeader) return PICKER_ROW_IMPORT;
    if (opt && opt.groupHeader) return PICKER_ROW_GROUP;
    return rowHeight || PICKER_ROW_SIMPLE;
  }

  function indexInPickerOptions(options, currentValue) {
    var v = String(currentValue || "").trim();
    if (!v) return -1;
    var i;
    for (i = 0; i < options.length; i += 1) {
      if (!options[i].groupHeader && options[i].value === v) return i;
    }
    return -1;
  }

  function pickerScrollOffset(options, index, viewportHeight, rowHeight) {
    if (index < 0 || index >= options.length || viewportHeight <= 0) return 0;
    var offset = PICKER_LIST_PAD;
    var i;
    for (i = 0; i < index; i += 1) offset += pickerOptionRowHeight(options[i], rowHeight);
    var length = pickerOptionRowHeight(options[index], rowHeight);
    var contentHeight = PICKER_LIST_PAD * 2;
    for (i = 0; i < options.length; i += 1) contentHeight += pickerOptionRowHeight(options[i], rowHeight);
    var maxScroll = Math.max(0, contentHeight - viewportHeight);
    var centered = offset - (viewportHeight - length) / 2;
    return Math.min(maxScroll, Math.max(0, centered));
  }

  function scrollPickerToActive(listEl, options, currentValue, rowHeight) {
    scrollPickerListActiveToCenter(listEl);
  }

  function getNavCardsScrollEl(content) {
    return content ? content.querySelector(".btca-l1-nav-cards") : null;
  }

  function getPolezCardsScrollEl(content) {
    return content ? content.querySelector("[data-btca-polez-cards]") : null;
  }

  /** iOS/WebKit: scrollTop часто игнорируется; overflow-трюк + проход по предкам. */
  function forceElementScrollTop(el) {
    if (!el) return;
    function wipe(node) {
      if (!node || node.nodeType !== 1) return;
      var oy = node.style.overflowY;
      node.style.overflowY = "hidden";
      node.scrollTop = 0;
      node.scrollLeft = 0;
      node.style.overflowY = oy;
      node.scrollTop = 0;
      node.scrollLeft = 0;
    }
    wipe(el);
    var node = el.parentElement;
    while (node && node !== document.documentElement) {
      if (node.scrollTop || node.scrollLeft || node.scrollHeight > node.clientHeight + 1) wipe(node);
      node = node.parentElement;
    }
    if (typeof window.scrollTo === "function") window.scrollTo(0, 0);
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }

  /** Новый DOM-узел скролла — гарантированный scrollTop=0 на iOS после длинного списка. */
  function remountPolezCardsHost(polezRoot, catalogKey) {
    var prev = polezRoot.querySelector("[data-btca-polez-cards]");
    if (prev) revokePolezVideoBlobs(prev);
    var host = document.createElement("div");
    host.className = "btca-l1-tab-body btca-l1-polez-cards";
    host.setAttribute("data-btca-polez-cards", "");
    host.setAttribute("data-btca-polez-catalog-key", String(catalogKey || ""));
    if (prev) prev.replaceWith(host);
    else polezRoot.appendChild(host);
    return host;
  }

  /** Подтянуть карточку рисунка к верху области прокрутки (под полем «Каталог»). */
  function applyPolezCardsScrollAlign(el, content) {
    if (!el || !el.isConnected) return;
    forceElementScrollTop(el);
    if (content) forceElementScrollTop(content);
    var catalogKey = state.ui.polez.catalogKey;
    if (catalogKey === POLEZ_ALL) return;
    var card = el.querySelector(".btca-l1-polez-card");
    if (!card) return;
    var delta = card.getBoundingClientRect().top - el.getBoundingClientRect().top;
    if (Math.abs(delta) > 1) {
      el.scrollTop = Math.max(0, el.scrollTop + delta);
    }
  }

  /** Сброс прокрутки списка карточек вверх (с учётом отступа до sticky-head). */
  function scheduleCardsScroll(el) {
    if (!el) return;

    function apply() {
      if (!el.isConnected) return;
      el.scrollTop = 0;
      el.scrollLeft = 0;
    }

    apply();
    requestAnimationFrame(function () {
      apply();
      requestAnimationFrame(apply);
    });
    setTimeout(apply, 0);
    setTimeout(apply, 50);
    setTimeout(apply, 120);
    setTimeout(apply, 400);
    setTimeout(apply, 800);

    el.querySelectorAll("img").forEach(function (img) {
      if (img.complete) return;
      var onDone = function () {
        apply();
        setTimeout(apply, 80);
      };
      img.addEventListener("load", onDone, { once: true });
      img.addEventListener("error", onDone, { once: true });
    });
  }

  /** Сброс прокрутки списка: «Выбрать» видна (одно упражнение) или первое упражнение («Все»). */
  function scheduleNavCardsScroll(content) {
    scheduleCardsScroll(getNavCardsScrollEl(content));
  }

  /** Сброс прокрутки Полезности: карточка рисунка / Описание под полем Каталог. */
  function schedulePolezCardsScroll(content) {
    var el = getPolezCardsScrollEl(content);
    if (!el) return;

    function apply() {
      applyPolezCardsScrollAlign(el, content);
    }

    apply();
    requestAnimationFrame(function () {
      apply();
      requestAnimationFrame(apply);
    });
    setTimeout(apply, 0);
    setTimeout(apply, 50);
    setTimeout(apply, 120);
    setTimeout(apply, 250);
    setTimeout(apply, 400);
    setTimeout(apply, 800);

    el.querySelectorAll("img").forEach(function (img) {
      if (img.complete) return;
      var onDone = function () {
        apply();
        setTimeout(apply, 80);
      };
      img.addEventListener("load", onDone, { once: true });
      img.addEventListener("error", onDone, { once: true });
    });
  }

  function applyNavSectionChange(content, nextSectionKey) {
    var filterKey = state.ui.nav.exerciseFilterKey || NAV_FILTER_ALL;
    state.ui.nav.sectionKey = nextSectionKey;
    if (nextSectionKey === NAV_SECTION_FILTER_ALL) {
      state.ui.nav.exerciseFilterKey = NAV_FILTER_ALL;
    } else if (filterKey !== NAV_FILTER_ALL) {
      var still = buildNavExercisePickerOptions(nextSectionKey).some(function (o) {
        return !o.groupHeader && o.value === filterKey;
      });
      if (!still) state.ui.nav.exerciseFilterKey = NAV_FILTER_ALL;
    }
    applyUiPatch({
      nav: { sectionKey: state.ui.nav.sectionKey, exerciseFilterKey: state.ui.nav.exerciseFilterKey },
    });
    renderNavTab(content);
    renderTitleBar();
  }

  function applyNavExerciseFilterChange(content, value, ctx) {
    if (!value || value.indexOf("__group:") === 0) return;
    var sectionKey = ctx.sectionKey;
    var sectionIsAll = sectionKey === NAV_SECTION_FILTER_ALL;
    if (value === NAV_FILTER_ALL) {
      state.ui.nav.exerciseFilterKey = NAV_FILTER_ALL;
      applyUiPatch({ nav: { exerciseFilterKey: NAV_FILTER_ALL } });
      renderNavTab(content);
      renderTitleBar();
      return;
    }
    if (sectionIsAll) state.ui.nav.sectionKey = sectionKeyForExerciseValue(value);
    state.ui.nav.exerciseFilterKey = value;
    applyUiPatch({
      nav: { sectionKey: state.ui.nav.sectionKey, exerciseFilterKey: value },
    });
    renderNavTab(content);
    renderTitleBar();
  }

  function deriveNavSectionLabel(exerciseFilterKey) {
    if (exerciseFilterKey === NAV_FILTER_ALL) return "Все";
    return exerciseSectionNameL2(b5FromSelectValue(exerciseFilterKey));
  }

  function labelForExerciseValue(value) {
    var item = state.data.exercises.filter(function (it) { return it.value === value; })[0];
    if (item && item.label) return item.label;
    return exerciseOptionLabel(b5FromSelectValue(value));
  }

  function polezRowsForLevel1() {
    return state.data.polezCatalog.slice();
  }

  function polezNavSections() {
    var cat = state.data.polezNavCatalog;
    return cat && Array.isArray(cat.sections) ? cat.sections : [];
  }

  function isPolezDictionaryItem(item) {
    return !!(item && (item.kind === "dictionary" || item.id === POLEZ_DICT_ID || item.docId === "2.3"));
  }

  function polezNavItemKey(item) {
    if (!item) return "";
    if (item.id) return String(item.id);
    if (item.hot != null && item.hot !== "") return String(item.hot);
    return "";
  }

  function polezNavItemByHot(hotKey) {
    return polezNavItemByKey(hotKey);
  }

  function polezNavItemByKey(key) {
    var k = String(key || "");
    if (!k || k === POLEZ_ALL) return null;
    var sections = polezNavSections();
    for (var s = 0; s < sections.length; s += 1) {
      var items = sections[s].items || [];
      for (var i = 0; i < items.length; i += 1) {
        var it = items[i];
        if (it.id && String(it.id) === k) return it;
        if (it.hot != null && String(it.hot) === k) return it;
      }
    }
    return null;
  }

  function polezFigRow(figKey) {
    if (!figKey || figKey === "links") return null;
    return polezRowsForLevel1().filter(function (r) { return r.key === figKey; })[0] || null;
  }

  function formatPolezHotDisplay(hot) {
    if (hot === 0 || hot === "0") return "000";
    return String(hot);
  }

  function polezCatalogLabelForKey(catalogKey) {
    if (catalogKey === POLEZ_ALL) return "Весь список";
    var item = polezNavItemByKey(catalogKey);
    if (!item) return "Весь список";
    if (isPolezDictionaryItem(item) || item.hot == null || item.hot === "") return item.title;
    return formatPolezHotDisplay(item.hot) + " 🔥 " + item.title;
  }

  /** В Описании есть видео-фигура (5.26 и т.п.) — на лист не выносим. */
  function polezSourceHasInlineVideo(item) {
    var entry = item ? polezSourceEntry(polezNavItemKey(item)) : null;
    var figs = entry && Array.isArray(entry.figures) ? entry.figures : [];
    for (var i = 0; i < figs.length; i += 1) {
      if (isPolezVideoFile(figs[i] && figs[i].file)) return true;
    }
    return false;
  }

  /** Раздел 1 с рисунком на листе — кнопка Описание; видео и прочее — сразу Описание. */
  function polezOpensDescImmediately(item) {
    if (!item) return false;
    if (polezSourceHasInlineVideo(item) && !isPolezSheetFigureItem(item)) return true;
    if (String(item.sectionId || "") !== "1") return true;
    return !isPolezSheetFigureItem(item);
  }

  /** Как Win `polezSheetHasFigureImage`: на главном окне листа есть картинка пособия. */
  function polezSheetHasFigureImage() {
    var catalogKey = state.ui.polez.catalogKey;
    if (catalogKey === POLEZ_ALL) return false;
    var item = polezNavItemByKey(catalogKey);
    if (!item || !isPolezSheetFigureItem(item) || polezOpensDescImmediately(item)) return false;
    var row = polezFigRow(item.figKey);
    return !!(row && row.file);
  }

  /**
   * Нормализация для поиска в Каталоге: регистр + пробелы.
   * Знаки препинания и символы сохраняем — «см.» ≠ «см».
   */
  function normalizePolezSearch(s) {
    return String(s || "")
      .toLowerCase()
      .replace(/\u00a0/g, " ")
      .replace(/[\u2013\u2014\u2212\u2010]/g, "-")
      .replace(/[ \t\f\v]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function extractDictionaryTermName(rest) {
    var s = String(rest || "");
    var end = s.length;
    var idxParen = s.indexOf("(");
    var dashMatch = /[—–]/.exec(s);
    if (idxParen >= 0) end = Math.min(end, idxParen);
    if (dashMatch && dashMatch.index >= 0) end = Math.min(end, dashMatch.index);
    return s.slice(0, end).replace(/\s+$/u, "");
  }

  function polezDictionaryTerms(item) {
    var key = polezNavItemKey(item) || POLEZ_DICT_ID;
    var entry = polezSourceEntry(key);
    if (entry && Array.isArray(entry.terms) && entry.terms.length) return entry.terms;
    var text = entry && entry.text ? String(entry.text) : "";
    var terms = [];
    text.split("\n").forEach(function (line) {
      var m = /^(\d+)\.\s+(.+)$/.exec(line);
      if (!m) return;
      var term = extractDictionaryTermName(m[2]);
      if (term) terms.push({ num: m[1], term: term });
    });
    return terms;
  }

  /** Совпадение поисковой фразы с текстом Описания пункта. */
  function polezDescriptionContentMatch(item, searchRaw) {
    var q = String(searchRaw || "").trim();
    if (!q) return true;
    var nq = normalizePolezSearch(q);
    if (!nq) return true;
    var key = polezNavItemKey(item) || (isPolezDictionaryItem(item) ? POLEZ_DICT_ID : "");
    if (!key) return false;
    var entry = polezSourceEntry(key);
    var text = entry && entry.text ? String(entry.text) : "";
    if (!text) return false;
    if (text.toLowerCase().indexOf(q.toLowerCase()) >= 0) return true;
    return normalizePolezSearch(text).indexOf(nq) >= 0;
  }

  function polezItemMatchesSearch(item, searchRaw) {
    var q = String(searchRaw || "").trim();
    if (!q) return true;
    // Чистый номер → только точный горячий номер (000 / 0 / N)
    if (/^\d+$/.test(q)) {
      if (isPolezDictionaryItem(item) || item.hot == null || item.hot === "") return false;
      if (q === "000" || q === "0") return item.hot === 0 || String(item.hot) === "0";
      return String(item.hot) === q;
    }
    var nq = normalizePolezSearch(q);
    if (!nq) return true;
    // Название пункта
    if (normalizePolezSearch(item.title).indexOf(nq) >= 0) return true;
    // Всё содержание Описания (как в Словаре)
    return polezDescriptionContentMatch(item, q);
  }

  function buildPolezCatalogOptions(searchRaw) {
    var options = [{ value: POLEZ_ALL, label: "Весь список", catalogAll: true }];
    var sections = polezNavSections();
    var q = String(searchRaw || "").trim();
    for (var s = 0; s < sections.length; s += 1) {
      var sec = sections[s];
      var sectionTitle = sec.title || "";
      // Поиск только по hot / названию пункта / тексту Описания — не по названию раздела.
      var itemsToShow = !q
        ? (sec.items || [])
        : (sec.items || []).filter(function (it) {
            return polezItemMatchesSearch(it, q);
          });
      if (!itemsToShow.length) continue;
      options.push({
        value: "__section:" + sec.id,
        label: sectionTitle,
        groupHeader: true,
        sectionHeader: true,
      });
      itemsToShow.forEach(function (it) {
        if (isPolezDictionaryItem(it) || it.hot == null || it.hot === "") {
          options.push({
            value: polezNavItemKey(it) || POLEZ_DICT_ID,
            label: it.title,
            catalogTitle: it.title,
            catalogNoHot: true,
          });
          return;
        }
        var hotLabel = formatPolezHotDisplay(it.hot);
        options.push({
          value: String(it.hot),
          label: hotLabel + " 🔥 " + it.title,
          catalogHot: hotLabel,
          catalogTitle: it.title,
        });
      });
    }
    return options;
  }

  function polezSectionTitleForItem(item) {
    if (!item) return "";
    if (item.sectionTitle) return String(item.sectionTitle);
    var sections = polezNavSections();
    for (var s = 0; s < sections.length; s += 1) {
      var items = sections[s].items || [];
      for (var i = 0; i < items.length; i += 1) {
        if (polezNavItemKey(items[i]) === polezNavItemKey(item)) return sections[s].title || "";
        if (item.hot != null && String(items[i].hot) === String(item.hot)) return sections[s].title || "";
      }
    }
    return "";
  }

  function polezSourceText(hotKey) {
    var entry = state.data.polezSourceIndex[String(hotKey || "")];
    return entry && entry.text ? String(entry.text) : "";
  }

  function openPolezCatalogPicker(content, searchValue, currentKey) {
    var face = content && content.querySelector("[data-btca-polez-catalog]");
    if (!face) return;
    var q = typeof searchValue === "string" ? searchValue : "";
    // Поиск всегда по всему Каталогу (не по предыдущей выборке)
    openPicker(
      "Каталог",
      buildPolezCatalogOptions(q),
      currentKey || state.ui.polez.catalogKey || POLEZ_ALL,
      function (value, _source, pickedSearch) {
        selectPolezCatalogKey(value, content, pickedSearch);
      },
      face,
      {
        catalogList: true,
        searchable: true,
        selectExactHot: true,
        searchValue: q,
        getOptions: function (query) { return buildPolezCatalogOptions(query); },
        onSearchChange: function (query) {
          state.ui.polez.searchQuery = query;
          applyUiPatch({ polez: { searchQuery: query } });
        },
      }
    );
  }

  function selectPolezCatalogKey(value, content, searchFromPicker) {
    // «Весь список» — единственное место сброса поискового запроса
    if (value === POLEZ_ALL) {
      state.ui.polez.catalogKey = POLEZ_ALL;
      state.ui.polez.searchQuery = "";
      applyUiPatch({ polez: { catalogKey: POLEZ_ALL, searchQuery: "" } });
      renderPolezTab(content);
      window.setTimeout(function () {
        openPolezCatalogPicker(content, "", POLEZ_ALL);
      }, 0);
      return;
    }
    var keepSearch =
      typeof searchFromPicker === "string"
        ? searchFromPicker
        : typeof state.ui.polez.searchQuery === "string"
          ? state.ui.polez.searchQuery
          : "";
    state.ui.polez.catalogKey = value;
    state.ui.polez.searchQuery = keepSearch;
    applyUiPatch({ polez: { catalogKey: value, searchQuery: keepSearch } });
    renderPolezTab(content);
    var item = polezNavItemByKey(value);
    if (item && polezOpensDescImmediately(item)) {
      window.setTimeout(function () {
        openPolezDescription(value, keepSearch);
      }, 0);
    }
  }

  function sheetByKey(key) {
    return SHEETS.filter(function (s) { return s.key === key; })[0] || SHEETS[0];
  }

  function getTitleStatus() {
    var tab = state.ui.tab;
    var label = labelForExerciseValue(state.ui.exerciseValue);
    if (tab === "forma") {
      if (state.formaFlags.statusOverride) {
        return { text: state.formaFlags.statusOverride.text, tone: state.formaFlags.statusOverride.tone || "active" };
      }
      if (state.formaFlags.invalidData) return { text: "Некорректные данные", tone: "error" };
      if (state.formaFlags.suppressExerciseActive) return { text: "", tone: "base" };
      return label && label !== "—" ? { text: "Упр. " + label + " - активно! ", tone: "active" } : { text: "", tone: "base" };
    }
    if (tab === "baza") {
      return state.bazaStats.empty
        ? { text: "пуста", tone: "active" }
        : { text: state.bazaStats.fillText, tone: "active" };
    }
    if (tab === "nav") {
      return label && label !== "—" ? { text: "Упр. " + label + " - активно! ", tone: "active" } : { text: "", tone: "base" };
    }
    return { text: "Справочные пособия", tone: "muted" };
  }

  function renderTitleBar() {
    var titlebar = state.root && state.root.querySelector("[data-btca-level3-titlebar]");
    if (!titlebar) return;
    var sheet = sheetByKey(state.ui.tab);
    var status = getTitleStatus();

    if (state.ui.tab === "baza") {
      var fillText = state.bazaStats.fillText || (state.bazaStats.empty ? "пуста" : "");
      titlebar.innerHTML =
        (fillText
          ? '<div class="btca-level1-titlebar__baza-fill" aria-live="polite">' + escapeHtml(fillText) + "</div>"
          : "") +
        '<div class="btca-level1-titlebar__row btca-level1-titlebar__row--baza">' +
        '<div class="btca-level1-titlebar__title-group btca-level1-titlebar__title-group--baza">' +
        '<span class="btca-level1-titlebar__title">' + escapeHtml(sheet.title) + "</span>" +
        sheetInfoIconHtml() +
        "</div>" +
        '<button type="button" class="btca-level1-baza-menu" data-btca-baza-menu aria-label="Меню базы">' +
        "<span></span><span></span><span></span></button></div>";
      var infoBtnBaza = titlebar.querySelector("[data-btca-sheet-info]");
      if (infoBtnBaza) infoBtnBaza.addEventListener("click", openSheetInfoOverlay);
      return;
    }

    titlebar.innerHTML =
      '<div class="btca-level1-titlebar__row">' +
      '<div class="btca-level1-titlebar__title-group">' +
      '<span class="btca-level1-titlebar__title">' + escapeHtml(sheet.title) + "</span>" +
      sheetInfoIconHtml() +
      "</div>" +
      '<span class="btca-level1-titlebar__spacer"></span>' +
      '<span class="btca-level1-titlebar__status' +
      (status.tone === "muted" ? " btca-level1-titlebar__status--muted" : "") +
      (status.tone === "error" ? " btca-level1-titlebar__status--error" : "") +
      '">' + escapeHtml(status.text) + "</span></div>";
    var infoBtn = titlebar.querySelector("[data-btca-sheet-info]");
    if (infoBtn) infoBtn.addEventListener("click", openSheetInfoOverlay);
  }

  function closePicker() {
    if (window.BTCA_VOICE && window.BTCA_VOICE.isListening()) {
      window.BTCA_VOICE.cancel();
    }
    var layer = state.root && state.root.querySelector("[data-btca-level3-picker]");
    if (layer) layer.setAttribute("hidden", "hidden");
  }

  function renderPickerOptionsHtml(options, current, pickerOpts) {
    pickerOpts = pickerOpts || {};
    var currentSource = pickerOpts.currentSource || null;
    var itemExtraClass = pickerOpts.itemClass || "";
    return options.map(function (opt) {
        if (opt.groupHeader) {
          var groupClass = "btca-level1-picker__group";
          if (opt.sectionHeader) groupClass += " btca-level1-picker__group--section";
          if (pickerOpts.catalogList && opt.sectionHeader) {
            groupClass += " btca-level1-picker__group--polez-catalog";
          }
          if (opt.importHeader) groupClass += " btca-level1-picker__group--import";
          if (opt.disabledHeader) groupClass += " btca-level1-picker__group--disabled";
          if (opt.importHeader) {
            return (
              '<div class="' + groupClass + '">' +
              '<span class="btca-level1-picker__group-line">--- ИМПОРТ ---</span>' +
              '<span class="btca-level1-picker__group-line">' + escapeHtml(String(opt.importId || "")) + "</span>" +
              "</div>"
            );
          }
        return '<div class="' + groupClass + '"><span class="btca-level1-picker__group-text">' +
          escapeHtml(opt.label) + "</span></div>";
        }
        var optSource = opt.source || "own";
        var pickerCurrent = bazaExercisePickerValue(current, currentSource || "own");
        var active = pickerOpts.showAllMode
          ? !opt.groupHeader && (opt.value === "all" || opt.value === "__foreign_data__")
          : opt.value === pickerCurrent;
        var itemClass = "btca-level1-picker__item";
        if (pickerOpts.catalogList) itemClass += " btca-level1-picker__item--catalog";
        if (itemExtraClass) itemClass += itemExtraClass;
      var textHtml;
      if (pickerOpts.catalogList && opt.catalogAll) {
        itemClass += " btca-level1-picker__item--catalog-all";
        textHtml =
          '<span class="btca-level1-picker__text btca-level1-picker__text--wrap">' +
          '<span class="btca-level1-picker__item-title">' + escapeHtml(opt.label) + "</span></span>";
      } else if (pickerOpts.catalogList && opt.catalogNoHot) {
        textHtml =
          '<span class="btca-level1-picker__text btca-level1-picker__text--wrap">' +
          '<span class="btca-level1-picker__item-title">' + escapeHtml(String(opt.catalogTitle || opt.label || "")) +
          "</span></span>";
      } else if (pickerOpts.catalogList && opt.catalogHot != null) {
        textHtml =
          '<span class="btca-level1-picker__text btca-level1-picker__text--wrap">' +
          '<span class="btca-level1-picker__item-hot">' + escapeHtml(String(opt.catalogHot)) +
          "&nbsp;🔥&nbsp;</span>" +
          '<span class="btca-level1-picker__item-title">' + escapeHtml(String(opt.catalogTitle || "")) + "</span></span>";
      } else {
        textHtml = '<span class="btca-level1-picker__text">' + escapeHtml(opt.label) + "</span>";
      }
        return '<button type="button" class="' + itemClass +
          (active ? " btca-level1-picker__item--active" : "") +
          '" data-btca-picker-value="' + escapeHtml(opt.value) +
          '" data-btca-picker-source="' + escapeHtml(optSource) +
        '">' + textHtml + "</button>";
    }).join("");
  }

  function openPicker(title, options, current, onSelect, anchorEl, pickerOpts) {
    pickerOpts = pickerOpts || {};
    var layer = state.root.querySelector("[data-btca-level3-picker]");
    if (!layer) return;
    layer.removeAttribute("hidden");
    var rowHeight = pickerOpts.rowHeight || PICKER_ROW_SIMPLE;
    var pickerClass = "btca-level1-picker btca-level1-picker--anchored";
    if (pickerOpts.searchable) pickerClass += " btca-level1-picker--with-search";
    var pickerStyle = "";
    var layout =
      pickerOpts.anchorLayout ||
      (anchorEl && anchorEl.getBoundingClientRect
        ? computeAnchoredPickerLayout(anchorEl, { toBottom: !!pickerOpts.catalogList })
        : null);
    if (layout) {
      pickerStyle =
        ' style="position:fixed;top:' + layout.top + "px;left:" + layout.left + "px;width:" + layout.width +
        "px;height:" + layout.height + "px;max-height:none;right:auto;\"";
    }
    var searchDraft = typeof pickerOpts.searchValue === "string"
      ? pickerOpts.searchValue
      : (typeof state.ui.polez.searchQuery === "string" ? state.ui.polez.searchQuery : "");
    var searchHtml = pickerOpts.searchable
      ? '<div class="btca-level1-picker__search" data-btca-picker-search-bar>' +
        '<div class="btca-level1-picker__search-field">' +
        '<input type="search" class="btca-level1-picker__search-input" data-btca-picker-search' +
        ' placeholder="Ваш запрос..." value="' + escapeHtml(searchDraft) + '"' +
        ' enterkeyhint="search" autocomplete="off" spellcheck="false">' +
        '<button type="button" class="btca-level1-picker__search-mic" data-btca-picker-search-mic' +
        ' aria-label="Голосовой ввод">' +
        '<img src="' + escapeHtml(brandingUrl(BRANDING_MIC_IDLE)) + '" alt="" draggable="false">' +
        "</button></div>" +
        '<button type="button" class="btca-level1-picker__search-btn" data-btca-picker-search-go>' +
        '<span class="btca-level1-picker__search-btn-icon" aria-hidden="true">🔎</span>' +
        '<span class="btca-level1-picker__search-btn-label">Найти</span></button>' +
        "</div>"
      : "";
    var liveOptions = options;
    var emptyFlashTimer = null;
    var scrollNavHtml = pickerOpts.catalogList
      ? '<div class="btca-level1-picker__scroll-nav" data-btca-picker-scroll-nav hidden>' +
        '<button type="button" class="btca-level1-picker__scroll-btn btca-level1-picker__scroll-btn--down" data-btca-picker-scroll-down aria-label="Вниз">' +
        '<img src="' + escapeHtml(brandingUrl(BRANDING_UP_LIST)) + '" alt="" draggable="false">' +
        "</button>" +
        '<button type="button" class="btca-level1-picker__scroll-btn btca-level1-picker__scroll-btn--up" data-btca-picker-scroll-up aria-label="Наверх">' +
        '<img src="' + escapeHtml(brandingUrl(BRANDING_UP_LIST)) + '" alt="" draggable="false">' +
        "</button></div>"
      : "";
    layer.innerHTML =
      '<button class="btca-level1-menu-backdrop" type="button" data-btca-picker-close aria-label="Закрыть"></button>' +
      '<div class="' + pickerClass + '" role="dialog" aria-label="' + escapeHtml(title) + '"' + pickerStyle + ">" +
      searchHtml +
      '<div class="btca-level1-picker__list-wrap">' +
      '<div class="btca-level1-picker__list" data-btca-picker-list>' +
      renderPickerOptionsHtml(liveOptions, current, pickerOpts) +
      "</div>" +
      scrollNavHtml +
      "</div></div>";
    var listEl = layer.querySelector("[data-btca-picker-list]");
    var scrollNavEl = layer.querySelector("[data-btca-picker-scroll-nav]");
    var btnDown = scrollNavEl ? scrollNavEl.querySelector("[data-btca-picker-scroll-down]") : null;
    var btnUp = scrollNavEl ? scrollNavEl.querySelector("[data-btca-picker-scroll-up]") : null;
    scrollPickerToActive(listEl, liveOptions, current, rowHeight);

    function updatePickerScrollNav() {
      if (!scrollNavEl || !listEl) return;
      var maxScroll = Math.max(0, listEl.scrollHeight - listEl.clientHeight);
      var needScroll = maxScroll > 2;
      if (!needScroll) {
        scrollNavEl.setAttribute("hidden", "hidden");
        return;
      }
      scrollNavEl.removeAttribute("hidden");
      var top = listEl.scrollTop;
      var atTop = top <= 2;
      var atBottom = top >= maxScroll - 2;
      if (btnUp) {
        if (atTop) btnUp.setAttribute("hidden", "hidden");
        else btnUp.removeAttribute("hidden");
      }
      if (btnDown) {
        if (atBottom) btnDown.setAttribute("hidden", "hidden");
        else btnDown.removeAttribute("hidden");
      }
    }

    function pickerScrollToEdge(toEnd) {
      if (!listEl) return;
      var next = toEnd ? Math.max(0, listEl.scrollHeight - listEl.clientHeight) : 0;
      if (typeof listEl.scrollTo === "function") {
        listEl.scrollTo({ top: next, behavior: "smooth" });
      } else {
        listEl.scrollTop = next;
      }
      window.setTimeout(updatePickerScrollNav, 0);
      window.setTimeout(updatePickerScrollNav, 320);
    }

    if (scrollNavEl) {
      function bindScrollBtn(btn, toEnd) {
        if (!btn) return;
        btn.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          pickerScrollToEdge(toEnd);
        });
      }
      bindScrollBtn(btnDown, true);
      bindScrollBtn(btnUp, false);
      listEl.addEventListener("scroll", updatePickerScrollNav, { passive: true });
      window.setTimeout(updatePickerScrollNav, 0);
      window.setTimeout(updatePickerScrollNav, 120);
    }

    function catalogOptionsHaveItems(opts) {
      for (var i = 0; i < (opts || []).length; i += 1) {
        if (!opts[i].groupHeader && !opts[i].catalogAll) return true;
      }
      return false;
    }

    function clearEmptyFlash(input) {
      if (emptyFlashTimer) {
        window.clearTimeout(emptyFlashTimer);
        emptyFlashTimer = null;
      }
      if (!input) return;
      input.classList.remove("btca-level1-picker__search-input--empty");
      input.removeAttribute("readonly");
    }

    function flashPickerEmpty(input, savedQuery) {
      if (!input) return;
      clearEmptyFlash(input);
      input.value = "Ничего не найдено";
      input.classList.add("btca-level1-picker__search-input--empty");
      input.setAttribute("readonly", "readonly");
      emptyFlashTimer = window.setTimeout(function () {
        emptyFlashTimer = null;
        if (!input.isConnected) return;
        input.classList.remove("btca-level1-picker__search-input--empty");
        input.removeAttribute("readonly");
        input.value = savedQuery;
        try {
          var len = input.value.length;
          input.focus();
          input.setSelectionRange(len, len);
        } catch (e) { /* ignore */ }
      }, 2000);
    }

    function applyPickerSearch() {
      var input = layer.querySelector("[data-btca-picker-search]");
      if (input && input.classList.contains("btca-level1-picker__search-input--empty")) return;
      var q = input ? String(input.value || "") : "";
      if (typeof pickerOpts.onSearchChange === "function") pickerOpts.onSearchChange(q);
      var exact = q.trim();
      if (pickerOpts.selectExactHot && /^\d+$/.test(exact)) {
        var exactHot = exact === "000" ? "0" : exact;
        if (polezNavItemByHot(exactHot)) {
          clearEmptyFlash(input);
          closePicker();
          onSelect(exactHot, "own");
          return;
        }
      }
      liveOptions = typeof pickerOpts.getOptions === "function"
        ? pickerOpts.getOptions(q)
        : liveOptions;
      listEl.innerHTML = renderPickerOptionsHtml(liveOptions, current, pickerOpts);
      scrollPickerToActive(listEl, liveOptions, current, rowHeight);
      updatePickerScrollNav();
      window.setTimeout(updatePickerScrollNav, 0);
      if (pickerOpts.catalogList && exact && !catalogOptionsHaveItems(liveOptions)) {
        flashPickerEmpty(input, exact);
        return;
      }
      if (input) {
        clearEmptyFlash(input);
        input.focus();
        try {
          var len = input.value.length;
          input.setSelectionRange(len, len);
        } catch (e) { /* ignore */ }
      }
    }

    if (pickerOpts.searchable) {
      var searchInput = layer.querySelector("[data-btca-picker-search]");
      var searchBtn = layer.querySelector("[data-btca-picker-search-go]");
      var searchMicBtn = layer.querySelector("[data-btca-picker-search-mic]");
      var voiceBusy = false;

      function syncSearchMicIcon() {
        if (!searchMicBtn) return;
        var img = searchMicBtn.querySelector("img");
        var listening = Boolean(window.BTCA_VOICE && window.BTCA_VOICE.isListening()) || voiceBusy;
        var fieldActive = Boolean(searchInput && document.activeElement === searchInput);
        var icon = BRANDING_MIC_IDLE;
        if (listening) icon = BRANDING_MIC_LISTEN;
        else if (fieldActive) icon = BRANDING_MIC_READY;
        if (img) img.src = brandingUrl(icon);
        searchMicBtn.classList.toggle("is-ready", !listening && fieldActive);
        searchMicBtn.classList.toggle("is-listening", listening);
        searchMicBtn.setAttribute("aria-pressed", listening ? "true" : "false");
      }

      function finishVoiceSearch(rawText) {
        voiceBusy = false;
        var input = layer.querySelector("[data-btca-picker-search]");
        if (!input || !input.isConnected) {
          syncSearchMicIcon();
          return;
        }
        var phrase = String(rawText || "").trim();
        if (window.BTCA_VOICE && typeof window.BTCA_VOICE.normalizeSearchPhrase === "function") {
          phrase = window.BTCA_VOICE.normalizeSearchPhrase(phrase);
        }
        if (phrase) {
          clearEmptyFlash(input);
          input.value = phrase;
        }
        syncSearchMicIcon();
        if (phrase) applyPickerSearch();
        else {
          try { input.focus(); } catch (e) { /* ignore */ }
          syncSearchMicIcon();
        }
      }

      function stopVoiceAndSearch() {
        if (!voiceBusy && !(window.BTCA_VOICE && window.BTCA_VOICE.isListening())) return;
        voiceBusy = true;
        if (!window.BTCA_VOICE) {
          voiceBusy = false;
          syncSearchMicIcon();
          return;
        }
        window.BTCA_VOICE.stop().then(function (text) {
          finishVoiceSearch(text);
        }).catch(function () {
          voiceBusy = false;
          syncSearchMicIcon();
        });
      }

      if (searchBtn) {
        searchBtn.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          applyPickerSearch();
        });
      }
      if (searchMicBtn) {
        searchMicBtn.addEventListener("pointerdown", function (event) {
          event.preventDefault();
        });
        searchMicBtn.addEventListener("click", function (event) {
          event.preventDefault();
          event.stopPropagation();
          if (!searchInput) return;
          if (voiceBusy || (window.BTCA_VOICE && window.BTCA_VOICE.isListening())) {
            stopVoiceAndSearch();
            return;
          }
          if (document.activeElement !== searchInput) {
            try { searchInput.focus(); } catch (e) { /* ignore */ }
            syncSearchMicIcon();
            return;
          }
          clearEmptyFlash(searchInput);
          searchInput.value = "";
          if (typeof pickerOpts.onSearchChange === "function") pickerOpts.onSearchChange("");
          liveOptions = typeof pickerOpts.getOptions === "function"
            ? pickerOpts.getOptions("")
            : liveOptions;
          if (listEl) {
            listEl.innerHTML = renderPickerOptionsHtml(liveOptions, current, pickerOpts);
            scrollPickerToActive(listEl, liveOptions, current, rowHeight);
            updatePickerScrollNav();
          }
          if (!window.BTCA_VOICE) return;
          voiceBusy = true;
          syncSearchMicIcon();
          window.BTCA_VOICE.start({
            onPartial: function (text) {
              if (!searchInput.isConnected) return;
              var shown = String(text || "").trim();
              if (window.BTCA_VOICE && typeof window.BTCA_VOICE.normalizeSearchPhrase === "function") {
                shown = window.BTCA_VOICE.normalizeSearchPhrase(shown);
              }
              if (!shown) return;
              clearEmptyFlash(searchInput);
              searchInput.value = shown;
            },
            onSilence: function () {
              if (!voiceBusy && !(window.BTCA_VOICE && window.BTCA_VOICE.isListening())) return;
              stopVoiceAndSearch();
            }
          }).then(function () {
            voiceBusy = Boolean(window.BTCA_VOICE && window.BTCA_VOICE.isListening());
            syncSearchMicIcon();
          }).catch(function () {
            voiceBusy = false;
            syncSearchMicIcon();
            try { searchInput.focus(); } catch (e) { /* ignore */ }
          });
        });
      }
      if (searchInput) {
        searchInput.addEventListener("keydown", function (event) {
          if (event.key !== "Enter") return;
          event.preventDefault();
          applyPickerSearch();
        });
        searchInput.addEventListener("click", function (event) {
          event.stopPropagation();
        });
        searchInput.addEventListener("focus", syncSearchMicIcon);
        searchInput.addEventListener("blur", function () {
          window.setTimeout(syncSearchMicIcon, 0);
        });
        setTimeout(function () {
          if (searchInput.isConnected) searchInput.focus();
          syncSearchMicIcon();
        }, 0);
      }
      if (window.BTCA_VOICE && typeof window.BTCA_VOICE.preload === "function") {
        window.BTCA_VOICE.preload();
      }
      syncSearchMicIcon();
    }

    layer.onclick = function (event) {
      if (event.target.closest("[data-btca-picker-close]")) {
        clearEmptyFlash(layer.querySelector("[data-btca-picker-search]"));
        closePicker();
        return;
      }
      if (event.target.closest("[data-btca-picker-search-bar]")) return;
      if (event.target.closest("[data-btca-picker-scroll-nav]")) return;
      var btn = event.target.closest("[data-btca-picker-value]");
      if (!btn) return;
      var value = btn.getAttribute("data-btca-picker-value");
      if (!value || value.indexOf("__group:") === 0 || value.indexOf("__section:") === 0) return;
      if (value.indexOf("__group_") === 0) return;
      var source = btn.getAttribute("data-btca-picker-source") || "own";
      var searchInputEl = layer.querySelector("[data-btca-picker-search]");
      var liveQ = "";
      if (
        searchInputEl &&
        pickerOpts.catalogList &&
        !searchInputEl.classList.contains("btca-level1-picker__search-input--empty")
      ) {
        liveQ = String(searchInputEl.value || "");
        state.ui.polez.searchQuery = liveQ;
        applyUiPatch({ polez: { searchQuery: liveQ } });
        if (typeof pickerOpts.onSearchChange === "function") pickerOpts.onSearchChange(liveQ);
      }
      clearEmptyFlash(searchInputEl);
      closePicker();
      onSelect(value, source, liveQ);
    };
  }

  function computeFormaRows() {
    syncUiFromDb();
    var b5 = b5FromSelectValue(state.ui.exerciseValue);
    var rules = exerciseRulesL1(b5);
    var okByTask = state.ui.taskOk || {};
    var hasAnyValidOk = false;
    var allActiveOkAreEmptyOrValid = true;
    var rows = [];
    for (var task = 1; task <= 12; task += 1) {
      var active = taskActiveFormL1(b5, task);
      var req = rules.requiredByTask[task - 1];
      var okRaw = okByTask[String(task)] || "";
      var pct = "";
      var invalid = false;
      if (!active || req === null) {
        rows.push({ task: task, active: active, required: req, okRaw: okRaw, pct: pct, invalid: invalid });
        continue;
      }
      var ok = parseNonNegativeInt(okRaw);
      if (!okRaw.trim()) {
        rows.push({ task: task, active: active, required: req, okRaw: okRaw, pct: "", invalid: false });
        continue;
      }
      if (ok === null || Number.isNaN(ok)) {
        allActiveOkAreEmptyOrValid = false;
        rows.push({ task: task, active: active, required: req, okRaw: okRaw, pct: "", invalid: true });
        continue;
      }
      if (ok === 0) {
        rows.push({ task: task, active: active, required: req, okRaw: "", pct: "", invalid: false });
        continue;
      }
      if (!Number.isFinite(ok) || ok < 0 || ok > req) {
        allActiveOkAreEmptyOrValid = false;
        rows.push({ task: task, active: active, required: req, okRaw: okRaw, pct: "", invalid: true });
        continue;
      }
      hasAnyValidOk = true;
      pct = Math.round((ok / req) * 100) + " %";
      rows.push({ task: task, active: active, required: req, okRaw: okRaw, pct: pct, invalid: false });
    }
    return { rows: rows, canSave: hasAnyValidOk && allActiveOkAreEmptyOrValid, allActiveOkAreEmptyOrValid: allActiveOkAreEmptyOrValid };
  }

  function normalizeFormaNoteText(text) {
    return String(text || "").replace(/\s+$/g, "").replace(/^\s+/g, "");
  }

  function readFormaNoteInput(content) {
    var input = content && content.querySelector("[data-btca-forma-note-input]");
    return input ? String(input.value || "") : String(formaNoteDraft.text || "");
  }

  function captureFormaNoteDraft(content) {
    var panel = content && content.querySelector("[data-btca-forma-note]");
    var input = panel && panel.querySelector("[data-btca-forma-note-input]");
    if (!panel || !input) return;
    if (formaNoteFieldCleared) return;
    if (panel.getAttribute("data-btca-forma-note-date") !== String(state.ui.trainingDate || "")) return;
    if (panel.getAttribute("data-btca-forma-note-ex") !== String(state.ui.exerciseValue || "")) return;
    formaNoteDraft.date = String(state.ui.trainingDate || "");
    formaNoteDraft.exercise = String(state.ui.exerciseValue || "");
    formaNoteDraft.text = String(input.value || "");
  }

  function resetFormaNoteDraftIfContextChanged() {
    var date = String(state.ui.trainingDate || "");
    var ex = String(state.ui.exerciseValue || "");
    if (formaNoteDraft.date === date && formaNoteDraft.exercise === ex) return;
    formaNoteDraft = { date: date, exercise: ex, text: "", stored: "", hydrated: false, userEdited: false };
    formaNoteFieldCleared = true;
  }

  function clearFormaNoteField(content) {
    formaNoteFieldCleared = true;
    formaNoteDraft.text = "";
    formaNoteDraft.userEdited = false;
    formaNoteDraft.hydrated = true;
    var input = content && content.querySelector("[data-btca-forma-note-input]");
    if (input) input.value = "";
  }

  function formaNotePanelHtml() {
    var date = String(state.ui.trainingDate || "");
    var ex = String(state.ui.exerciseValue || "");
    return '<div class="btca-l1-forma-note" data-btca-forma-note' +
      ' data-btca-forma-note-date="' + escapeHtml(date) + '"' +
      ' data-btca-forma-note-ex="' + escapeHtml(ex) + '">' +
      '<div class="btca-l1-forma-note__head">' +
      '<div class="btca-l1-forma-note__title">' +
      '<img class="btca-l1-forma-note__clip" src="' + escapeHtml(brandingUrl(BRANDING_CLIP)) + '" alt="" draggable="false">' +
      "<span>Примечание</span></div>" +
      '<div class="btca-l1-forma-note__mic-wrap">' +
      '<span class="btca-l1-forma-note__timer" data-btca-forma-note-timer hidden aria-hidden="true"></span>' +
      '<button type="button" class="btca-l1-forma-note__mic" data-btca-forma-note-mic aria-label="Голосовой ввод">' +
      '<img src="' + escapeHtml(brandingUrl(BRANDING_MIC_READY)) + '" alt="" draggable="false">' +
      "</button></div></div>" +
      '<textarea class="btca-l1-forma-note__input" data-btca-forma-note-input rows="2"' +
      ' autocomplete="off" spellcheck="false">' + escapeHtml(formaNoteDraft.text || "") + "</textarea></div>";
  }

  function clearFormaNoteVoiceTimer() {
    if (formaNoteVoiceTimer) {
      window.clearInterval(formaNoteVoiceTimer);
      formaNoteVoiceTimer = null;
    }
    formaNoteVoiceEndsAt = 0;
  }

  function syncFormaNoteVoiceTimer(content) {
    var timer = content && content.querySelector("[data-btca-forma-note-timer]");
    if (!timer) return;
    var listening = Boolean(window.BTCA_VOICE && window.BTCA_VOICE.isListening()) || formaNoteVoiceBusy;
    if (!listening || !formaNoteVoiceEndsAt) {
      timer.setAttribute("hidden", "hidden");
      timer.setAttribute("aria-hidden", "true");
      timer.textContent = "";
      return;
    }
    var left = Math.max(1, Math.ceil((formaNoteVoiceEndsAt - Date.now()) / 1000));
    if (formaNoteVoiceEndsAt - Date.now() <= 0) left = 1;
    timer.textContent = String(left);
    timer.removeAttribute("hidden");
    timer.setAttribute("aria-hidden", "false");
  }

  function startFormaNoteVoiceTimer(content) {
    clearFormaNoteVoiceTimer();
    formaNoteVoiceEndsAt = Date.now() + 60000;
    syncFormaNoteVoiceTimer(content);
    formaNoteVoiceTimer = window.setInterval(function () {
      if (!formaNoteVoiceBusy && !(window.BTCA_VOICE && window.BTCA_VOICE.isListening())) {
        clearFormaNoteVoiceTimer();
        syncFormaNoteVoiceTimer(content);
        return;
      }
      if (Date.now() >= formaNoteVoiceEndsAt) {
        syncFormaNoteVoiceTimer(content);
        clearFormaNoteVoiceTimer();
        return;
      }
      syncFormaNoteVoiceTimer(content);
    }, 250);
  }

  function cancelFormaNoteVoice() {
    formaNoteVoiceBusy = false;
    clearFormaNoteVoiceTimer();
    if (window.BTCA_VOICE && typeof window.BTCA_VOICE.isListening === "function" && window.BTCA_VOICE.isListening()) {
      window.BTCA_VOICE.cancel();
    }
  }

  function syncFormaNoteMic(content) {
    var btn = content && content.querySelector("[data-btca-forma-note-mic]");
    if (!btn) return;
    var img = btn.querySelector("img");
    var listening = Boolean(window.BTCA_VOICE && window.BTCA_VOICE.isListening()) || formaNoteVoiceBusy;
    if (img) img.src = brandingUrl(listening ? BRANDING_MIC_LISTEN : BRANDING_MIC_READY);
    btn.classList.toggle("is-listening", listening);
    btn.setAttribute("aria-pressed", listening ? "true" : "false");
    if (!listening) clearFormaNoteVoiceTimer();
    syncFormaNoteVoiceTimer(content);
  }

  function polishFormaNoteSpeech(text) {
    var raw = String(text || "").replace(/^[^\S\n]+|[^\S\n]+$/g, "");
    if (!raw) return "";
    if (window.BTCA_VOICE && typeof window.BTCA_VOICE.polishNoteText === "function") {
      return window.BTCA_VOICE.polishNoteText(raw);
    }
    return raw;
  }

  function liveFormaNoteSpeech(text) {
    var raw = String(text || "").replace(/^[^\S\n]+|[^\S\n]+$/g, "");
    if (!raw) return "";
    if (window.BTCA_VOICE && typeof window.BTCA_VOICE.liveNoteText === "function") {
      return window.BTCA_VOICE.liveNoteText(raw);
    }
    return raw;
  }

  function recordingFormaNoteSpeech(text) {
    var raw = String(text || "").replace(/^[^\S\n]+|[^\S\n]+$/g, "");
    if (!raw) return "";
    if (window.BTCA_VOICE && typeof window.BTCA_VOICE.recordingNoteText === "function") {
      return window.BTCA_VOICE.recordingNoteText(raw);
    }
    return liveFormaNoteSpeech(raw);
  }

  function applyFormaNoteVoiceText(content, spoken, polish) {
    var input = content && content.querySelector("[data-btca-forma-note-input]");
    if (!input) return;
    var piece = String(spoken || "").replace(/^[^\S\n]+|[^\S\n]+$/g, "");
    if (polish === "formatted") piece = piece;
    else if (polish === "recording") piece = recordingFormaNoteSpeech(piece);
    else if (polish) piece = polishFormaNoteSpeech(piece);
    else piece = liveFormaNoteSpeech(piece);
    var base = String(formaNoteVoiceBase || "");
    var next = piece
      ? (!base ? piece : (/\n$/.test(base) || /^\n/.test(piece) ? base.replace(/[^\S\n]+$/g, "") + piece : base.replace(/[^\S\n]+$/g, "") + " " + piece))
      : base;
    input.value = next;
    formaNoteDraft.text = next;
    formaNoteDraft.userEdited = true;
    try { input.scrollTop = input.scrollHeight; } catch (e) { /* ignore */ }
    refreshFormaSaveButton(content);
  }

  function refineFormaNoteSpeech(content, spoken) {
    if (!window.BTCA_VOICE || typeof window.BTCA_VOICE.refineNoteText !== "function") return;
    var piece = String(spoken || "").replace(/^[^\S\n]+|[^\S\n]+$/g, "");
    if (!piece) return;
    var base = String(formaNoteVoiceBase || "");
    window.BTCA_VOICE.refineNoteText(piece).then(function (polished) {
      var input = content && content.querySelector("[data-btca-forma-note-input]");
      if (!input || !input.isConnected) return;
      var current = String(input.value || "");
      var expected = polishFormaNoteSpeech(piece);
      var expectedFull = expected
        ? (!base ? expected : (/\n$/.test(base) || /^\n/.test(expected) ? base.replace(/[^\S\n]+$/g, "") + expected : base.replace(/[^\S\n]+$/g, "") + " " + expected))
        : base;
      if (current !== expectedFull) return;
      applyFormaNoteVoiceText(content, polished, "formatted");
    }).catch(function () { /* локальная правка уже стоит */ });
  }

  function finishFormaNoteVoice(content, rawText) {
    formaNoteVoiceBusy = false;
    clearFormaNoteVoiceTimer();
    applyFormaNoteVoiceText(content, rawText, true);
    refineFormaNoteSpeech(content, rawText);
    syncFormaNoteMic(content);
  }

  function stopFormaNoteVoice(content) {
    if (!formaNoteVoiceBusy && !(window.BTCA_VOICE && window.BTCA_VOICE.isListening())) return;
    formaNoteVoiceBusy = true;
    if (!window.BTCA_VOICE) {
      formaNoteVoiceBusy = false;
      syncFormaNoteMic(content);
      return;
    }
    window.BTCA_VOICE.stop().then(function (text) {
      finishFormaNoteVoice(content, text);
    }).catch(function () {
      formaNoteVoiceBusy = false;
      syncFormaNoteMic(content);
    });
  }

  function refreshFormaSaveButton(content) {
    if (!content) return;
    var forma = computeFormaRows();
    if (forma.canSave) {
      syncFormaSaveButton(content, true);
      return;
    }
    if (!forma.allActiveOkAreEmptyOrValid) {
      syncFormaSaveButton(content, false);
      return;
    }
    var seq = ++formaNoteSaveSeq;
    var date = String(state.ui.trainingDate || "");
    var ex = String(state.ui.exerciseValue || "");
    var note = normalizeFormaNoteText(readFormaNoteInput(content));
    if (!DB || typeof DB.hasOwnCluster !== "function") {
      syncFormaSaveButton(content, false);
      return;
    }
    Promise.all([DB.hasOwnCluster(date, ex), DB.getNote(date, ex)]).then(function (parts) {
      if (seq !== formaNoteSaveSeq || !content.isConnected) return;
      if (String(state.ui.trainingDate || "") !== date || String(state.ui.exerciseValue || "") !== ex) return;
      formaNoteDraft.stored = String(parts[1] || "");
      var dirtyNote = formaNoteDraft.userEdited && note !== formaNoteDraft.stored;
      syncFormaSaveButton(content, !!parts[0] && dirtyNote);
    }).catch(function () {
      if (seq !== formaNoteSaveSeq) return;
      syncFormaSaveButton(content, false);
    });
  }

  function hydrateFormaNote(content) {
    var date = String(state.ui.trainingDate || "");
    var ex = String(state.ui.exerciseValue || "");
    if (formaNoteDraft.hydrated && formaNoteDraft.date === date && formaNoteDraft.exercise === ex) {
      refreshFormaSaveButton(content);
      return;
    }
    if (!DB || typeof DB.getNote !== "function") {
      refreshFormaSaveButton(content);
      return;
    }
    DB.getNote(date, ex).then(function (text) {
      if (!content || !content.isConnected) return;
      if (String(state.ui.trainingDate || "") !== date || String(state.ui.exerciseValue || "") !== ex) return;
      var stored = String(text || "");
      formaNoteDraft.stored = stored;
      formaNoteDraft.hydrated = true;
      if (!formaNoteDraft.userEdited && !formaNoteFieldCleared) {
        formaNoteDraft.text = stored;
        var input = content.querySelector("[data-btca-forma-note-input]");
        if (input && document.activeElement !== input) input.value = stored;
      }
      refreshFormaSaveButton(content);
    }).catch(function () {
      refreshFormaSaveButton(content);
    });
  }

  function wireFormaNote(content) {
    var input = content.querySelector("[data-btca-forma-note-input]");
    var mic = content.querySelector("[data-btca-forma-note-mic]");
    if (input) {
      input.addEventListener("input", function () {
        formaNoteFieldCleared = false;
        formaNoteDraft.text = String(input.value || "");
        formaNoteDraft.userEdited = true;
        refreshFormaSaveButton(content);
      });
    }
    if (mic) {
      mic.addEventListener("pointerdown", function (event) {
        event.preventDefault();
      });
      mic.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        if (!input) return;
        if (formaNoteVoiceBusy || (window.BTCA_VOICE && window.BTCA_VOICE.isListening())) {
          scrollFormaTableToBottom(content);
          stopFormaNoteVoice(content);
          return;
        }
        formaNoteVoiceBase = String(input.value || "");
        scrollFormaTableToBottom(content);
        try {
          if (document.activeElement === input) input.blur();
        } catch (e) { /* ignore */ }
        if (!window.BTCA_VOICE || typeof window.BTCA_VOICE.start !== "function") return;
        formaNoteVoiceBusy = true;
        startFormaNoteVoiceTimer(content);
        syncFormaNoteMic(content);
        window.BTCA_VOICE.start({
          maxListenMs: 60000,
          silenceMs: 0,
          utterancePauseMs: 2000,
          accumulate: true,
          onPartial: function (text) {
            if (!input.isConnected) return;
            applyFormaNoteVoiceText(content, text, "recording");
          },
          onUtterancePause: function (text) {
            if (!input.isConnected) return;
            applyFormaNoteVoiceText(content, text, true);
          },
          onSilence: function () {
            if (!formaNoteVoiceBusy && !(window.BTCA_VOICE && window.BTCA_VOICE.isListening())) return;
            stopFormaNoteVoice(content);
          }
        }).then(function () {
          formaNoteVoiceBusy = Boolean(window.BTCA_VOICE && window.BTCA_VOICE.isListening());
          if (formaNoteVoiceBusy) startFormaNoteVoiceTimer(content);
          syncFormaNoteMic(content);
        }).catch(function () {
          formaNoteVoiceBusy = false;
          clearFormaNoteVoiceTimer();
          syncFormaNoteMic(content);
        });
      });
    }
    if (window.BTCA_VOICE && typeof window.BTCA_VOICE.preload === "function") {
      window.BTCA_VOICE.preload();
    }
    syncFormaNoteMic(content);
    hydrateFormaNote(content);
  }

  function renderFormaTab(content) {
    captureFormaNoteDraft(content);
    resetFormaNoteDraftIfContextChanged();
    cancelFormaNoteVoice();
    formaOkFocusState.task = null;
    var forma = computeFormaRows();
    state.formaFlags.invalidData = !forma.allActiveOkAreEmptyOrValid;
    var dateLabel = formatIsoDateAsDdMmYyyy(state.ui.trainingDate) || state.ui.trainingDate;
    var exerciseLabel = labelForExerciseValue(state.ui.exerciseValue);
    var exerciseOptions = buildNavExercisePickerOptions(NAV_SECTION_FILTER_ALL).filter(function (o) {
      return o.value !== NAV_FILTER_ALL;
    });
    var b5 = b5FromSelectValue(state.ui.exerciseValue);

    content.innerHTML =
      '<div class="btca-l1-tab btca-l1-forma">' +
      '<div class="btca-l1-sticky-head">' +
      '<div class="btca-l1-toolbar btca-l1-toolbar-top">' +
      '<div class="btca-l1-forma-date-col">' +
      '<span class="btca-l1-field-label">Дата</span>' +
      dateFaceHtml(dateLabel, 'data-btca-forma-date aria-label="Дата тренировки"') +
      "</div>" +
      '<div class="btca-l1-trailing-wrap" data-btca-forma-trailing>' +
      saveButtonHtml(forma.canSave, "data-btca-forma-save") +
      "</div></div>" +
      '<div class="btca-l1-toolbar btca-l1-toolbar-second">' +
      '<div class="btca-l1-exercise-row">' +
      '<div class="btca-l1-exercise-col">' +
      '<span class="btca-l1-field-label">Упражнение</span>' +
      filterFaceHtml(exerciseLabel, { wide: true, dataAttr: "data-btca-forma-exercise" }) +
      "</div>" +
      '<div class="btca-l1-trailing-slot">' +
      greenArrowHtml({ dataAttr: 'data-btca-forma-desc aria-label="Описание упражнения"' }) +
      "</div></div></div>" +
      '<div class="btca-l1-banner">' + escapeHtml(formaBannerText()) + "</div></div>" +
      '<div class="btca-l1-tab-body btca-l1-forma-body">' +
      '<div class="btca-l1-table-area"><div class="btca-l1-table-wrap">' +
      formaTableHeadHtml(b5FromSelectValue(state.ui.exerciseValue)) +
      '<div class="btca-l1-table-scroll" data-btca-forma-table-scroll><div class="btca-l1-table-body">' +
      forma.rows.map(function (row, idx) {
        var rowClass = !row.active || row.required === null ? "btca-l1-table__row--unused" : (idx % 2 ? "btca-l1-table__row--odd" : "btca-l1-table__row--even");
        var okCell = row.active && row.required !== null
          ? '<div class="btca-l1-table-cell btca-l1-col--ok' + (row.invalid ? " btca-l1-table-cell--invalid" : "") +
          '" data-btca-forma-ok-slot="' + row.task + '"></div>'
          : '<div class="btca-l1-table-cell btca-l1-col--ok btca-l1-table-cell--unused"></div>';
        return '<div class="btca-l1-table-row ' + rowClass + '">' +
          '<div class="btca-l1-table-cell btca-l1-col--task"><span class="btca-l1-td' +
          (!row.active ? " btca-l1-td--muted" : " btca-l1-td--task") + '">' +
          (row.active ? String(row.task) : "") + "</span></div>" +
          '<div class="btca-l1-table-cell btca-l1-col--req"><span class="btca-l1-td' +
          (!row.active ? " btca-l1-td--muted" : "") + '">' +
          (row.required == null ? "" : String(row.required)) + "</span></div>" +
          okCell +
          '<div class="btca-l1-table-cell btca-l1-col--pct"><span class="btca-l1-td' +
          (!row.active ? " btca-l1-td--muted" : "") + '">' + escapeHtml(row.pct) + "</span></div></div>";
      }).join("") +
      "</div>" +
      formaNotePanelHtml() +
      "</div></div></div></div></div>";

    content.querySelector("[data-btca-forma-date]").addEventListener("click", function () {
      openDateInput(state.ui.trainingDate, function (iso) {
        state.formaFlags.suppressExerciseActive = false;
        state.formaFlags.statusOverride = null;
        state.ui.trainingDate = iso;
        applyUiPatch({ trainingDate: iso });
        renderFormaTab(content);
        renderTitleBar();
      });
    });
    content.querySelector("[data-btca-forma-exercise]").addEventListener("click", function (event) {
      openPicker("Упражнение", exerciseOptions, state.ui.exerciseValue, function (value) {
        state.formaFlags.suppressExerciseActive = false;
        state.formaFlags.statusOverride = null;
        state.ui.exerciseValue = value;
        state.ui.taskOk = {};
        state.ui.nav.exerciseFilterKey = value;
        state.ui.nav.sectionKey = sectionKeyForExerciseValue(value);
        applyUiPatch({ exerciseValue: value, taskOk: {}, nav: { exerciseFilterKey: value, sectionKey: state.ui.nav.sectionKey } });
        formaNoteFieldCleared = true;
        formaNoteDraft = { date: String(state.ui.trainingDate || ""), exercise: String(value || ""), text: "", stored: "", hydrated: false, userEdited: false };
        renderFormaTab(content);
        renderTitleBar();
        scrollFormaTableToTop(content);
      }, event.currentTarget);
    });
    content.querySelector("[data-btca-forma-desc]").addEventListener("click", function () {
      openExerciseImage({
        exerciseValue: state.ui.exerciseValue,
        title: exerciseLabel,
        returnTo: "forma",
        step: "portrait",
      });
    });
    var formaRoot = content.querySelector(".btca-l1-forma");
    if (formaRoot) {
      bindHorizontalSwipe(formaRoot, {
        onSwipeRight: function () {
          openExerciseImage({
            exerciseValue: state.ui.exerciseValue,
            title: exerciseLabel,
            returnTo: "forma",
            step: "portrait",
          });
        },
      });
    }
    mountFormaOkCells(content, forma);
    wireFormaOkInputs(content);
    wireFormaNote(content);
    refreshFormaSaveButton(content);
    wireFormaSaveOnContent(content);
  }

  function wireFormaSaveOnContent(content) {
    if (!content || content._formaSaveTouchWired) return;
    content._formaSaveTouchWired = true;
    content.addEventListener("touchstart", function (event) {
      if (!state.mounted || !state.ui || state.ui.tab !== "forma") return;
      var btn = event.target.closest("[data-btca-forma-save]");
      if (!btn) return;
      if (event.cancelable) event.preventDefault();
      event.stopPropagation();
      markFormaNumpadInteraction();
      saveFormaCluster(content);
    }, { capture: true, passive: false });
    content.addEventListener("click", function (event) {
      if (!state.mounted || !state.ui || state.ui.tab !== "forma") return;
      if (useFormaCustomNumpad()) return;
      var btn = event.target.closest("[data-btca-forma-save]");
      if (!btn) return;
      event.preventDefault();
      event.stopPropagation();
      saveFormaCluster(content);
    }, true);
  }

  function openDateInput(currentIso, onPick, title) {
    if (typeof window.__BTCA_OPEN_DATE_INPUT__ === "function") {
      window.__BTCA_OPEN_DATE_INPUT__(currentIso, onPick, title);
    }
  }

  function buildFormaSaveRows() {
    syncUiFromDb();
    var b5 = b5FromSelectValue(state.ui.exerciseValue);
    var rules = exerciseRulesL1(b5);
    var okByTask = state.ui.taskOk || {};
    var rows = [];
    for (var task = 1; task <= 12; task += 1) {
      var req = rules.requiredByTask[task - 1];
      var okRaw = okByTask[String(task)] || "";
      var okParsed = parseNonNegativeInt(okRaw);
      var ok = okParsed === null || Number.isNaN(okParsed) ? null : Number(okParsed);
      rows.push({ task: task, req: req === null ? null : Number(req), ok: ok });
    }
    return rows;
  }

  function saveFormaCluster(contentFromCaller) {
    if (formaSaveInFlight) return;
    var content = contentFromCaller || (state.root && state.root.querySelector("[data-btca-level3-content]"));
    if (content) {
      closeFormaOkCell(content);
      mergeDomTaskOkIntoState(content);
    } else {
      syncUiFromDb();
    }
    blurActiveField();
    var forma = computeFormaRows();
    function finishSaveCycle() {
      clearFormaSaveWatchdog();
      formaSaveInFlight = false;
    }
    function resolveNoteText() {
      if (formaNoteDraft.userEdited) {
        formaNoteDraft.text = readFormaNoteInput(content);
        return Promise.resolve(normalizeFormaNoteText(formaNoteDraft.text));
      }
      if (formaNoteFieldCleared) {
        if (formaNoteDraft.hydrated) {
          return Promise.resolve(normalizeFormaNoteText(formaNoteDraft.stored));
        }
        if (!DB || typeof DB.getNote !== "function") {
          return Promise.resolve(normalizeFormaNoteText(formaNoteDraft.stored));
        }
        return DB.getNote(state.ui.trainingDate, state.ui.exerciseValue).then(function (text) {
          formaNoteDraft.stored = String(text || "");
          formaNoteDraft.hydrated = true;
          return normalizeFormaNoteText(formaNoteDraft.stored);
        });
      }
      if (formaNoteDraft.hydrated) {
        formaNoteDraft.text = readFormaNoteInput(content);
        return Promise.resolve(normalizeFormaNoteText(formaNoteDraft.text));
      }
      if (!DB || typeof DB.getNote !== "function") {
        return Promise.resolve(normalizeFormaNoteText(readFormaNoteInput(content)));
      }
      return DB.getNote(state.ui.trainingDate, state.ui.exerciseValue).then(function (text) {
        var stored = String(text || "");
        formaNoteDraft.stored = stored;
        formaNoteDraft.hydrated = true;
        if (!formaNoteDraft.userEdited && !formaNoteFieldCleared) {
          formaNoteDraft.text = stored;
          var input = content && content.querySelector("[data-btca-forma-note-input]");
          if (input) input.value = stored;
        }
        return normalizeFormaNoteText(formaNoteFieldCleared ? formaNoteDraft.stored : readFormaNoteInput(content));
      });
    }
    var noteText = "";
    function markSavedNote() {
      formaNoteDraft.stored = noteText;
      formaNoteDraft.text = "";
      formaNoteDraft.hydrated = true;
      formaNoteDraft.userEdited = false;
      formaNoteFieldCleared = true;
    }
    function showSaveError() {
      state.formaFlags.statusOverride = { text: "Ошибка записи", tone: "error" };
      renderTitleBar();
    }
    function showSavedAndRefresh() {
      markSavedNote();
      state.formaFlags.suppressExerciseActive = true;
      state.formaFlags.statusOverride = { text: "Данные записаны!", tone: "active" };
      window.setTimeout(function () {
        state.formaFlags.statusOverride = null;
        state.formaFlags.suppressExerciseActive = false;
        renderTitleBar();
      }, 5000);
      refreshBazaContext().then(function () {
        renderActiveTab();
        renderTitleBar();
      });
    }
    if (!forma.canSave) {
      if (!forma.allActiveOkAreEmptyOrValid) {
        state.formaFlags.statusOverride = { text: "Некорректные данные", tone: "error" };
        renderTitleBar();
        return;
      }
      if (!DB || typeof DB.hasOwnCluster !== "function") {
        state.formaFlags.statusOverride = { text: "Введите данные", tone: "error" };
        renderTitleBar();
        return;
      }
      formaSaveInFlight = true;
      armFormaSaveWatchdog();
      resolveNoteText().then(function (resolved) {
        noteText = resolved;
        return DB.hasOwnCluster(state.ui.trainingDate, state.ui.exerciseValue);
      }).then(function (has) {
        if (!has) {
          state.formaFlags.statusOverride = { text: "Введите данные", tone: "error" };
          renderTitleBar();
          return;
        }
        state.formaFlags.statusOverride = { text: "Сохранение…", tone: "active" };
        renderTitleBar();
        return DB.saveNote(state.ui.trainingDate, state.ui.exerciseValue, noteText).then(function (res) {
          if (!res || !res.ok) {
            showSaveError();
            return;
          }
          showSavedAndRefresh();
        });
      }).catch(function () {
        showSaveError();
      }).then(finishSaveCycle);
      return;
    }
    formaSaveInFlight = true;
    armFormaSaveWatchdog();
    state.formaFlags.statusOverride = { text: "Сохранение…", tone: "active" };
    renderTitleBar();
    var rows = buildFormaSaveRows();
    var savePromise = DB.flushUiState ? DB.flushUiState() : Promise.resolve();
    resolveNoteText().then(function (resolved) {
      noteText = resolved;
      return savePromise;
    }).then(function () {
      return DB.saveCluster({
        date: state.ui.trainingDate,
        exercise: state.ui.exerciseValue,
        rows: rows,
      });
    }).then(function (res) {
      if (!res || !res.ok) {
        showSaveError();
        return;
      }
      return DB.saveNote(state.ui.trainingDate, state.ui.exerciseValue, noteText).then(function (noteRes) {
        if (!noteRes || !noteRes.ok) {
          showSaveError();
          return;
        }
        state.ui.taskOk = {};
        state.ui.baza.periodFrom = state.ui.trainingDate;
        state.ui.baza.periodTo = state.ui.trainingDate;
        state.ui.baza.exercise = state.ui.exerciseValue;
        state.ui.baza.task = "all";
        state.ui.baza.dataSource = "own";
        applyUiPatch({
          taskOk: {},
          baza: {
            periodFrom: state.ui.trainingDate,
            periodTo: state.ui.trainingDate,
            exercise: state.ui.exerciseValue,
            task: "all",
            dataSource: "own",
          },
        });
        showSavedAndRefresh();
      });
    }).catch(function () {
      showSaveError();
    }).then(finishSaveCycle);
  }

  function refreshBazaStats() {
    return DB.combinedDbStats().then(function (stats) {
      state.bazaStats.empty = stats.empty;
      state.bazaStats.hasOwn = (stats.ownRows || 0) > 0;
      state.bazaStats.hasForeign = (stats.foreignRows || 0) > 0;
      state.bazaStats.fillText = stats.empty ? "пуста" : DB.bazaFillStatusText(stats.filledRows, stats.maxRows);
      state.bazaOwnEmpty = (stats.ownRows || 0) <= 0;
    });
  }

  function refreshBazaContext() {
    var baza = state.ui.baza;
    var today = DB.formatYmd(new Date());
    var from = baza.periodFrom || today;
    var to = baza.periodTo || today;
    var src = baza.dataSource === "foreign" ? "foreign" : "own";
    var ex = baza.exercise;
    var tk = baza.task;
    return Promise.all([
      DB.dbStats(),
      refreshBazaStats(),
      DB.hasForeignDatabase(),
      DB.loadImportFileIdentifier(),
      DB.loadUserFileIdentifier(),
      DB.bazaQuery({ from: from, to: to, exercise: "all", task: "all" }),
    ]).then(function (parts) {
      var ownStats = parts[0];
      var foreignAvailable = parts[2];
      state.bazaForeignAvailable = foreignAvailable;
      state.bazaImportLabelId = parts[3] || "";
      state.bazaUserFileId = parts[4] || "";
      state.bazaOwnKeys = parts[5].exercises || [];
      state.bazaOwnEmpty = Number(ownStats.totalRows || 0) <= 0;

      return (foreignAvailable
        ? DB.foreignBazaQuery({ from: from, to: to, exercise: "all", task: "all" })
        : Promise.resolve({ exercises: [] })
      ).then(function (foreignRes) {
        state.bazaForeignKeys = foreignRes.exercises || [];

        if (!foreignAvailable && src === "foreign") {
          src = "own";
          ex = "all";
        }

        if (baza.showAll) {
          src = "own";
          ex = "all";
          tk = "all";
          state.bazaNoExercisesInPeriod = false;
        } else if (state.bazaOwnEmpty && foreignAvailable && (ex === "all" || ex === "__foreign_data__") && src !== "foreign") {
          src = "foreign";
          ex = "__foreign_data__";
        }

        if (ex === "all" && src === "foreign") {
          ex = "__foreign_data__";
        }

        if (
          ex !== "all" &&
          ex !== "__foreign_data__" &&
          !isBazaExerciseSelectionValid(ex, src)
        ) {
          if (state.bazaOwnEmpty && foreignAvailable) {
            src = "foreign";
            ex = "__foreign_data__";
          } else {
            src = "own";
            ex = "all";
          }
          tk = "all";
        }

        var sectionKeys = src === "foreign" ? state.bazaForeignKeys : state.bazaOwnKeys;
        state.bazaNoExercisesInPeriod = baza.showAll ? false : sectionKeys.length === 0;

        if (src !== baza.dataSource || ex !== baza.exercise || tk !== baza.task) {
          state.ui.baza.dataSource = src;
          state.ui.baza.exercise = ex;
          state.ui.baza.task = tk;
          applyUiPatch({ baza: { dataSource: src, exercise: ex, task: tk } });
        }

        if (state.bazaNoExercisesInPeriod) {
          state.bazaRuleTasks = [];
          state.bazaRows = [];
          state.bazaExpandedRows = [];
          return;
        }

        return refreshBazaRowsWithReconcile();
      });
    });
  }

  function refreshBazaRowsWithReconcile() {
    return refreshBazaRows().then(function () {
      if (reconcileBazaExerciseChartState()) return refreshBazaRows();
    });
  }

  function bazaExerciseForQuery(exercise) {
    return exercise === "__foreign_data__" ? "all" : exercise;
  }

  /** Номера задач с реальными данными (ok/sets > 0), не пустые слоты Формы. */
  function tasksWithDataFromBazaResult(result) {
    var seen = {};
    (result && result.rows ? result.rows : []).forEach(function (r) {
      var t = Number(r.task);
      if (!Number.isFinite(t) || t < 1) return;
      var ok = r.ok == null ? null : Number(r.ok);
      var sets = r.sets == null ? null : Number(r.sets);
      if ((ok != null && Number.isFinite(ok) && ok > 0) || (sets != null && Number.isFinite(sets) && sets > 0)) {
        seen[t] = true;
      }
    });
    var fromRows = Object.keys(seen).map(Number).sort(function (a, b) { return a - b; });
    if (fromRows.length) return fromRows;
    // Fallback: поле tasks из запроса БД (уже отфильтровано по ok/sets).
    return (result && result.tasks ? result.tasks : [])
      .map(Number)
      .filter(function (n) { return Number.isFinite(n) && n >= 1; })
      .sort(function (a, b) { return a - b; });
  }

  function applyBazaTasksFromQuery(queryEx, result) {
    if (queryEx === "all") {
      state.bazaRuleTasks = [];
      return;
    }
    var tasks = tasksWithDataFromBazaResult(result);
    state.bazaRuleTasks = tasks;
    var tk = String(state.ui.baza.task || "all");
    if (tk !== "all" && tasks.indexOf(Number(tk)) < 0) {
      state.ui.baza.task = "all";
      applyUiPatch({ baza: { task: "all" } });
    }
  }

  function refreshBazaRows() {
    var baza = state.ui.baza;
    var queryEx = bazaExerciseForQuery(baza.exercise);
    var src = baza.dataSource === "foreign" ? "foreign" : "own";
    return DB.bazaQueryForSource(src, {
      from: baza.periodFrom,
      to: baza.periodTo,
      exercise: queryEx,
      task: "all",
    }).then(function (result) {
      state.bazaRows = result.rows || [];
      applyBazaTasksFromQuery(queryEx, result);
      if (!BAZA || queryEx === "all") {
        state.bazaExpandedRows = [];
        return result;
      }
      state.bazaExpandedRows = BAZA.expandBazaRows(
        state.bazaRows,
        queryEx,
        exerciseRulesL1,
        b5FromSelectValue
      );
      return result;
    });
  }

  function reconcileBazaExerciseChartState() {
    var baza = state.ui.baza;
    var ex = baza.exercise;
    if (!ex || ex === "all" || ex === "__foreign_data__") return false;
    var src = baza.dataSource === "foreign" ? "foreign" : "own";
    if (state.bazaNoExercisesInPeriod) return false;
    if (!isBazaExerciseSelectionValid(ex, src)) {
      state.ui.baza.exercise = "all";
      state.ui.baza.task = "all";
      state.bazaRuleTasks = [];
      applyUiPatch({ baza: { exercise: "all", task: "all" } });
      return true;
    }
    if (state.bazaExpandedRows.length > 0) return false;
    // Есть сырые строки БД — не сбрасываем упражнение (задачи уже из БД).
    if ((state.bazaRows || []).length > 0) return false;
    state.ui.baza.exercise = "all";
    state.ui.baza.task = "all";
    state.bazaRuleTasks = [];
    applyUiPatch({ baza: { exercise: "all", task: "all" } });
    return true;
  }

  function mountBazaDiagramInTab(content) {
    var DIAG = window.BTCA_BAZA_DIAGRAM;
    if (!DIAG) return;
    var baza = state.ui.baza;
    var root = content.querySelector("[data-btca-baza-diagram-capture]");
    if (!root || !state.bazaExpandedRows.length) return;
    var panel = content.closest("[data-btca-level3-content]") || content;
    var fallback = panel ? Math.max(280, panel.clientWidth - 24) : 320;
    var mount = function () {
      DIAG.mountBazaDiagram(
        root,
        state.bazaExpandedRows,
        state.bazaRuleTasks.slice(),
        baza.task,
        fallback
      );
    };
    requestAnimationFrame(function () {
      requestAnimationFrame(mount);
    });
  }

  function showBazaToast(message, color) {
    var DLG = window.BTCA_BAZA_DIALOGS;
    if (state.bazaToastTimer) {
      window.clearTimeout(state.bazaToastTimer);
      state.bazaToastTimer = null;
    }
    state.bazaToast = {
      message: message,
      color: color || (DLG ? DLG.TOAST_SUCCESS : "#111111"),
    };
    renderBazaToast();
    state.bazaToastTimer = window.setTimeout(function () {
      state.bazaToast = null;
      state.bazaToastTimer = null;
      renderBazaToast();
    }, DLG ? DLG.TOAST_MS : 3000);
  }

  function showBazaSuccessToast() {
    var DLG = window.BTCA_BAZA_DIALOGS;
    showBazaToast(DLG ? DLG.TOAST_MSG_SUCCESS : "Успех!", DLG && DLG.TOAST_SUCCESS);
  }

  function showBazaErrorToast(message) {
    var DLG = window.BTCA_BAZA_DIALOGS;
    showBazaToast(message || (DLG && DLG.TOAST_MSG_IMPORT_ERROR) || "Ошибка импорта", DLG && DLG.TOAST_ERROR);
  }

  function renderBazaToast() {
    var DLG = window.BTCA_BAZA_DIALOGS;
    var host = state.root && state.root.querySelector("[data-btca-level3-baza-toast]");
    if (!host) return;
    if (!state.bazaToast) {
      host.setAttribute("hidden", "hidden");
      host.innerHTML = "";
      return;
    }
    host.removeAttribute("hidden");
    host.innerHTML = DLG
      ? DLG.buildToastHtml(state.bazaToast.message, state.bazaToast.color)
      : '<div class="btca-baza-toast-layer btca-baza-toast-layer--show" role="status"><div class="btca-baza-toast-card btca-baza-toast-card--success">' +
      escapeHtml(state.bazaToast.message) + "</div></div>";
    var layer = host.querySelector(".btca-baza-toast-layer");
    if (layer) {
      layer.classList.remove("btca-baza-toast-layer--show");
      void layer.offsetWidth;
      requestAnimationFrame(function () {
        layer.classList.add("btca-baza-toast-layer--show");
      });
    }
  }

  function wireBazaIdentifierInput(layer) {
    var DLG = window.BTCA_BAZA_DIALOGS;
    if (!DLG || !DLG.wireBazaIdentifierInput) return;
    DLG.wireBazaIdentifierInput(layer, function (value, host) {
      state.bazaIdentifierDraft = value;
      state.bazaIdentifierError = "";
      var confirmBtn = host && host.querySelector("[data-btca-baza-id-confirm]");
      var ok = String(value || "").trim().length > 0;
      if (confirmBtn) {
        confirmBtn.disabled = !ok;
        confirmBtn.classList.toggle("btca-baza-dialog-icon-btn--disabled", !ok);
      }
    });
  }

  function validateBazaIdentifierInput(raw) {
    var DLG = window.BTCA_BAZA_DIALOGS;
    if (DLG && DLG.validateBazaIdentifierInput) return DLG.validateBazaIdentifierInput(raw);
    var trimmed = String(raw || "").trim();
    if (!trimmed) return { ok: false, error: "Введите идентификатор." };
    return { ok: true, value: trimmed };
  }

  function bazaMenuCapabilities() {
    var chartMeta = getBazaChartMeta(state.ui.baza, bazaFiltersDisabled());
    return {
      canExport: state.bazaStats.hasOwn,
      canImportView: !state.bazaStats.hasForeign && !state.bazaForeignAvailable,
      canImportOverwrite: true,
      canDeleteOwn: !state.bazaOwnEmpty,
      canDeleteForeign: state.bazaStats.hasForeign,
      canScreenshot: chartMeta.showChart && state.bazaExpandedRows.length > 0,
      canShowAll: !state.bazaStats.empty,
    };
  }

  function bazaFiltersDisabled() {
    return Boolean(state.bazaStats.empty);
  }

  function renderBazaMenuLayer() {
    var layer = state.root && state.root.querySelector("[data-btca-level3-baza-menu-layer]");
    if (!layer) return;
    if (!state.bazaMenuOpen) {
      closeBazaSubmenus();
      closeSlideMenuLayer(layer);
      return;
    }
    var caps = bazaMenuCapabilities();
    var SL = window.BTCA_SLIDE_MENU;
    var canOpenDeleteSub = caps.canDeleteOwn || caps.canDeleteForeign;
    var deleteSubPanelHtml = buildBazaDeleteSubmenuItems(caps);
    var importSubPanelHtml = buildBazaImportSubmenuItems(caps);
    var items =
      '<button type="button" class="btca-l1-baza-sheet-menu__item' + (caps.canExport ? "" : " btca-l1-baza-sheet-menu__item--disabled") +
      '" data-btca-baza-action="export">' +
      bazaMenuTriIconHtml("export") +
      "<span>Экспорт</span></button>" +
      '<button type="button" class="btca-l1-baza-sheet-menu__item btca-l2-baza-menu__import-toggle' +
      (state.bazaImportSubmenuOpen ? " btca-l2-baza-menu__delete-toggle--open" : "") +
      '" data-btca-baza-import-toggle aria-expanded="' + (state.bazaImportSubmenuOpen ? "true" : "false") +
      '" aria-haspopup="true">' +
      bazaMenuTriIconHtml("import") +
      "<span>Импорт</span><span class=\"btca-l2-baza-menu__chevron\" aria-hidden=\"true\"></span></button>" +
      '<button type="button" class="btca-l1-baza-sheet-menu__item btca-l2-baza-menu__delete-toggle' +
      (state.bazaDeleteSubmenuOpen ? " btca-l2-baza-menu__delete-toggle--open" : "") +
      (canOpenDeleteSub ? "" : " btca-l1-baza-sheet-menu__item--disabled") +
      '" data-btca-baza-delete-toggle aria-expanded="' + (state.bazaDeleteSubmenuOpen ? "true" : "false") +
      '" aria-haspopup="true"><span class="btca-l2-baza-menu__icon" aria-hidden="true">🔴</span><span>Удалить данные</span><span class="btca-l2-baza-menu__chevron" aria-hidden="true"></span></button>' +
      '<button type="button" class="btca-l1-baza-sheet-menu__item' + (caps.canScreenshot ? "" : " btca-l1-baza-sheet-menu__item--disabled") +
      '" data-btca-baza-action="screenshot"><span class="btca-l2-baza-menu__icon btca-l2-baza-menu__icon--shot" aria-hidden="true">📷</span><span>Скриншот</span></button>' +
      '<button type="button" class="btca-l1-baza-sheet-menu__item' + (caps.canShowAll ? "" : " btca-l1-baza-sheet-menu__item--disabled") +
      '" data-btca-baza-action="showAll"><span class="btca-l2-baza-menu__icon btca-l2-baza-menu__icon--show-all" aria-hidden="true">Σ</span><span>Показать всё</span></button>';
    layer.removeAttribute("hidden");
    layer.classList.toggle("btca-level1-menu-layer--delete-sub-open", !!state.bazaDeleteSubmenuOpen);
    layer.classList.toggle("btca-level1-menu-layer--import-sub-open", !!state.bazaImportSubmenuOpen);
    layer.innerHTML =
      '<button class="btca-level1-menu-backdrop" type="button" data-btca-baza-menu-close aria-label="Закрыть меню"></button>' +
      (SL
        ? buildBazaSlideMenuHost(items) + buildBazaDeleteSubmenuAnchor(deleteSubPanelHtml) + buildBazaImportSubmenuAnchor(importSubPanelHtml)
        : '<nav class="btca-l1-baza-sheet-menu" aria-label="Меню базы">' + items + "</nav>");
    requestAnimationFrame(function () {
      positionBazaSheetMenuBelowTrigger(layer);
      if (state.bazaDeleteSubmenuOpen) {
        positionBazaDeleteSubmenu(layer);
        var delAnchor = layer.querySelector("[data-btca-baza-delete-sub]");
        if (delAnchor) delAnchor.classList.add("is-open");
      }
      if (state.bazaImportSubmenuOpen) {
        positionBazaImportSubmenu(layer);
        var impAnchor = layer.querySelector("[data-btca-baza-import-sub]");
        if (impAnchor) impAnchor.classList.add("is-open");
      }
      if (SL) SL.openLayer(layer);
    });
    layer.onclick = function (event) {
      if (event.target.closest("[data-btca-baza-delete-sub]")) {
        event.stopPropagation();
      }
      if (event.target.closest("[data-btca-baza-import-sub]")) {
        event.stopPropagation();
      }
      if (event.target.closest("[data-btca-baza-menu-close]")) {
        state.bazaMenuOpen = false;
        closeBazaSubmenus();
        renderBazaMenuLayer();
        return;
      }
      if (event.target.closest("[data-btca-baza-import-toggle]")) {
        closeBazaDeleteSubmenu();
        state.bazaImportSubmenuOpen = !state.bazaImportSubmenuOpen;
        updateBazaImportSubmenu(layer);
        return;
      }
      if (event.target.closest("[data-btca-baza-delete-toggle]")) {
        if (!canOpenDeleteSub) return;
        closeBazaImportSubmenu();
        state.bazaDeleteSubmenuOpen = !state.bazaDeleteSubmenuOpen;
        updateBazaDeleteSubmenu(layer);
        return;
      }
      var btn = event.target.closest("[data-btca-baza-action]");
      if (!btn || btn.classList.contains("btca-l1-baza-sheet-menu__item--disabled")) return;
      handleBazaMenuAction(btn.getAttribute("data-btca-baza-action"));
    };
  }

  function openBazaIdentifierDialog(mode) {
    /* Экспорт: если id уже есть — сразу Подтверждение 1, без пустого окна Х/галка. */
    if (mode === "export" && state.bazaUserFileId) {
      state.bazaIdentifierMode = null;
      state.bazaIdentifierError = "";
      openBazaExportConfirm(state.bazaUserFileId);
      return;
    }
    state.bazaIdentifierMode = mode;
    state.bazaIdentifierDraft = state.bazaUserFileId || "";
    state.bazaIdentifierError = "";
    var DLG = window.BTCA_BAZA_DIALOGS;
    if (DLG && typeof DLG.ensureDialogIconsReady === "function") {
      DLG.ensureDialogIconsReady().finally(function () {
        if (state.bazaIdentifierMode) renderBazaIdentifierDialog();
      });
      return;
    }
    renderBazaIdentifierDialog();
  }

  function renderBazaIdentifierDialog() {
    var DLG = window.BTCA_BAZA_DIALOGS;
    var layer = state.root && state.root.querySelector("[data-btca-level3-baza-id-layer]");
    if (!layer || !DLG) return;
    if (!state.bazaIdentifierMode) {
      if (state.bazaExportConfirmStep) {
        renderBazaExportConfirmDialog();
        return;
      }
      layer.setAttribute("hidden", "hidden");
      layer.innerHTML = "";
      return;
    }
    state.bazaExportConfirmStep = null;
    var mode = state.bazaIdentifierMode;
    var hasId = !!state.bazaUserFileId;
    var isImport = mode === "import";
    var showInput = !hasId && !isImport;
    var canConfirm = isImport || hasId || String(state.bazaIdentifierDraft || "").trim().length > 0;
    layer.removeAttribute("hidden");
    layer.innerHTML = DLG.buildLayerWithPanel(
      'data-btca-baza-id-close',
      DLG.buildPanel({
        bodyText: DLG.identifierBodyText(mode, hasId),
        showInput: showInput,
        inputValue: state.bazaIdentifierDraft,
        inputError: state.bazaIdentifierError,
        confirmIcon: "gal",
        canConfirm: canConfirm,
        closeAttr: 'data-btca-baza-id-close',
        confirmAttr: 'data-btca-baza-id-confirm',
      })
    );
    wireBazaIdentifierInput(layer);
    layer.onclick = function (event) {
      if (event.target.closest("[data-btca-baza-id-close]")) {
        state.bazaIdentifierMode = null;
        state.bazaIdentifierError = "";
        renderBazaIdentifierDialog();
        return;
      }
      if (!event.target.closest("[data-btca-baza-id-confirm]")) return;
      var confirmBtn = layer.querySelector("[data-btca-baza-id-confirm]");
      if (confirmBtn && confirmBtn.disabled) return;
      if (mode === "import") {
        state.bazaIdentifierMode = null;
        renderBazaIdentifierDialog();
        runBazaImportPick();
        return;
      }
      if (mode === "overwrite") {
        var overwriteId = state.bazaUserFileId;
        if (!overwriteId) {
          var overwriteInput = layer.querySelector(".btca-baza-dialog-input");
          var overwriteValidation = validateBazaIdentifierInput(
            overwriteInput ? overwriteInput.value : state.bazaIdentifierDraft
          );
          if (!overwriteValidation.ok) {
            state.bazaIdentifierError = overwriteValidation.error;
            renderBazaIdentifierDialog();
            return;
          }
          overwriteId = overwriteValidation.value;
        }
        /* File picker обязан открыться синхронно из click; иначе Safari/Chrome
           блокируют input.click() после await/Promise («тишина»). */
        state.bazaUserFileId = overwriteId;
        state.bazaIdentifierMode = null;
        state.bazaIdentifierError = "";
        renderBazaIdentifierDialog();
        runBazaOverwritePick(overwriteId);
        DB.saveUserFileIdentifier(overwriteId).catch(function () {
          showBazaErrorToast(
            window.BTCA_BAZA_DIALOGS && window.BTCA_BAZA_DIALOGS.TOAST_MSG_IMPORT_ERROR
          );
        });
        return;
      }
      var input = layer.querySelector(".btca-baza-dialog-input");
      var id = state.bazaUserFileId;
      if (!id && input) {
        var validation = validateBazaIdentifierInput(input.value);
        if (!validation.ok) {
          state.bazaIdentifierError = validation.error;
          renderBazaIdentifierDialog();
          return;
        }
        id = validation.value;
      }
      var nextMode = state.bazaIdentifierMode;
      state.bazaIdentifierMode = null;
      state.bazaIdentifierError = "";
      renderBazaIdentifierDialog();
      if (nextMode === "export") openBazaExportConfirm(id);
      else if (nextMode === "screenshot") runBazaScreenshot(id);
    };
  }

  function closeBazaExportConfirm() {
    state.bazaExportConfirmStep = null;
    state.bazaExportUserId = "";
    renderBazaExportConfirmDialog();
  }

  function openBazaExportConfirm(userId) {
    state.bazaExportUserId = String(userId || "").trim();
    state.bazaExportConfirmStep = 1;
    var DLG = window.BTCA_BAZA_DIALOGS;
    if (DLG && typeof DLG.ensureDialogIconsReady === "function") {
      DLG.ensureDialogIconsReady().finally(function () {
        if (state.bazaExportConfirmStep) renderBazaExportConfirmDialog();
      });
      return;
    }
    renderBazaExportConfirmDialog();
  }

  function bazaExportFilterLabels() {
    var baza = state.ui.baza || {};
    var exerciseRaw = String(baza.exercise || "all").trim() || "all";
    var taskRaw = String(baza.task || "all").trim() || "all";
    var exerciseLabel =
      exerciseRaw === "all" || exerciseRaw === "__foreign_data__"
        ? "Все"
        : bazaExerciseFaceLabel(exerciseRaw, "own", false, buildBazaExercisePickerOptions()) ||
          labelForExerciseValue(exerciseRaw) ||
          exerciseRaw;
    var taskLabel = taskRaw === "all" ? "Все" : taskRaw;
    return {
      periodFrom: baza.periodFrom,
      periodTo: baza.periodTo,
      exercise: exerciseRaw,
      task: taskRaw,
      exerciseLabel: exerciseLabel,
      taskLabel: taskLabel,
    };
  }

  function renderBazaExportConfirmDialog() {
    var DLG = window.BTCA_BAZA_DIALOGS;
    var layer = state.root && state.root.querySelector("[data-btca-level3-baza-id-layer]");
    if (!layer || !DLG) return;
    if (state.bazaIdentifierMode) return;
    if (!state.bazaExportConfirmStep) {
      if (!state.bazaIdentifierMode) {
        layer.setAttribute("hidden", "hidden");
        layer.innerHTML = "";
      }
      return;
    }
    var step = Number(state.bazaExportConfirmStep) === 2 ? 2 : 1;
    layer.removeAttribute("hidden");
    if (step === 1) {
      layer.innerHTML = DLG.buildLayerWithPanel(
        'data-btca-baza-export-close',
        DLG.buildExportChoicePanel({
          bodyText: DLG.TEXT_EXPORT_CHOICE,
          closeAttr: 'data-btca-baza-export-close',
          choice1Attr: 'data-btca-baza-export-choice="limit"',
          choice2Attr: 'data-btca-baza-export-choice="all"',
        })
      );
    } else {
      var labels = bazaExportFilterLabels();
      layer.innerHTML = DLG.buildLayerWithPanel(
        'data-btca-baza-export-close',
        DLG.buildPanel({
          bodyText: DLG.buildExportFilterConfirmMessage(labels),
          preBody: true,
          confirmIcon: "gal",
          canConfirm: true,
          closeAttr: 'data-btca-baza-export-close',
          confirmAttr: 'data-btca-baza-export-filter-confirm',
        })
      );
    }
    layer.onclick = function (event) {
      if (event.target.closest("[data-btca-baza-export-close]")) {
        closeBazaExportConfirm();
        return;
      }
      var choiceBtn = event.target.closest("[data-btca-baza-export-choice]");
      if (choiceBtn) {
        var choice = choiceBtn.getAttribute("data-btca-baza-export-choice");
        var exportId = state.bazaExportUserId;
        if (choice === "all") {
          closeBazaExportConfirm();
          runBazaExport(exportId, "all");
          return;
        }
        state.bazaExportConfirmStep = 2;
        renderBazaExportConfirmDialog();
        return;
      }
      if (event.target.closest("[data-btca-baza-export-filter-confirm]")) {
        var filterId = state.bazaExportUserId;
        closeBazaExportConfirm();
        runBazaExport(filterId, "limit");
      }
    };
  }

  function runBazaExport(userId, scope) {
    var SAVE = window.BTCA_BAZA_SCREENSHOT;
    var exportScope = String(scope || "all").trim().toLowerCase() === "limit" ? "limit" : "all";
    if (!SAVE || typeof SAVE.saveBazaFileBlob !== "function") {
      showBazaErrorToast(window.BTCA_BAZA_DIALOGS && window.BTCA_BAZA_DIALOGS.TOAST_MSG_EXPORT_ERROR);
      return;
    }
    var filters = exportScope === "limit" ? bazaExportFilterLabels() : null;
    DB.exportBazaBackup(userId, exportScope, filters).then(function (result) {
      if (!result.ok) {
        showBazaErrorToast(window.BTCA_BAZA_DIALOGS && window.BTCA_BAZA_DIALOGS.TOAST_MSG_EXPORT_ERROR);
        return Promise.reject(new Error("export_failed"));
      }
      if (userId && !state.bazaUserFileId) {
        return DB.saveUserFileIdentifier(userId).then(function () {
          state.bazaUserFileId = userId;
          return result;
        });
      }
      return result;
    }).then(function (result) {
      if (!result || !result.ok || !result.blob) return Promise.reject(new Error("export_failed"));
      var fileName = result.fileName || "backup.sqlite";
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      return SAVE.saveBazaFileBlob(fileName, result.blob, "application/vnd.sqlite3");
    }).then(function () {
      showBazaSuccessToast();
    }).catch(function (err) {
      if (err && String(err.message || err) === "cancelled") return;
      if (err && String(err.message || err) === "export_failed") return;
      showBazaErrorToast(window.BTCA_BAZA_DIALOGS && window.BTCA_BAZA_DIALOGS.TOAST_MSG_EXPORT_ERROR);
    });
  }

  function applyBazaFiltersAfterDbLoad(mode) {
    var today = DB.formatYmd(new Date());
    var rangePromise = mode === "foreign" ? DB.foreignDbDateRange() : DB.ownDbDateRange();
    return rangePromise.then(function (range) {
      var from = (range && range.from && String(range.from).trim()) || today;
      var to = (range && range.to && String(range.to).trim()) || today;
      if (mode === "foreign") {
        applyUiPatch({
          baza: {
            dataSource: "foreign",
            exercise: "__foreign_data__",
            task: "all",
            periodFrom: from,
            periodTo: to,
            showAll: false,
          },
        });
        return;
      }
      applyUiPatch({
        baza: {
          dataSource: "own",
          exercise: "all",
          task: "all",
          periodFrom: from,
          periodTo: to,
          showAll: false,
        },
      });
    });
  }

  function runBazaImportPick() {
    var DLG = window.BTCA_BAZA_DIALOGS;
    var SQLITE = window.BTCA_BAZA_SQLITE;
    var input = document.createElement("input");
    input.type = "file";
    // iOS не знает UTType для .sqlite: при accept с этим расширением все файлы в «Файлах» серые.
    // Фильтр только на десктопе; на iPad/iPhone проверяем имя и содержимое после выбора.
    if (!isAppleTouchDevice()) {
      input.accept = ".sqlite,application/vnd.sqlite3,application/x-sqlite3,application/octet-stream";
    }
    input.style.display = "none";
    document.body.appendChild(input);
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      document.body.removeChild(input);
      if (!file) return;
      var name = String(file.name || "");
      if (!/\.sqlite$/i.test(name)) {
        showBazaErrorToast(DLG && DLG.TOAST_MSG_IMPORT_ERROR);
        return;
      }
      if (SQLITE && typeof SQLITE.validateL2BackupFileName === "function") {
        var nameCheck = SQLITE.validateL2BackupFileName(name);
        if (!nameCheck.ok) {
          showBazaErrorToast(
            nameCheck.error === "wrong_version"
              ? DLG && DLG.TOAST_MSG_IMPORT_WRONG_VERSION
              : DLG && DLG.TOAST_MSG_IMPORT_ERROR
          );
          return;
        }
      }
      var readerBin = new FileReader();
      readerBin.onload = function () {
        DB.importBazaBackupSqlite(readerBin.result, file.name).then(function (res) {
          if (!res.ok) {
            showBazaErrorToast(
              res.error === "wrong_version"
                ? DLG && DLG.TOAST_MSG_IMPORT_WRONG_VERSION
                : DLG && DLG.TOAST_MSG_IMPORT_ERROR
            );
            return;
          }
          state.bazaMenuOpen = false;
          renderBazaMenuLayer();
          return applyBazaFiltersAfterDbLoad("foreign").then(function () {
            return refreshBazaContext().then(function () {
              renderActiveTab();
              renderTitleBar();
              showBazaSuccessToast();
            });
          });
        }).catch(function () {
          showBazaErrorToast(DLG && DLG.TOAST_MSG_IMPORT_ERROR);
        });
      };
      readerBin.onerror = function () {
        showBazaErrorToast(DLG && DLG.TOAST_MSG_IMPORT_ERROR);
      };
      readerBin.readAsArrayBuffer(file);
    });
    input.click();
  }

  function runBazaOverwritePick(knownOwnId) {
    var DLG = window.BTCA_BAZA_DIALOGS;
    var SQLITE = window.BTCA_BAZA_SQLITE;
    var input = document.createElement("input");
    input.type = "file";
    if (!isAppleTouchDevice()) {
      input.accept = ".sqlite,application/vnd.sqlite3,application/x-sqlite3,application/octet-stream";
    }
    input.style.display = "none";
    document.body.appendChild(input);
    input.addEventListener("change", function () {
      var file = input.files && input.files[0];
      document.body.removeChild(input);
      if (!file) return;
      var name = String(file.name || "");
      if (!/\.sqlite$/i.test(name)) {
        showBazaErrorToast(DLG && DLG.TOAST_MSG_IMPORT_ERROR);
        return;
      }
      if (SQLITE && typeof SQLITE.validateL2BackupFileName === "function") {
        var nameCheck = SQLITE.validateL2BackupFileName(name);
        if (!nameCheck.ok) {
          showBazaErrorToast(
            nameCheck.error === "wrong_version"
              ? DLG && DLG.TOAST_MSG_IMPORT_WRONG_VERSION
              : DLG && DLG.TOAST_MSG_IMPORT_ERROR
          );
          return;
        }
      }
      var readerBin = new FileReader();
      readerBin.onload = function () {
        DB.overwriteOwnBazaBackupSqlite(readerBin.result, file.name, knownOwnId).then(function (res) {
          if (!res.ok) {
            if (res.error === "not_own_backup") {
              showBazaErrorToast("Файл не является вашей резервной копией");
              return;
            }
            showBazaErrorToast(
              res.error === "wrong_version"
                ? DLG && DLG.TOAST_MSG_IMPORT_WRONG_VERSION
                : DLG && DLG.TOAST_MSG_IMPORT_ERROR
            );
            return;
          }
          state.bazaMenuOpen = false;
          closeBazaSubmenus();
          renderBazaMenuLayer();
          return applyBazaFiltersAfterDbLoad("own").then(function () {
            return refreshBazaContext().then(function () {
              renderActiveTab();
              renderTitleBar();
              showBazaSuccessToast();
            });
          });
        }).catch(function () {
          showBazaErrorToast(DLG && DLG.TOAST_MSG_IMPORT_ERROR);
        });
      };
      readerBin.onerror = function () {
        showBazaErrorToast(DLG && DLG.TOAST_MSG_IMPORT_ERROR);
      };
      readerBin.readAsArrayBuffer(file);
    });
    input.click();
  }

  function runBazaScreenshot(userId) {
    var SHOT = window.BTCA_BAZA_SCREENSHOT;
    var tab = state.root && state.root.querySelector(".btca-l1-baza");
    if (!SHOT || !tab) {
      showBazaErrorToast(window.BTCA_BAZA_DIALOGS && window.BTCA_BAZA_DIALOGS.TOAST_MSG_SCREENSHOT_ERROR);
      return;
    }
    var saveId = function () {
      if (userId && !state.bazaUserFileId) {
        return DB.saveUserFileIdentifier(userId).then(function () {
          state.bazaUserFileId = userId;
        });
      }
      return Promise.resolve();
    };
    saveId().then(function () {
      return SHOT.captureBazaScreenshotPng(tab);
    }).then(function (pngBlob) {
      var baza = state.ui.baza;
      var id = userId || state.bazaUserFileId || "user";
      var queryEx = baza.exercise;
      var fileName = SHOT.buildBazaScreenshotFileName(
        id,
        queryEx,
        baza.periodFrom,
        baza.periodTo,
        2
      );
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      return SHOT.saveBazaScreenshotBlob(fileName, pngBlob);
    }).then(function () {
      showBazaSuccessToast();
    }).catch(function (err) {
      if (err && String(err.message || err) === "cancelled") return;
      showBazaErrorToast(window.BTCA_BAZA_DIALOGS && window.BTCA_BAZA_DIALOGS.TOAST_MSG_SCREENSHOT_ERROR);
    });
  }

  function openBazaDeleteConfirm(target) {
    state.bazaDeleteConfirm = target;
    var DLG = window.BTCA_BAZA_DIALOGS;
    if (DLG && typeof DLG.ensureDialogIconsReady === "function") {
      DLG.ensureDialogIconsReady().finally(function () {
        if (state.bazaDeleteConfirm) renderBazaDeleteConfirm();
      });
      return;
    }
    renderBazaDeleteConfirm();
  }

  function renderBazaDeleteConfirm() {
    var DLG = window.BTCA_BAZA_DIALOGS;
    var layer = state.root && state.root.querySelector("[data-btca-level3-baza-delete-layer]");
    if (!layer || !DLG) return;
    if (!state.bazaDeleteConfirm) {
      layer.setAttribute("hidden", "hidden");
      layer.innerHTML = "";
      return;
    }
    var own = state.bazaDeleteConfirm === "own";
    var baza = state.ui.baza;
    layer.removeAttribute("hidden");
    layer.innerHTML = DLG.buildLayerWithPanel(
      'data-btca-baza-del-close',
      DLG.buildPanel({
        bodyText: own
          ? DLG.buildBazaDeleteConfirmMessage({
            trainingLevel: 2,
            target: "own",
            periodFrom: baza.periodFrom,
            periodTo: baza.periodTo,
            exercise: baza.exercise,
            exerciseLabel: bazaExerciseFaceLabel(
              baza.exercise,
              baza.dataSource,
              false,
              buildBazaExercisePickerOptions()
            ),
            task: baza.task,
          })
          : DLG.DELETE_FOREIGN_MSG,
        confirmIcon: "del",
        canConfirm: true,
        closeAttr: 'data-btca-baza-del-close',
        confirmAttr: 'data-btca-baza-del-confirm',
      })
    );
    layer.onclick = function (event) {
      if (event.target.closest("[data-btca-baza-del-close]")) {
        state.bazaDeleteConfirm = null;
        renderBazaDeleteConfirm();
        return;
      }
      if (!event.target.closest("[data-btca-baza-del-confirm]")) return;
      var target = state.bazaDeleteConfirm;
      state.bazaDeleteConfirm = null;
      renderBazaDeleteConfirm();
      runBazaDelete(target);
    };
  }

  function runBazaDelete(target) {
    var baza = state.ui.baza;
    var promise = target === "foreign"
      ? DB.clearForeignDatabase().then(function () { return DB.clearImportFileIdentifier(); })
      : DB.bazaDeleteCurrentByFilters({
        from: baza.periodFrom,
        to: baza.periodTo,
        exercise: baza.exercise,
        task: baza.task,
      });
    promise.then(function () {
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      if (target === "foreign" && baza.dataSource === "foreign") {
        state.ui.baza.dataSource = "own";
        state.ui.baza.exercise = "all";
        applyUiPatch({ baza: { dataSource: "own", exercise: "all", task: "all" } });
      }
      return refreshBazaContext();
    }).then(function () {
      renderActiveTab();
      renderTitleBar();
      showBazaSuccessToast();
    }).catch(function () {
      /* как на Android: при сбое удаления тост не показываем */
    });
  }

  function handleBazaMenuAction(action) {
    var caps = bazaMenuCapabilities();
    if (action === "export" && caps.canExport) {
      closeBazaSubmenus();
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      openBazaIdentifierDialog("export");
      return;
    }
    if (action === "importView" && caps.canImportView) {
      closeBazaSubmenus();
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      openBazaIdentifierDialog("import");
      return;
    }
    if (action === "importOverwrite" && caps.canImportOverwrite) {
      closeBazaSubmenus();
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      openBazaIdentifierDialog("overwrite");
      return;
    }
    if (action === "screenshot" && caps.canScreenshot) {
      closeBazaSubmenus();
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      openBazaIdentifierDialog("screenshot");
      return;
    }
    if (action === "showAll" && caps.canShowAll) {
      closeBazaSubmenus();
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      applyBazaShowAll();
      return;
    }
    if (action === "deleteOwn" && caps.canDeleteOwn) {
      closeBazaDeleteSubmenu();
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      openBazaDeleteConfirm("own");
      return;
    }
    if (action === "deleteForeign" && caps.canDeleteForeign) {
      closeBazaDeleteSubmenu();
      state.bazaMenuOpen = false;
      renderBazaMenuLayer();
      openBazaDeleteConfirm("foreign");
    }
  }

  function clearBazaShowAll() {
    if (!state.ui.baza.showAll) return;
    state.ui.baza.showAll = false;
    applyUiPatch({ baza: { showAll: false } });
  }

  function applyBazaShowAll() {
    return DB.combinedDbDateRange().then(function (range) {
      var today = DB.formatYmd(new Date());
      var from = range && range.from ? range.from : today;
      var to = range && range.to ? range.to : today;
      state.ui.baza.showAll = true;
      state.ui.baza.periodFrom = from;
      state.ui.baza.periodTo = to;
      state.ui.baza.dataSource = "own";
      state.ui.baza.exercise = "all";
      state.ui.baza.task = "all";
      applyUiPatch({
        baza: {
          showAll: true,
          periodFrom: from,
          periodTo: to,
          dataSource: "own",
          exercise: "all",
          task: "all",
        },
      });
      return refreshBazaContext().then(function () {
        renderActiveTab();
        renderTitleBar();
        openBazaTable();
      });
    });
  }

  function onPickBazaExercise(item) {
    if (!item || item.groupHeader || item.disabled || item.disabledHeader) return;
    clearBazaShowAll();
    if (BAZA && (item.value === BAZA.BAZA_GROUP_OWN || item.value === BAZA.BAZA_GROUP_FOREIGN)) return;
    if (item.value === "all") {
      state.ui.baza.dataSource = "own";
      state.ui.baza.exercise = "all";
      state.ui.baza.task = "all";
      applyUiPatch({ baza: { dataSource: "own", exercise: "all", task: "all" } });
      return refreshBazaContext().then(function () {
        renderActiveTab();
        renderTitleBar();
      });
    }
    if (item.value === "__foreign_data__") {
      state.ui.baza.dataSource = "foreign";
      state.ui.baza.exercise = "__foreign_data__";
      state.ui.baza.task = "all";
      applyUiPatch({ baza: { dataSource: "foreign", exercise: "__foreign_data__", task: "all" } });
      return refreshBazaContext().then(function () {
        renderActiveTab();
        renderTitleBar();
      });
    }
    var nextSource = item.source || (state.bazaForeignKeys.indexOf(item.value) >= 0 ? "foreign" : "own");
    state.ui.baza.dataSource = nextSource;
    state.ui.baza.exercise = item.value;
    state.ui.baza.task = "all";
    // Как клик по картинке на «Упражнение» при «Все»: зафиксировать фильтр без «Выбрать».
    var navSec = sectionKeyForExerciseValue(item.value);
    state.ui.nav.sectionKey = navSec;
    state.ui.nav.exerciseFilterKey = item.value;
    applyUiPatch({
      baza: { dataSource: nextSource, exercise: item.value, task: "all" },
      nav: { sectionKey: navSec, exerciseFilterKey: item.value },
    });
    return refreshBazaRowsWithReconcile().then(function () {
      renderActiveTab();
      renderTitleBar();
    });
  }

  function renderBazaTab(content) {
    var baza = state.ui.baza;
    var periodDisabled = bazaFiltersDisabled();
    var exerciseDisabled = periodDisabled || (state.bazaNoExercisesInPeriod && !baza.showAll);
    var taskFilterEmpty = exerciseDisabled;
    var fromLabel = periodDisabled ? "---" : (formatIsoDateAsDdMmYyyy(baza.periodFrom) || "—");
    var toLabel = periodDisabled ? "---" : (formatIsoDateAsDdMmYyyy(baza.periodTo) || "—");
    var exerciseLabel = bazaExerciseFaceLabel(baza.exercise, baza.dataSource, exerciseDisabled, buildBazaExercisePickerOptions());
    var taskLabel = taskFilterEmpty || baza.exercise === "all" || baza.exercise === "__foreign_data__" ? (taskFilterEmpty ? "---" : "Все") : (baza.task === "all" ? "Все" : baza.task);
    var taskDisabled = taskFilterEmpty || baza.exercise === "all" || baza.exercise === "__foreign_data__";
    var chartMeta = getBazaChartMeta(baza, exerciseDisabled);
    var DIAG = window.BTCA_BAZA_DIAGRAM;
    var diagramPanel = chartMeta.showChart
      ? (DIAG ? DIAG.renderBazaDiagramPanelHtml(true) : "")
      : "";

    content.innerHTML =
      '<div class="btca-l1-tab btca-l1-baza">' +
      '<div class="btca-l1-sticky-head btca-l1-baza-head">' +
      '<div class="btca-l1-baza-filter-row">' +
      '<span class="btca-l1-field-label btca-l1-field-label--center">Период</span>' +
      '<div class="btca-l1-period-faces">' +
      periodDateFaceHtml(fromLabel, "data-btca-baza-from", periodDisabled) +
      periodDateFaceHtml(toLabel, "data-btca-baza-to", periodDisabled) +
      "</div></div>" +
      '<div class="btca-l1-baza-filter-row">' +
      '<div class="btca-l1-baza-labels-row">' +
      '<span class="btca-l1-field-label btca-l1-field-label--center">Упражнение</span>' +
      '<span class="btca-l1-field-label btca-l1-field-label--center btca-l1-task-label-col">Задача</span>' +
      "</div>" +
      '<div class="btca-l1-baza-fields-row">' +
      '<div class="btca-l1-exercise-col">' +
      filterFaceHtml(exerciseLabel, { wide: true, disabled: exerciseDisabled, dataAttr: "data-btca-baza-exercise" }) +
      "</div>" +
      '<div class="btca-l1-trailing-slot btca-l1-task-field-col">' +
      filterFaceHtml(taskLabel, { wide: true, disabled: taskDisabled, dataAttr: "data-btca-baza-task" }) +
      "</div></div></div>" +
      '<div class="btca-l1-baza-chart-header">' +
      '<span class="btca-l1-baza-chart-title">' + escapeHtml(chartMeta.text) + "</span>" +
      '<div class="btca-l1-trailing-slot btca-l1-chart-arrow-slot">' +
      greenArrowHtml({
        disabled: chartMeta.arrowDisabled,
        dataAttr: 'data-btca-baza-table aria-label="Таблица"',
      }) +
      "</div></div></div>" +
      '<div class="btca-l1-tab-body btca-l1-baza-body">' +
      (chartMeta.showChart ? diagramPanel : "") +
      "</div></div>";

    if (!periodDisabled) {
      content.querySelector("[data-btca-baza-from]").addEventListener("click", function () {
        openDateInput(baza.periodFrom, function (iso) {
          clearBazaShowAll();
          state.ui.baza.periodFrom = iso;
          applyUiPatch({ baza: { periodFrom: iso } });
          refreshBazaContext().then(function () { renderBazaTab(content); renderTitleBar(); });
        }, "Период с");
      });
      content.querySelector("[data-btca-baza-to]").addEventListener("click", function () {
        openDateInput(baza.periodTo, function (iso) {
          clearBazaShowAll();
          state.ui.baza.periodTo = iso;
          applyUiPatch({ baza: { periodTo: iso } });
          refreshBazaContext().then(function () { renderBazaTab(content); renderTitleBar(); });
        }, "Период по");
      });
    }
    if (!exerciseDisabled) {
      content.querySelector("[data-btca-baza-exercise]").addEventListener("click", function (event) {
        var anchorEl = event.currentTarget;
        var anchorLayout =
          anchorEl && anchorEl.getBoundingClientRect ? computeAnchoredPickerLayout(anchorEl) : null;
        refreshBazaContext().then(function () {
          var exerciseOptions = buildBazaExercisePickerOptions();
          var pickerValue = bazaExercisePickerValue(state.ui.baza.exercise, state.ui.baza.dataSource);
          openPicker("Упражнение", exerciseOptions, pickerValue, function (value, source) {
            var item = exerciseOptions.filter(function (o) {
              return o.value === value && (o.source || "own") === (source || state.ui.baza.dataSource);
            })[0];
            onPickBazaExercise(item || { value: value, source: source || state.ui.baza.dataSource });
          }, null, {
            currentSource: state.ui.baza.dataSource,
            anchorLayout: anchorLayout,
            showAllMode: state.ui.baza.showAll,
          });
        });
      });
    }
    var taskBtn = content.querySelector("[data-btca-baza-task]");
    if (taskBtn && !taskDisabled) {
      taskBtn.addEventListener("click", function (event) {
        var anchorEl = event.currentTarget;
        refreshBazaRows().then(function () {
        var options = [{ value: "all", label: "Все" }].concat(
          state.bazaRuleTasks.map(function (t) { return { value: String(t), label: String(t) }; })
        );
          openPicker("Задача", options, state.ui.baza.task, function (value) {
          state.ui.baza.task = value;
          applyUiPatch({ baza: { task: value } });
          refreshBazaRowsWithReconcile().then(function () { renderBazaTab(content); });
          }, anchorEl);
        });
      });
    }
    var tableBtn = content.querySelector("[data-btca-baza-table]");
    if (tableBtn && !chartMeta.arrowDisabled) tableBtn.addEventListener("click", function () { openBazaTable(); });
    if (chartMeta.showChart) mountBazaDiagramInTab(content);
  }

  function openBazaTable() {
    var baza = state.ui.baza;
    var fullDb = Boolean(baza.showAll);
    var title = buildBazaTableTitle(baza, fullDb);
    setBazaTableLandscape(true);
    var overlay = document.createElement("div");
    overlay.className = "btca-l1-overlay btca-l1-overlay--baza-table";
    overlay.innerHTML =
      '<header class="btca-l1-overlay__header btca-l1-overlay__header--baza-table">' +
      '<button type="button" class="btca-back-button" data-btca-overlay-close aria-label="Назад">←</button>' +
      "<strong>" + escapeHtml(title) + "</strong></header>" +
      '<div class="btca-l1-baza-table-wrap">' +
      bazaTableColumnsHeadHtml() +
      '<div class="btca-l1-baza-table-scroll"><div class="btca-l1-baza-table-body"></div></div></div>';
    state.root.appendChild(overlay);
    var bodyEl = overlay.querySelector(".btca-l1-baza-table-body");
    function closeTable() {
      if (overlay.querySelector("[data-btca-baza-note-layer]")) {
        closeBazaNoteViewer(overlay);
        return;
      }
      setBazaTableLandscape(false);
      overlay.remove();
    }
    overlay.querySelector("[data-btca-overlay-close]").addEventListener("click", closeTable);
    bindBackGestures(overlay, closeTable);
    overlay.addEventListener("click", function (event) {
      var clip = event.target.closest("[data-btca-baza-note]");
      if (clip && overlay.contains(clip)) {
        event.preventDefault();
        event.stopPropagation();
        openBazaNoteViewer(overlay, clip.getAttribute("data-btca-baza-note") || "");
        return;
      }
      if (event.target.closest("[data-btca-baza-note-close]")) {
        closeBazaNoteViewer(overlay);
      }
    });
    loadBazaTableDisplayItems(baza, fullDb).then(function (items) {
      if (!bodyEl || !overlay.isConnected) return;
      bodyEl.innerHTML = items.length ? renderBazaTableItemsHtml(items) : "";
    });
  }

  function closeBazaNoteViewer(overlay) {
    var layer = overlay && overlay.querySelector("[data-btca-baza-note-layer]");
    if (layer) layer.remove();
  }

  function openBazaNoteViewer(overlay, text) {
    if (!overlay) return;
    closeBazaNoteViewer(overlay);
    var layer = document.createElement("div");
    layer.className = "btca-l1-baza-note-layer";
    layer.setAttribute("data-btca-baza-note-layer", "");
    layer.innerHTML =
      '<button type="button" class="btca-l1-baza-note-backdrop" data-btca-baza-note-close aria-label="Закрыть"></button>' +
      '<div class="btca-l1-baza-note-dialog" role="dialog" aria-label="Примечание">' +
      '<div class="btca-l1-baza-note-dialog__text">' + escapeHtml(text) + "</div></div>";
    overlay.appendChild(layer);
  }

  /**
   * Активное упражнение: gal.png + «Активно» (как Android/Win); иначе 🎯 «Выбрать».
   * Без :disabled — Safari/Chromium мутят <img> внутри disabled-кнопки.
   */
  function setNavPickButtonConsumed(btn, consumed) {
    if (!btn) return;
    btn.classList.toggle("btca-l1-pick--consumed", consumed);
    btn.disabled = false;
    btn.setAttribute("aria-disabled", consumed ? "true" : "false");
    btn.tabIndex = consumed ? -1 : 0;
    var icon = btn.querySelector(".btca-l1-pick__icon");
    var text = btn.querySelector(".btca-l1-pick__text");
    if (!icon || !text) {
      btn.textContent = "";
      icon = document.createElement("span");
      icon.className = "btca-l1-pick__icon";
      icon.setAttribute("aria-hidden", "true");
      text = document.createElement("span");
      text.className = "btca-l1-pick__text";
      btn.appendChild(icon);
      btn.appendChild(text);
    }
    if (consumed) {
      icon.innerHTML =
        '<img class="btca-l1-pick__gal" src="' +
        escapeHtml(brandingUrl(BRANDING_GAL)) +
        '" alt="" draggable="false" decoding="async">';
      text.textContent = "Активно";
    } else {
      icon.textContent = "🎯";
      text.textContent = "Выбрать";
    }
  }

  function syncNavPickButtons(content) {
    content.querySelectorAll("[data-btca-nav-pick]").forEach(function (btn) {
      var value = btn.getAttribute("data-btca-nav-pick");
      setNavPickButtonConsumed(btn, state.ui.exerciseValue === value);
    });
  }

  function isNavCardVisibleL2(item, sectionKey, filterKey) {
    if (filterKey !== NAV_FILTER_ALL) return item.value === filterKey;
    if (sectionKey !== NAV_SECTION_FILTER_ALL) return item.section === sectionKey;
    return true;
  }

  function buildNavCardHtmlL2(item) {
    var img = exerciseImageUrl(item.value);
    return '<article class="btca-l1-nav-card" data-btca-nav-card data-btca-nav-card-value="' + escapeHtml(item.value) +
      '" data-btca-nav-section="' + escapeHtml(item.section || "") + '">' +
      '<div class="btca-l1-nav-card-inner">' +
      '<div class="btca-l1-nav-card-top">' +
      '<button type="button" class="btca-l1-pick" data-btca-nav-pick="' + escapeHtml(item.value) + '">' +
      '<span class="btca-l1-pick__icon" aria-hidden="true">🎯</span><span class="btca-l1-pick__text">Выбрать</span></button>' +
      "</div>" +
      (img
        ? '<div class="btca-l1-nav-card-frame" data-btca-nav-card-frame data-btca-nav-card-value="' + escapeHtml(item.value) + '">' +
        '<img src="' + escapeHtml(img) + '" alt="' + escapeHtml(item.label) + '" loading="lazy" draggable="false"></div>'
        : '<div class="btca-l1-nav-card-frame"><div class="btca-l1-card-placeholder">' + escapeHtml(item.label) + "</div></div>") +
      "</div></article>";
  }

  function ensureNavTabDelegatesL2(content) {
    if (content.getAttribute("data-btca-nav-delegated") === "1") return;
    content.setAttribute("data-btca-nav-delegated", "1");
    content.addEventListener("click", function (event) {
      var pick = event.target.closest("[data-btca-nav-pick]");
      if (pick && pick.getAttribute("aria-disabled") !== "true" && !pick.classList.contains("btca-l1-pick--consumed")) {
        var pickValue = pick.getAttribute("data-btca-nav-pick");
        setNavPickButtonConsumed(pick, true);
        if (state.pickTimer) window.clearTimeout(state.pickTimer);
        state.pickTimer = window.setTimeout(function () {
          var sec = sectionKeyForExerciseValue(pickValue);
          state.ui.exerciseValue = pickValue;
          state.ui.nav.sectionKey = sec;
          state.ui.nav.exerciseFilterKey = pickValue;
          state.ui.tab = "forma";
          applyUiPatch({ exerciseValue: pickValue, nav: { sectionKey: sec, exerciseFilterKey: pickValue }, tab: "forma" });
          renderActiveTab();
          renderTitleBar();
        }, PICK_DELAY_MS);
        return;
      }
      var frame = event.target.closest(".btca-l1-nav-card-frame--hot");
      if (!frame) return;
      if (state.ui.nav.exerciseFilterKey !== NAV_FILTER_ALL) return;
      applyNavExerciseFilterChange(content, frame.getAttribute("data-btca-nav-card-value"), {
        sectionKey: state.ui.nav.sectionKey,
        filterKey: state.ui.nav.exerciseFilterKey,
      });
    });
  }

  function syncNavCardsVisibilityL2(content, sectionKey, filterKey) {
    content.querySelectorAll("[data-btca-nav-card]").forEach(function (card) {
      var value = card.getAttribute("data-btca-nav-card-value");
      var item = state.data.exercises.filter(function (it) { return it.value === value; })[0];
      if (!item) {
        card.hidden = true;
        card.classList.add("btca-l1-nav-card--hidden");
        return;
      }
      var visible = isNavCardVisibleL2(item, sectionKey, filterKey);
      card.hidden = !visible;
      card.classList.toggle("btca-l1-nav-card--hidden", !visible);
    });
  }

  function syncNavCardInteractionL2(content, filterIsAll) {
    content.querySelectorAll("[data-btca-nav-card-frame][data-btca-nav-card-value]").forEach(function (frame) {
      var card = frame.closest("[data-btca-nav-card]");
      if (!card || card.hidden) {
        frame.classList.remove("btca-l1-nav-card-frame--hot", "btca-l1-nav-card-frame--swipe");
        frame.removeAttribute("data-btca-nav-swipe-bound");
        return;
      }
      frame.classList.toggle("btca-l1-nav-card-frame--hot", filterIsAll);
      frame.classList.toggle("btca-l1-nav-card-frame--swipe", !filterIsAll);
      frame.removeAttribute("data-btca-nav-swipe-bound");
    });
    if (!filterIsAll) {
      content.querySelectorAll(".btca-l1-nav-card-frame--swipe").forEach(function (frame) {
        if (frame.getAttribute("data-btca-nav-swipe-bound") === "1") return;
        var value = frame.getAttribute("data-btca-nav-card-value");
        frame.setAttribute("data-btca-nav-swipe-bound", "1");
        bindHorizontalSwipe(frame, {
          onSwipeRight: function () {
            openNavExerciseImage({ exerciseValue: value, title: labelForExerciseValue(value) });
          },
        });
      });
    }
  }

  function renderNavTab(content) {
    var sectionKey = state.ui.nav.sectionKey || NAV_SECTION_FILTER_ALL;
    var filterKey = state.ui.nav.exerciseFilterKey || NAV_FILTER_ALL;
    var sectionOptions = buildNavSectionOptions();
    var sectionLabel = labelForNavSection(sectionKey, sectionOptions);
    var filterIsAll = filterKey === NAV_FILTER_ALL;
    var displayExercise = filterIsAll ? "Все" : labelForExerciseValue(filterKey);
    var exerciseOptions = buildNavExercisePickerOptions(sectionKey);

    var navRoot = content.querySelector("[data-btca-nav-root]");
    if (!navRoot) {
      content.innerHTML =
        '<div class="btca-l1-tab btca-l1-nav" data-btca-nav-root>' +
        '<div data-btca-nav-head></div>' +
        '<div class="btca-l1-tab-body btca-l1-nav-cards" data-btca-nav-cards></div></div>';
      navRoot = content.querySelector("[data-btca-nav-root]");
      ensureNavTabDelegatesL2(content);
    }

    var head = navRoot.querySelector("[data-btca-nav-head]");
    head.innerHTML =
      '<div class="btca-l1-sticky-head">' +
      '<div class="btca-l1-toolbar btca-l1-toolbar-second">' +
      '<div class="btca-l1-nav-section">' +
      '<span class="btca-l1-field-label">Раздел</span>' +
      filterFaceHtml(sectionLabel, { wide: true, extraClass: "btca-l1-face--section", dataAttr: "data-btca-nav-section" }) +
      "</div></div>" +
      '<div class="btca-l1-toolbar btca-l1-toolbar-second">' +
      '<div class="btca-l1-exercise-row">' +
      '<div class="btca-l1-exercise-col">' +
      '<span class="btca-l1-field-label">Упражнение</span>' +
      filterFaceHtml(displayExercise, { wide: true, dataAttr: "data-btca-nav-filter" }) +
      "</div>" +
      '<div class="btca-l1-trailing-slot">' +
      greenArrowHtml({ disabled: filterIsAll, dataAttr: 'data-btca-nav-desc aria-label="Описание"' }) +
      "</div></div></div></div>";

    var cardsHost = navRoot.querySelector("[data-btca-nav-cards]");
    var cardCount = String(state.data.exercises.length);
    if (cardsHost.getAttribute("data-btca-nav-card-count") !== cardCount) {
      cardsHost.innerHTML = state.data.exercises.map(buildNavCardHtmlL2).join("");
      cardsHost.setAttribute("data-btca-nav-card-count", cardCount);
    }

    syncNavCardsVisibilityL2(navRoot, sectionKey, filterKey);
    syncNavPickButtons(navRoot);
    syncNavCardInteractionL2(navRoot, filterIsAll);

    head.querySelector("[data-btca-nav-section]").addEventListener("click", function (event) {
      openPicker("Раздел", sectionOptions, sectionKey, function (value) {
        applyNavSectionChange(content, value);
      }, event.currentTarget);
    });
    head.querySelector("[data-btca-nav-filter]").addEventListener("click", function (event) {
      openPicker("Упражнение", exerciseOptions, filterKey, function (value) {
        applyNavExerciseFilterChange(content, value, { sectionKey: sectionKey, filterKey: filterKey });
      }, event.currentTarget);
    });
    var descBtn = head.querySelector("[data-btca-nav-desc]");
    if (descBtn) descBtn.addEventListener("click", function () {
      openNavExerciseImage({ exerciseValue: filterKey, title: labelForExerciseValue(filterKey) });
    });

    scheduleNavCardsScroll(content);
  }

  function polezSourceEntry(hotKey) {
    return state.data.polezSourceIndex[String(hotKey || "")] || null;
  }

  /** Подпись: «Наименование Рис.N…» — имя отдельно от номера, если оба есть. */
  function polezFigCaptionHtml(caption) {
    var raw = String(caption || "").trim();
    if (!raw) return "";
    var m = /^(.*?)\s*((?:Рис|Видео)\.?\s*[\d.]+)\s*$/iu.exec(raw);
    if (m && m[1] && m[1].trim()) {
      return (
        '<figcaption class="btca-l1-polez-inline-fig__cap">' +
        '<span class="btca-l1-polez-inline-fig__name">' + escapeHtml(m[1].trim()) + "</span>" +
        '<span class="btca-l1-polez-inline-fig__num">' + escapeHtml(m[2].trim()) + "</span>" +
        "</figcaption>"
      );
    }
    return '<figcaption class="btca-l1-polez-inline-fig__cap">' + escapeHtml(raw) + "</figcaption>";
  }

  function polezInlineFiguresHtml(figures) {
    if (!figures || !figures.length) return "";
    return figures.map(function (fig) {
      var file = String(fig && fig.file || "");
      var url = polezImageUrl(file);
      if (!url) return "";
      var cap = fig.caption || "";
      var media = polezSheetMediaHtml(url, cap, file);
      if (!media) return "";
      var canOpenViewer = file && !isPolezVideoFile(file);
      var frameClass = "btca-l1-polez-inline-fig";
      var frameAttr = "";
      if (canOpenViewer) {
        frameClass += " btca-l1-nav-card-frame--swipe";
        frameAttr =
          ' data-btca-polez-inline-image="' +
          escapeHtml(file) +
          '" data-btca-polez-inline-title="' +
          escapeHtml(cap || "Рисунок") +
          '"';
      }
      return '<figure class="' + frameClass + '"' + frameAttr + ">" +
        media +
        polezFigCaptionHtml(cap) +
        "</figure>";
    }).join("");
  }

  /** Свайп вправо / двойной тап по рисунку внутри Описания → портретный просмотр. */
  function bindPolezInlineFigureGestures(root) {
    if (!root) return;
    root.querySelectorAll("[data-btca-polez-inline-image]").forEach(function (frame) {
      if (frame.getAttribute("data-btca-inline-img-bound") === "1") return;
      frame.setAttribute("data-btca-inline-img-bound", "1");
      var file = frame.getAttribute("data-btca-polez-inline-image") || "";
      var title = frame.getAttribute("data-btca-polez-inline-title") || "Рисунок";
      if (!file) return;
      function openViewer() {
        openPolezImagePortrait({ file: file, title: title, fromDescription: true });
      }
      bindHorizontalSwipe(frame, { onSwipeRight: openViewer });
      var lastTap = 0;
      frame.addEventListener("dblclick", function (e) {
        e.preventDefault();
        e.stopPropagation();
        openViewer();
      });
      frame.addEventListener(
        "touchend",
        function (event) {
          if (!event.changedTouches || event.changedTouches.length !== 1) return;
          var t = event.target;
          if (t && t.closest && (t.closest("video") || t.closest("audio") || t.closest("button") || t.closest("a"))) {
            return;
          }
          var now = Date.now();
          if (now - lastTap < 320) {
            lastTap = 0;
            event.preventDefault();
            event.stopPropagation();
            openViewer();
            return;
          }
          lastTap = now;
        },
        { passive: false }
      );
    });
  }

  /** Медиа на листе — только 1.4 figN (видео идут в Описание). */
  function isPolezSheetFigureItem(item) {
    return !!(
      item &&
      item.docId === "1.4" &&
      item.figKey &&
      /^fig\d+$/i.test(String(item.figKey))
    );
  }

  function renderPolezDescCard(item, mediaHtml, swipeHot) {
    var frameClass = "btca-l1-polez-card-frame";
    var frameAttr = "";
    if (mediaHtml && swipeHot && !isPolezVideoFile((polezFigRow(item.figKey) || {}).file)) {
      frameClass += " btca-l1-nav-card-frame--swipe";
      frameAttr = ' data-btca-polez-image-swipe="' + escapeHtml(String(swipeHot)) + '"';
    } else if (mediaHtml && swipeHot) {
      frameAttr = ' data-btca-polez-image-swipe="' + escapeHtml(String(swipeHot)) + '"';
    }
    return '<article class="btca-l1-polez-card">' +
      '<div class="btca-l1-polez-card-inner">' +
      '<div class="btca-l1-nav-card-top">' +
      '<button type="button" class="btca-l1-pick" data-btca-polez-desc="' + escapeHtml(String(item.hot)) + '">' +
      '<span class="btca-l1-pick__icon" aria-hidden="true">📖</span>' +
      '<span class="btca-l1-pick__text">Описание</span></button></div>' +
      (mediaHtml ? '<div class="' + frameClass + '"' + frameAttr + ">" + mediaHtml + "</div>" : "") +
      "</div></article>";
  }

  function renderPolezBodyHtml(catalogKey) {
    if (catalogKey === POLEZ_ALL) {
      return (
        '<p class="btca-l1-polez-hint">Выберите пособие в Каталоге или воспользуйтесь поиском.</p>'
      );
    }
    var item = polezNavItemByHot(catalogKey);
    if (!item) return "";
    // Сразу Описание — под Каталогом пусто (в т.ч. 131/133 без рисунка на листе)
    if (polezOpensDescImmediately(item)) return "";
    if (isPolezSheetFigureItem(item)) {
      var row = polezFigRow(item.figKey);
      var label = row ? row.label : item.title;
      var mediaFile = row && row.file ? row.file : "";
      var media = mediaFile ? polezImageUrl(mediaFile) : "";
      if (!media) return renderPolezDescCard(item, "", "");
      return renderPolezDescCard(item, polezSheetMediaHtml(media, label, mediaFile), item.hot);
    }
    return renderPolezDescCard(item, "", "");
  }

  function renderPolezTab(content) {
    var catalogKey = state.ui.polez.catalogKey || POLEZ_ALL;
    if (catalogKey !== POLEZ_ALL && !polezNavItemByHot(catalogKey)) {
      catalogKey = POLEZ_ALL;
      state.ui.polez.catalogKey = POLEZ_ALL;
    }
    var catalogLabel = polezCatalogLabelForKey(catalogKey);

    var polezRoot = content.querySelector("[data-btca-polez-root]");
    if (!polezRoot) {
      content.innerHTML =
        '<div class="btca-l1-tab btca-l1-polez" data-btca-polez-root>' +
        '<div class="btca-l1-sticky-head" data-btca-polez-head></div>' +
        '<div class="btca-l1-tab-body btca-l1-polez-cards" data-btca-polez-cards></div></div>';
      polezRoot = content.querySelector("[data-btca-polez-root]");
    }

    var polezHead = polezRoot.querySelector("[data-btca-polez-head]");
    polezHead.innerHTML =
      '<div class="btca-l1-toolbar btca-l1-toolbar--polez">' +
      '<div class="btca-l1-polez-catalog-col">' +
      '<span class="btca-l1-field-label btca-l1-field-label--center">Каталог</span>' +
      filterFaceHtml(catalogLabel, { wide: true, dataAttr: "data-btca-polez-catalog" }) +
      "</div></div>";

    var cardsHost = polezRoot.querySelector("[data-btca-polez-cards]");
    var prevKey = cardsHost ? cardsHost.getAttribute("data-btca-polez-catalog-key") : null;
    if (!cardsHost || prevKey !== String(catalogKey)) {
      cardsHost = remountPolezCardsHost(polezRoot, catalogKey);
    }
    cardsHost.innerHTML = renderPolezBodyHtml(catalogKey);
    if (catalogKey === POLEZ_ALL || !cardsHost.innerHTML) {
      cardsHost.classList.add("btca-l1-polez-cards--empty");
    } else {
      cardsHost.classList.remove("btca-l1-polez-cards--empty");
    }
    bindPolezVideos(cardsHost);

    content.querySelector("[data-btca-polez-catalog]").addEventListener("click", function () {
      var savedSearch = typeof state.ui.polez.searchQuery === "string" ? state.ui.polez.searchQuery : "";
      openPolezCatalogPicker(content, savedSearch, catalogKey);
    });

    content.querySelectorAll("[data-btca-polez-desc]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var sq = typeof state.ui.polez.searchQuery === "string" ? state.ui.polez.searchQuery : "";
        openPolezDescription(btn.getAttribute("data-btca-polez-desc"), sq);
      });
    });
    content.querySelectorAll("[data-btca-polez-image-swipe]").forEach(function (frame) {
      var key = frame.getAttribute("data-btca-polez-image-swipe");
      bindHorizontalSwipe(frame, {
        onSwipeRight: function () { openPolezImagePortrait(key); },
      });
    });
    bindPolezSourceLinks(cardsHost, content);
    schedulePolezCardsScroll(content);
  }

  function scrollNavAfterExerciseImageClose() {
    if (!state.root || !state.ui || state.ui.tab !== "nav") return;
    var content = state.root.querySelector("[data-btca-level3-content]");
    if (!content) return;
    scheduleNavCardsScroll(content);
  }

  function scrollPolezAfterImageClose() {
    if (!state.root || !state.ui || state.ui.tab !== "polez") return;
    var content = state.root.querySelector("[data-btca-level3-content]");
    if (!content) return;
    var polezRoot = content.querySelector("[data-btca-polez-root]");
    if (polezRoot) {
      var key = state.ui.polez.catalogKey;
      var oldHost = polezRoot.querySelector("[data-btca-polez-cards]");
      var html = oldHost ? oldHost.innerHTML : "";
      var host = remountPolezCardsHost(polezRoot, key);
      host.innerHTML = html;
      content.querySelectorAll("[data-btca-polez-desc]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var sq = typeof state.ui.polez.searchQuery === "string" ? state.ui.polez.searchQuery : "";
          openPolezDescription(btn.getAttribute("data-btca-polez-desc"), sq);
        });
      });
      content.querySelectorAll("[data-btca-polez-image-swipe]").forEach(function (frame) {
        var swipeKey = frame.getAttribute("data-btca-polez-image-swipe");
        bindHorizontalSwipe(frame, {
          onSwipeRight: function () { openPolezImagePortrait(swipeKey); },
        });
      });
      bindPolezVideos(host);
    }
    schedulePolezCardsScroll(content);
  }

  function exerciseImageReturnTo(payload) {
    if (payload && payload.returnTo) return payload.returnTo;
    if (payload && payload.fromNav) return "nav";
    return "forma";
  }

  function afterExerciseImageClose(returnTo) {
    if (returnTo === "nav") scrollNavAfterExerciseImageClose();
  }

  function openExerciseImagePortrait(payload) {
    if (isMacDesktopUi()) {
      openExerciseImageLandscape(payload);
      return;
    }
    var url = exerciseImageUrl(payload.exerciseValue);
    if (!url) return;
    var returnTo = exerciseImageReturnTo(payload);
    var overlay = document.createElement("div");
    overlay.className = "btca-l1-overlay btca-l1-overlay--forma-image-portrait";
    overlay.innerHTML =
      '<header class="btca-l1-overlay__header btca-l1-overlay__header--portrait-image">' +
      '<button type="button" class="btca-back-button" data-btca-forma-img-close aria-label="Назад">←</button>' +
      '<span aria-hidden="true"></span>' +
      greenArrowHtml({ dataAttr: 'data-btca-forma-img-landscape aria-label="Просмотр в альбомной ориентации"' }) +
      "</header>" +
      '<div class="btca-l1-image-view" data-btca-forma-img-swipe>' +
      '<img src="' + escapeHtml(url) + '" alt="' + escapeHtml(payload.title || "Упражнение") + '"></div>';
    state.root.appendChild(overlay);

    function closePortrait() {
      overlay.remove();
      afterExerciseImageClose(returnTo);
    }
    function openLandscape() {
      overlay.remove();
      openExerciseImageLandscape({
        exerciseValue: payload.exerciseValue,
        title: payload.title,
        returnTo: returnTo,
      });
    }

    overlay.querySelector("[data-btca-forma-img-close]").addEventListener("click", closePortrait);
    var landscapeBtn = overlay.querySelector("[data-btca-forma-img-landscape]");
    if (landscapeBtn) landscapeBtn.addEventListener("click", openLandscape);
    bindBackGestures(overlay.querySelector("[data-btca-forma-img-swipe]") || overlay, closePortrait, {
      onSwipeRight: openLandscape,
    });
  }

  function openExerciseImageLandscape(payload) {
    var url = exerciseImageUrl(payload.exerciseValue);
    if (!url) return;
    var returnTo = exerciseImageReturnTo(payload);
    var overlay = document.createElement("div");
    var macUi = isMacDesktopUi();
    overlay.className =
      "btca-l1-overlay btca-l1-overlay--forma-image" + (macUi ? " btca-l1-overlay--mac-desktop" : "");
    if (macUi) {
      overlay.innerHTML =
        '<div class="btca-l1-image-view btca-l1-image-view--mac">' +
        '<img src="' + escapeHtml(url) + '" alt="' + escapeHtml(payload.title || "Упражнение") + '">' +
        "</div>";
    } else {
      overlay.innerHTML =
        '<header class="btca-l1-overlay__header btca-l1-overlay__header--forma-image btca-l1-overlay__header--compact">' +
        '<button type="button" class="btca-back-button" data-btca-overlay-close aria-label="Назад">←</button>' +
        "</header>" +
        '<div class="btca-l1-image-view"><img src="' + escapeHtml(url) + '" alt="' +
        escapeHtml(payload.title || "Упражнение") + '"></div>';
    }
    state.root.appendChild(overlay);
    function closeOverlay() {
      document.removeEventListener("keydown", onEsc, true);
      if (!macUi) setBazaTableLandscape(false);
      overlay.remove();
      afterExerciseImageClose(returnTo);
    }
    function onEsc(event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeOverlay();
    }
    if (!macUi) setBazaTableLandscape(true);
    document.addEventListener("keydown", onEsc, true);
    if (macUi) {
      overlay.addEventListener("click", function (event) {
        if (event.target && event.target.tagName === "IMG") return;
        closeOverlay();
      });
      bindBackGestures(overlay, closeOverlay);
    } else {
      overlay.querySelector("[data-btca-overlay-close]").addEventListener("click", closeOverlay);
      bindBackGestures(overlay, closeOverlay);
    }
  }

  function openExerciseImage(payload) {
    if (!exerciseImageUrl(payload.exerciseValue)) return;
    if (isMacDesktopUi()) {
      openExerciseImageLandscape(payload);
      return;
    }
    var step = payload.step;
    if (!step) {
      if (payload.formaLandscape || payload.navLandscape) step = "landscape";
      else if (payload.fromForma || payload.fromNav) step = "portrait";
      else step = "landscape";
    }
    if (step === "portrait") {
      openExerciseImagePortrait(payload);
      return;
    }
    openExerciseImageLandscape(payload);
  }

  function polezDescriptionScreenHtml(desc) {
    return (
      '<main class="btca-about-screen">' +
      '<header class="btca-screen-header">' +
      '<button type="button" class="btca-back-button" data-btca-overlay-close aria-label="Назад">←</button>' +
      "<strong>Описание</strong>" +
      '<span aria-hidden="true"></span>' +
      "</header>" +
      '<section class="btca-about-content"><h1>' + escapeHtml(desc.title || "") + "</h1>" +
      '<p>' + formatPolezBody(desc.body || "") + "</p></section></main>"
    );
  }

  function resolvePolezFigKey(hotOrFig) {
    var key = String(hotOrFig || "");
    if (key.indexOf("fig") === 0 || key === "links") return key;
    var item = polezNavItemByHot(key);
    return item && item.figKey ? item.figKey : "";
  }

  function openPolezDescription(hotOrFig, searchOverride) {
    // Описания всегда из первоисточника (*_structured.txt), не из polezDescriptions.json
    var hot = String(hotOrFig || "");
    var item = polezNavItemByKey(hot);
    if (!item && String(hotOrFig || "").indexOf("fig") === 0) {
      // fallback: найти пункт по figKey
      var sections = polezNavSections();
      for (var s = 0; s < sections.length && !item; s += 1) {
        var items = sections[s].items || [];
        for (var i = 0; i < items.length; i += 1) {
          if (items[i].figKey === hotOrFig) { item = items[i]; hot = polezNavItemKey(item); break; }
        }
      }
    }
    var entryKey = item ? polezNavItemKey(item) : hot;
    var entry = polezSourceEntry(entryKey);
    var text = entry && entry.text ? String(entry.text) : "";
    if (!item || !text) return;
    var figures = entry && Array.isArray(entry.figures) ? entry.figures : [];
    var sectionTitle = polezSectionTitleForItem(item);
    // 2.1.1 / 250: строка раздела в теле Описания не нужна.
    var docSectionTitle = "";
    var docIdForDesc = String(item.docId || (entry && entry.docId) || "");
    var hotNumForDesc = Number(item.hot);
    if (
      docIdForDesc !== "2.1.1" &&
      !(Number.isFinite(hotNumForDesc) && hotNumForDesc === 250)
    ) {
      docSectionTitle = String(
        (entry && entry.docSectionTitle) || item.docSectionTitle || ""
      ).trim();
    }
    var searchQ =
      typeof searchOverride === "string"
        ? searchOverride
        : typeof state.ui.polez.searchQuery === "string"
          ? state.ui.polez.searchQuery
          : "";
    if (typeof searchQ === "string") {
      state.ui.polez.searchQuery = searchQ;
      applyUiPatch({ polez: { searchQuery: searchQ } });
    }
    document.body.classList.add("btca-screen-mode");
    var overlay = document.createElement("div");
    overlay.className = "btca-polez-desc-root";
    // Подсветка поиска — в теле Описания (не в h1/шапке), как в Словаре
    var bodyHtml = isPolezDictionaryItem(item)
      ? formatPolezDictionaryBody(text, searchQ)
      : formatPolezSourceBody(text, item.docId, searchQ) + polezInlineFiguresHtml(figures);
    var hotHtml = isPolezDictionaryItem(item) || item.hot == null || item.hot === ""
      ? '<span aria-hidden="true"></span>'
      : '<span class="btca-polez-desc-header__hot">' + escapeHtml(formatPolezHotDisplay(item.hot)) + " 🔥</span>";
    overlay.innerHTML =
      '<main class="btca-about-screen">' +
      '<header class="btca-screen-header btca-polez-desc-header">' +
      '<button type="button" class="btca-back-button" data-btca-overlay-close aria-label="Назад">←</button>' +
      '<strong class="btca-polez-desc-header__section">' + escapeHtml(sectionTitle) + "</strong>" +
      hotHtml +
      "</header>" +
      '<section class="btca-about-content">' +
      (docSectionTitle
        ? '<p class="btca-polez-desc-doc-section">' +
          escapeHtml(String(docSectionTitle).toLocaleUpperCase("ru-RU")) +
          "</p>"
        : "") +
      "<h1>" + escapeHtml(item.title) + "</h1>" +
      '<div class="btca-l1-polez-source__body">' + bodyHtml + "</div></section></main>";
    state.root.appendChild(overlay);
    function closeOverlay() {
      document.body.classList.remove("btca-screen-mode");
      overlay.remove();
      // Как Win: без картинки на главном окне — снова открыть Каталог с выбранным пунктом.
      // (С поисковым запросом — тоже, чтобы вернуть фильтрованный список.)
      var q = typeof state.ui.polez.searchQuery === "string" ? state.ui.polez.searchQuery : "";
      var shouldReopen = String(q).trim() || !polezSheetHasFigureImage();
      if (shouldReopen) {
        var contentRestore = state.root && state.root.querySelector("[data-btca-level3-content]");
        if (contentRestore && state.ui.tab === "polez") {
          window.setTimeout(function () {
            openPolezCatalogPicker(contentRestore, q, state.ui.polez.catalogKey || POLEZ_ALL);
          }, 0);
        }
      }
    }
    bindPolezVideos(overlay);
    bindPolezInlineFigureGestures(overlay);
    var closeAndRevoke = function () {
      revokePolezVideoBlobs(overlay);
      closeOverlay();
    };
    overlay.querySelector("[data-btca-overlay-close]").addEventListener("click", closeAndRevoke);
    bindBackGestures(overlay, closeAndRevoke);
    var content = state.root.querySelector("[data-btca-level3-content]");
    bindPolezSourceLinks(overlay, content);
    if (String(searchQ || "").trim()) {
      applyPolezDescHighlightDom(overlay, searchQ);
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          scrollPolezDescToFirstHit(overlay);
        });
      });
    }
  }

  /**
   * Если первый hit не виден — прокрутить так, чтобы он был под шапкой
   * с отступом в 3 строки тела Описания.
   */
  function scrollPolezDescToFirstHit(overlay) {
    if (!overlay) return;
    var hit = overlay.querySelector(".btca-l1-polez-dict-hit");
    if (!hit) return;
    var header = overlay.querySelector(".btca-screen-header");
    var headerH = header ? header.getBoundingClientRect().height : 48;
    var lineH = 26;
    var body = overlay.querySelector(".btca-l1-polez-source__body");
    if (body) {
      var cs = window.getComputedStyle(body);
      var parsed = parseFloat(cs.lineHeight);
      if (parsed && !isNaN(parsed)) lineH = parsed;
    }
    var topGap = headerH + lineH * 3;
    var rootRect = overlay.getBoundingClientRect();
    var hitRect = hit.getBoundingClientRect();
    var hitTopInView = hitRect.top - rootRect.top;
    var hitBottomInView = hitRect.bottom - rootRect.top;
    var viewH = overlay.clientHeight;
    // Уже в зоне под шапкой+3 строки и не ниже экрана — не трогаем.
    if (hitTopInView >= topGap - 2 && hitBottomInView <= viewH - 2) return;
    var nextTop = overlay.scrollTop + (hitTopInView - topGap);
    if (typeof overlay.scrollTo === "function") {
      overlay.scrollTo({ top: Math.max(0, nextTop), behavior: "smooth" });
    } else {
      overlay.scrollTop = Math.max(0, nextTop);
    }
  }

  /** Подсветка через DOM только в теле Описания (не в h1/шапке). */
  function applyPolezDescHighlightDom(root, searchRaw) {
    var q = String(searchRaw || "").trim();
    if (!q || !root) return;
    var body = root.querySelector(".btca-l1-polez-source__body");
    if (!body) return;
    if (body.querySelector(".btca-l1-polez-dict-hit")) return;
    var qLower = q.toLowerCase();
    var walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, null);
    var textNodes = [];
    var node;
    while ((node = walker.nextNode())) {
      if (node && node.nodeValue && String(node.nodeValue).toLowerCase().indexOf(qLower) >= 0) {
        textNodes.push(node);
      }
    }
    for (var i = 0; i < textNodes.length; i += 1) {
      var tn = textNodes[i];
      var raw = String(tn.nodeValue || "");
      var lower = raw.toLowerCase();
      var frag = document.createDocumentFragment();
      var pos = 0;
      var guard = 0;
      while (pos < raw.length && guard < 200) {
        guard += 1;
        var hit = lower.indexOf(qLower, pos);
        if (hit < 0) break;
        if (hit > pos) frag.appendChild(document.createTextNode(raw.slice(pos, hit)));
        var mark = document.createElement("span");
        mark.className = "btca-l1-polez-dict-hit";
        mark.textContent = raw.slice(hit, hit + q.length);
        frag.appendChild(mark);
        pos = hit + q.length;
      }
      if (pos < raw.length) frag.appendChild(document.createTextNode(raw.slice(pos)));
      if (tn.parentNode) tn.parentNode.replaceChild(frag, tn);
    }
  }

  /**
   * Резолв файла для просмотра:
   * - строка hot/figKey (лист Полезности);
   * - объект `{ file, title, fromDescription }` (рисунок из Описания).
   */
  function resolvePolezImageTarget(hotOrFig) {
    if (hotOrFig && typeof hotOrFig === "object") {
      var directFile = String(hotOrFig.file || "").trim();
      if (!directFile) return null;
      return {
        file: directFile,
        label: String(hotOrFig.title || hotOrFig.label || "Рисунок"),
        fromDescription: Boolean(hotOrFig.fromDescription),
        raw: hotOrFig,
      };
    }
    var figKey = resolvePolezFigKey(hotOrFig);
    var row = polezFigRow(figKey);
    if (!row || !row.file) return null;
    return {
      file: row.file,
      label: row.label || "Рисунок",
      fromDescription: false,
      raw: hotOrFig,
    };
  }

  function openPolezImagePortrait(hotOrFig) {
    if (isMacDesktopUi()) {
      openPolezImageLandscape(hotOrFig);
      return;
    }
    var target = resolvePolezImageTarget(hotOrFig);
    if (!target || !target.file || isPolezVideoFile(target.file)) return;
    var url = polezImageUrl(target.file);
    if (!url) return;
    var overlay = document.createElement("div");
    overlay.className = "btca-l1-overlay btca-l1-overlay--forma-image-portrait";
    overlay.innerHTML =
      '<header class="btca-l1-overlay__header btca-l1-overlay__header--portrait-image">' +
      '<button type="button" class="btca-back-button" data-btca-polez-img-close aria-label="Назад">←</button>' +
      '<span aria-hidden="true"></span>' +
      greenArrowHtml({ dataAttr: 'data-btca-polez-img-landscape aria-label="Просмотр в альбомной ориентации"' }) +
      "</header>" +
      '<div class="btca-l1-image-view" data-btca-polez-img-swipe>' +
      polezSheetMediaHtml(url, target.label, target.file) + "</div>";
    state.root.appendChild(overlay);
    bindPolezVideos(overlay);

    function closePortrait() {
      revokePolezVideoBlobs(overlay);
      overlay.remove();
      if (!target.fromDescription) scrollPolezAfterImageClose();
    }
    function openLandscape() {
      revokePolezVideoBlobs(overlay);
      overlay.remove();
      openPolezImageLandscape(target.raw && typeof target.raw === "object" ? target.raw : {
        file: target.file,
        title: target.label,
        fromDescription: target.fromDescription,
      });
    }

    overlay.querySelector("[data-btca-polez-img-close]").addEventListener("click", closePortrait);
    var landscapeBtn = overlay.querySelector("[data-btca-polez-img-landscape]");
    if (landscapeBtn) landscapeBtn.addEventListener("click", openLandscape);
    bindBackGestures(overlay.querySelector("[data-btca-polez-img-swipe]") || overlay, closePortrait, {
      onSwipeRight: openLandscape,
    });
  }

  function openPolezImageLandscape(hotOrFig) {
    var target = resolvePolezImageTarget(hotOrFig);
    if (!target || !target.file || isPolezVideoFile(target.file)) return;
    var url = polezImageUrl(target.file);
    if (!url) return;
    var overlay = document.createElement("div");
    var macUi = isMacDesktopUi();
    overlay.className =
      "btca-l1-overlay btca-l1-overlay--forma-image" + (macUi ? " btca-l1-overlay--mac-desktop" : "");
    if (macUi) {
      overlay.innerHTML =
        '<div class="btca-l1-image-view btca-l1-image-view--mac">' +
        polezSheetMediaHtml(url, target.label, target.file) +
        "</div>";
    } else {
      overlay.innerHTML =
        '<header class="btca-l1-overlay__header btca-l1-overlay__header--forma-image btca-l1-overlay__header--compact">' +
        '<button type="button" class="btca-back-button" data-btca-overlay-close aria-label="Назад">←</button>' +
        "</header>" +
        '<div class="btca-l1-image-view">' + polezSheetMediaHtml(url, target.label, target.file) + "</div>";
    }
    state.root.appendChild(overlay);
    bindPolezVideos(overlay);
    function closeOverlay() {
      document.removeEventListener("keydown", onEsc, true);
      revokePolezVideoBlobs(overlay);
      if (!macUi) setBazaTableLandscape(false);
      overlay.remove();
      if (!target.fromDescription) scrollPolezAfterImageClose();
    }
    function onEsc(event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      closeOverlay();
    }
    document.addEventListener("keydown", onEsc, true);
    if (!macUi) setBazaTableLandscape(true);
    if (macUi) {
      overlay.addEventListener("click", function (event) {
        if (event.target && (event.target.tagName === "IMG" || event.target.tagName === "VIDEO")) return;
        closeOverlay();
      });
      bindBackGestures(overlay, closeOverlay);
    } else {
      overlay.querySelector("[data-btca-overlay-close]").addEventListener("click", closeOverlay);
      bindBackGestures(overlay, closeOverlay);
    }
  }

  function polezFootnotesForDoc(docId) {
    var meta = state.data.polezSourceIndex && state.data.polezSourceIndex.__footnotes;
    if (!meta || !docId) return {};
    return meta[docId] || {};
  }

  function formatPolezBody(body) {
    return escapeHtml(body)
      .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/g, "<strong>$1</strong>")
      .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/g, "<em>$1</em>")
      .replace(
        /&lt;a\s+href=&quot;(https?:\/\/[^&]+)&quot;(\s+target=&quot;_blank&quot;)?(\s+rel=&quot;noopener noreferrer&quot;)?&gt;([\s\S]*?)&lt;\/a&gt;/g,
        '<a href="$1" target="_blank" rel="noopener noreferrer">$4</a>',
      )
      .replace(/\n/g, "<br>");
  }

  function gluePolezLinkNewlines(text) {
    var s = String(text || "");
    s = s.replace(/\{\s*\n+\s*/g, "{").replace(/\n+\s*\}/g, "}");
    s = s.replace(/\[\s*\n+\s*/g, "[").replace(/\n+\s*\]/g, "]");
    // Перед [N] не склеиваем — в 250 каждый [N] с новой строки
    s = s.replace(/\n+\s*(?=\{\d+\})/g, " ");
    s = s.replace(/\n+\s*(?=https?:\/\/)/gi, " ");
    s = s.replace(/(\{\d+\})\s*\n+(?=\{)/g, "$1 ");
    s = s.replace(/(https?:\/\/[^\s\n]+)([.,;:)\]»"']*)\s*\n+(?=[\{\[])/gi, "$1$2 ");
    return s;
  }

  function softGluePolezMarkers(text) {
    var s = String(text || "");
    s = s.replace(/\{\s*\n+\s*/g, "{").replace(/\n+\s*\}/g, "}");
    s = s.replace(/\[\s*\n+\s*/g, "[").replace(/\n+\s*\]/g, "]");
    return s;
  }

  function stripPolezBotPointRefs(text) {
    var s = String(text || "");
    s = s.replace(/п\.\s*\n+\s*/gi, "п. ");
    s = s.replace(/см\.\s*\n+\s*/gi, "см. ");
    s = gluePolezLinkNewlines(s);
    // Только рядом с {N}: «см. п. 5.14 {120}» → «см. {120}».
    // Не трогаем родные сноски 2.1.1 «(см. п.6.2)».
    s = s.replace(/см\.\s*п\.\s*\d+(?:\.\d+)+\s*(?=\{)/gi, "см. ");
    s = s.replace(/п\.\s*\d+(?:\.\d+)+\s*(?=\{)/gi, "");
    s = s.replace(/[^\S\n]{2,}/g, " ");
    s = s.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
    return s;
  }

  function applyPolezInlineMarkup(escapedHtml) {
    var html = String(escapedHtml || "");
    html = html
      .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/g, "<strong>$1</strong>")
      .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/g, "<em>$1</em>");
    html = html.replace(
      /&lt;a\s+href=&quot;(https?:\/\/[^&]+)&quot;(\s+target=&quot;_blank&quot;)?(\s+rel=&quot;noopener noreferrer&quot;)?&gt;([\s\S]*?)&lt;\/a&gt;/g,
      '<a class="btca-l1-link" href="$1" target="_blank" rel="noopener noreferrer">$4</a>',
    );
    html = html.replace(
      /(https?:\/\/[^\s&<]+)/g,
      function (_m, url) {
        var clean = String(url).replace(/[.,;:)\]»]+$/u, "");
        var trail = String(url).slice(clean.length);
        return '<a class="btca-l1-link" href="' + clean + '" target="_blank" rel="noopener noreferrer">' +
          clean + "</a>" + trail;
      },
    );
    return html;
  }

  function polezDictHitOpen() {
    return '<span class="btca-l1-polez-dict-hit">';
  }

  /** Все вхождения фразы в plain-тексте → escape + подсветка. */
  function highlightAllPolezPlain(plain, searchRaw) {
    var raw = String(plain || "");
    var q = String(searchRaw || "").trim();
    if (!raw) return "";
    if (!q) return escapeHtml(raw);
    var lower = raw.toLowerCase();
    var qLower = q.toLowerCase();
    var qLen = q.length;
    if (!qLen) return escapeHtml(raw);
    var out = "";
    var pos = 0;
    var guard = 0;
    while (pos < raw.length && guard < 500) {
      guard += 1;
      var hit = lower.indexOf(qLower, pos);
      if (hit < 0) break;
      out += escapeHtml(raw.slice(pos, hit));
      out += polezDictHitOpen() + escapeHtml(raw.slice(hit, hit + qLen)) + "</span>";
      pos = hit + qLen;
    }
    out += escapeHtml(raw.slice(pos));
    return out;
  }

  /** Подсветка в уже собранном HTML (только текстовые узлы между тегами). */
  function highlightInHtmlText(html, searchRaw) {
    var q = String(searchRaw || "").trim();
    if (!q || !html) return html || "";
    var qLower = q.toLowerCase();
    var qLen = q.length;
    return String(html).split(/(<[^>]+>)/g).map(function (part) {
      if (!part || part.charAt(0) === "<") return part;
      // Текст уже экранирован; кириллица/цифры без изменений — ищем напрямую
      var lower = part.toLowerCase();
      var out = "";
      var pos = 0;
      var guard = 0;
      while (pos < part.length && guard < 500) {
        guard += 1;
        var hit = lower.indexOf(qLower, pos);
        if (hit < 0) break;
        out += part.slice(pos, hit);
        out += polezDictHitOpen() + part.slice(hit, hit + qLen) + "</span>";
        pos = hit + qLen;
      }
      out += part.slice(pos);
      return out;
    }).join("");
  }

  function formatPolezDictionaryBody(body, searchRaw) {
    var q = String(searchRaw || "").trim();
    var lines = String(body || "").split("\n");
    // Сначала структура (жирный термин), затем подсветка только в тексте статей — не в #/заголовках
    var html = lines.map(function (line) {
      var trimmed = String(line || "").replace(/^\uFEFF/, "");
      // Заголовок документа (# …) — не в теле: он уже в h1 окна пункта
      if (/^#\s*/.test(trimmed)) {
        return "";
      }
      var m = /^(\d+)\.\s+(.+)$/.exec(trimmed);
      if (!m) {
        var plain = applyPolezInlineMarkup(escapeHtml(trimmed));
        return q ? highlightInHtmlText(plain, q) : plain;
      }
      var num = m[1];
      var rest = m[2];
      var term = extractDictionaryTermName(rest);
      var after = rest.slice(term.length);
      // Термин в <strong> — жирность сохраняем; подсветка не добавляет свой font-weight
      var termHtml = "<strong>" + (q ? highlightInHtmlText(escapeHtml(term), q) : escapeHtml(term)) + "</strong>";
      var afterHtml = applyPolezInlineMarkup(escapeHtml(after));
      if (q) afterHtml = highlightInHtmlText(afterHtml, q);
      return escapeHtml(num) + ". " + termHtml + afterHtml;
    }).filter(function (part) { return part !== ""; }).join("<br>");
    return html;
  }

  function formatPolezSourceBody(body, docId, searchRaw) {
    var footnotes = polezFootnotesForDoc(docId);
    // 1.4 — один в один с txt; остальные доки — прежняя нормализация
    var raw = (
      docId === "1.4" || docId === "2.1.1" || docId === "2.1.2" || docId === "2.3"
        ? softGluePolezMarkers(String(body || ""))
        : stripPolezBotPointRefs(String(body || ""))
    )
      .replace(/\{\s*(\d+)\s*\}/g, "{$1}")
      .replace(/\[\s*(\d+)\s*\]/g, "[$1]");
    var html = applyPolezInlineMarkup(escapeHtml(raw));
    // {125} → переход к пункту каталога (и после escape возможны пробелы/переносы)
    html = html.replace(/\{\s*(\d+)\s*\}/g, function (_m, num) {
      return '<a class="btca-l1-link btca-l1-polez-hotref" href="#" data-btca-polez-hotref="' + num + '">{' +
        num + "}</a>";
    });
    // [1] → переход к «250 # Список литературы» (title — текст сноски для подсказки)
    html = html.replace(/\[\s*(\d+)\s*\]/g, function (_m, num) {
      var fn = footnotes[num];
      var titleAttr = fn && fn.text ? ' title="' + escapeHtml(fn.text) + '"' : "";
      return '<a class="btca-l1-link btca-l1-polez-fn" href="#" data-btca-polez-fn="' + num + '"' +
        titleAttr + ">[" + num + "]</a>";
    });
    // Переносы строк — в самом конце, чтобы не ломать { } / [ ]
    html = html.replace(/\n/g, "<br>");
    var q = String(searchRaw || "").trim();
    return q ? highlightInHtmlText(html, q) : html;
  }

  function closePolezDescriptionOverlay() {
    var overlay = state.root && state.root.querySelector(".btca-polez-desc-root");
    if (!overlay) return;
    document.body.classList.remove("btca-screen-mode");
    overlay.remove();
  }

  function bindPolezSourceLinks(root, content) {
    if (!root) return;
    root.querySelectorAll("[data-btca-polez-hotref]").forEach(function (el) {
      el.addEventListener("click", function (event) {
        event.preventDefault();
        var hot = el.getAttribute("data-btca-polez-hotref");
        if (!hot || !polezNavItemByHot(hot)) return;
        closePolezDescriptionOverlay();
        selectPolezCatalogKey(hot, content);
      });
    });
    // [N] → пункт «250 # Список литературы»
    root.querySelectorAll("[data-btca-polez-fn]").forEach(function (el) {
      el.addEventListener("click", function (event) {
        event.preventDefault();
        closePolezDescriptionOverlay();
        if (polezNavItemByHot("250")) selectPolezCatalogKey("250", content);
      });
    });
  }

  function renderActiveTab() {
    var content = state.root && state.root.querySelector("[data-btca-level3-content]");
    if (!content) return;
    if (state.ui.tab !== "forma") cancelFormaNoteVoice();
    if (state.ui.tab === "forma") renderFormaTab(content);
    else if (state.ui.tab === "baza") renderBazaTab(content);
    else if (state.ui.tab === "nav") renderNavTab(content);
    else renderPolezTab(content);
  }

  function renderSheetMenu(open) {
    var layer = state.root.querySelector("[data-btca-level3-menu-layer]");
    if (!layer) return;
    if (!open) {
      closeSlideMenuLayer(layer);
      return;
    }
    var SL = window.BTCA_SLIDE_MENU;
    var items = SHEETS.map(function (sheet) {
      var active = sheet.key === state.ui.tab;
      return '<button class="btca-level1-sheet-menu__item' + (active ? " btca-level1-sheet-menu__item--active" : "") +
        '" type="button" data-btca-level3-sheet="' + sheet.key + '">' + escapeHtml(sheet.label) + "</button>";
    }).join("");
    layer.removeAttribute("hidden");
    layer.innerHTML =
      '<button class="btca-level1-menu-backdrop" type="button" data-btca-level3-menu-close aria-label="Закрыть меню"></button>' +
      (SL
        ? SL.hostHtml("btca-level1-slide-menu-host--sheet-nav", "btca-level1-sheet-menu", ' role="navigation" aria-label="Меню листов"', items)
        : '<nav class="btca-level1-sheet-menu" aria-label="Меню листов">' + items + "</nav>");
    if (SL) requestAnimationFrame(function () { SL.openLayer(layer); });
  }

  function setSheet(key) {
    state.ui.tab = key;
    applyUiPatch({ tab: key });
    renderSheetMenu(false);
    if (key === "baza") {
      refreshBazaContext().then(function () {
        renderActiveTab();
        renderTitleBar();
      });
    } else {
      renderActiveTab();
      renderTitleBar();
    }
  }

  function fetchJsonCached(url) {
    function fromNetwork() {
        return fetch(url).then(function (response) {
        if (!response || !response.ok) throw new Error("Не удалось загрузить " + url);
          return response.json();
        });
    }
    function matchByPathname() {
      if (!("caches" in window)) return Promise.resolve(null);
      var pathOnly = "";
      try {
        pathOnly = new URL(url, window.location.href).pathname;
      } catch (e) {
        return Promise.resolve(null);
      }
      return caches.keys().then(function (keys) {
        return keys.reduce(function (chain, key) {
          return chain.then(function (hit) {
            if (hit) return hit;
            return caches.open(key).then(function (cache) {
              return cache.keys().then(function (reqs) {
                for (var i = 0; i < reqs.length; i++) {
                  try {
                    if (new URL(reqs[i].url).pathname === pathOnly) {
                      return cache.match(reqs[i]);
                    }
                  } catch (e2) { }
                }
                return null;
              });
            }).catch(function () {
              return null;
            });
          });
        }, Promise.resolve(null));
      }).catch(function () {
        return null;
      });
    }
    if (!("caches" in window)) return fromNetwork();
    return caches.match(url, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached.json();
      return matchByPathname().then(function (byPath) {
        if (byPath) return byPath.json();
        return fromNetwork();
      });
    });
  }

  function loadData() {
    return Promise.all([
      fetchJsonCached(assetPath("level3/data/forma_exercise_list.json")),
      fetchJsonCached(assetPath("level3/data/polezCatalog.json")),
      fetchJsonCached(assetPath("level3/data/polezLinks.json")),
      fetchJsonCached(assetPath("level3/data/polezDescriptions.json")),
      fetchJsonCached(assetPath("level3/data/polezNavCatalog.json")),
      fetchJsonCached(assetPath("level3/data/polezSourceIndex.json")),
      // sheetInfo опционален (fallback в SHEET_INFO_BY_TAB); иначе offline «Load failed».
      fetchJsonCached(assetPath("level3/data/sheetInfo.json")).catch(function () {
        return null;
      }),
    ]).then(function (parts) {
      var list = parts[0];
      state.data.exercises = list.map(function (r) {
        var v = String(r.value || "").trim();
        var b5 = v.indexOf("Тест") === 0 ? v : Number(v);
        return {
          value: optionValueForB5(b5),
          label: exerciseOptionLabel(b5),
          section: exerciseSectionNameL2(b5),
        };
      });
      if (!state.data.exercises.some(function (it) { return it.value === "Тест1"; })) {
        state.data.exercises.push({
          value: "Тест1",
          label: "Тест1",
          section: exerciseSectionNameL2("Тест1"),
        });
      }
      state.data.polezCatalog = parts[1];
      state.data.polezLinks = parts[2];
      state.data.polezDescriptions = parts[3];
      state.data.polezNavCatalog = parts[4] && parts[4].sections ? parts[4] : { sections: [] };
      state.data.polezSourceIndex = parts[5] && typeof parts[5] === "object" ? parts[5] : {};
      var sheetInfo = parts[6] && typeof parts[6] === "object" ? parts[6] : null;
      if (sheetInfo) {
        ["forma", "baza", "nav", "polez"].forEach(function (tabKey) {
          var info = sheetInfo[tabKey];
          if (!info) return;
          SHEET_INFO_BY_TAB[tabKey] = {
            title: String(info.title || (SHEET_INFO_BY_TAB[tabKey] && SHEET_INFO_BY_TAB[tabKey].title) || ""),
            body: String(info.body || ""),
          };
        });
      }
    });
  }

  function boot() {
    if (booted) {
      return loadData().then(function () {
        return DB.loadUiState();
      }).then(function (ui) {
        state.ui = ui;
        return { ui: state.ui, data: state.data };
      });
    }
    if (bootPromise) return bootPromise;
    DB = window.BTCA_LEVEL3_DB;
    if (!DB) {
      return Promise.reject(new Error("Модуль базы данных не загружен"));
    }
    bootPromise = loadData().then(function () {
      return DB.loadUiState();
    }).then(function (ui) {
      state.ui = ui;
      return DB.warmDb ? DB.warmDb() : Promise.resolve();
    }).then(function () {
      booted = true;
      return { ui: state.ui, data: state.data };
    });
    return bootPromise;
  }

  function mount(rootEl, hooks) {
    state.root = rootEl;
    state.mounted = true;
    state.formaFlags = {};
    if (!booted) {
      return Promise.reject(new Error("Приложение ещё не завершило загрузку. Перезапустите."));
    }
    return refreshBazaContext().then(function () {
      renderTitleBar();
      renderActiveTab();
      var menuBtn = rootEl.querySelector("[data-btca-level3-menu]");
      var menuLayer = rootEl.querySelector("[data-btca-level3-menu-layer]");
      if (menuBtn) {
        menuBtn.addEventListener("click", function () {
          if (state.bazaMenuOpen) {
            state.bazaMenuOpen = false;
            var bazaLayer = rootEl.querySelector("[data-btca-level3-baza-menu-layer]");
            if (bazaLayer) {
              closeSlideMenuLayer(bazaLayer, function () { renderSheetMenu(true); });
              return;
            }
            renderBazaMenuLayer();
          }
          renderSheetMenu(true);
        });
      }
      if (menuLayer) {
        menuLayer.addEventListener("click", function (event) {
          if (event.target.closest("[data-btca-level3-menu-close]")) { renderSheetMenu(false); return; }
          var item = event.target.closest("[data-btca-level3-sheet]");
          if (item) setSheet(item.getAttribute("data-btca-level3-sheet"));
        });
      }
      rootEl.addEventListener("click", function (event) {
        if (event.target.closest("[data-btca-baza-menu]")) {
          var sheetLayer = rootEl.querySelector("[data-btca-level3-menu-layer]");
          if (sheetLayer && !sheetLayer.hasAttribute("hidden")) {
            closeSlideMenuLayer(sheetLayer, function () {
              state.bazaMenuOpen = true;
              renderBazaMenuLayer();
            });
            return;
          }
          state.bazaMenuOpen = true;
          renderBazaMenuLayer();
        }
      });
      renderBazaToast();
      if (hooks && hooks.onReady) hooks.onReady();
    });
  }

  function unmount() {
    if (state.pickTimer) window.clearTimeout(state.pickTimer);
    clearFormaSaveWatchdog();
    formaSaveInFlight = false;
    state.mounted = false;
    state.root = null;
  }

  window.BTCA_LEVEL3 = {
    VERSION: VERSION,
    boot: boot,
    mount: mount,
    unmount: unmount,
    setSheet: setSheet,
  };
})();
