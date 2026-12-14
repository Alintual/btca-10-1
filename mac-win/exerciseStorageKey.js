/**
 * Канонический ключ упражнения в БД = как в поле «Упражнение» на «Форме» (`N-k` / `8-k`),
 * где k — локальный номер внутри раздела (не сквозной B5).
 * Старые записи: голый `k`, `Тестk`, либо `N-B5` (сквозной) — для запросов даём aliases.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.BtcaExerciseKeys = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  function exerciseChapterForNum(n) {
    const nn = Number(n);
    if (!Number.isFinite(nn)) return 0;
    if (nn >= 1 && nn <= 5) return 1;
    if (nn >= 6 && nn <= 13) return 2;
    if (nn >= 14 && nn <= 22) return 3;
    if (nn === 23) return 4;
    if (nn === 24) return 5;
    if (nn >= 25 && nn <= 30) return 6;
    if (nn >= 31 && nn <= 32) return 7;
    return 0;
  }

  function maxLocalForChapter(ch) {
    if (ch === 1) return 5;
    if (ch === 2) return 8;
    if (ch === 3) return 9;
    if (ch === 4) return 1;
    if (ch === 5) return 1;
    if (ch === 6) return 6;
    if (ch === 7) return 2;
    if (ch === 8) return 8;
    return 0;
  }

  function exerciseLocalIndex(n) {
    const nn = Math.trunc(Number(n));
    if (!Number.isFinite(nn)) return 0;
    if (nn >= 1 && nn <= 5) return nn;
    if (nn >= 6 && nn <= 13) return nn - 5;
    if (nn >= 14 && nn <= 22) return nn - 13;
    if (nn === 23) return 1;
    if (nn === 24) return 1;
    if (nn >= 25 && nn <= 30) return nn - 24;
    if (nn >= 31 && nn <= 32) return nn - 30;
    return 0;
  }

  function localToGlobalB5(ch, local) {
    const L = Math.trunc(Number(local));
    if (!Number.isFinite(L) || L < 1) return 0;
    if (ch === 1 && L <= 5) return L;
    if (ch === 2 && L <= 8) return L + 5;
    if (ch === 3 && L <= 9) return L + 13;
    if (ch === 4 && L === 1) return 23;
    if (ch === 5 && L === 1) return 24;
    if (ch === 6 && L <= 6) return L + 24;
    if (ch === 7 && L <= 2) return L + 30;
    return 0;
  }

  /** @param {unknown} raw */
  function canonicalExerciseKey(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return "";
    const test = /^Тест\s*(\d+)$/i.exec(s);
    if (test) return `8-${Number(test[1])}`;
    const dash = /^(\d+)\s*-\s*(\d+)$/.exec(s);
    if (dash) {
      const ch = Number(dash[1]);
      const k = Number(dash[2]);
      if (ch === 8) return `8-${k}`;
      const maxL = maxLocalForChapter(ch);
      // Старый формат chapter-B5: вторая часть больше ёмкости раздела.
      if (maxL && k > maxL && exerciseChapterForNum(k) === ch) {
        const local = exerciseLocalIndex(k);
        return local ? `${ch}-${local}` : `${ch}-${k}`;
      }
      if (maxL && k >= 1 && k <= maxL) return `${ch}-${k}`;
      if (exerciseChapterForNum(k) === ch) {
        const local = exerciseLocalIndex(k);
        return local ? `${ch}-${local}` : `${ch}-${k}`;
      }
      return `${ch}-${k}`;
    }
    const n = Number(s);
    if (Number.isFinite(n)) {
      const nn = Math.trunc(n);
      const ch = exerciseChapterForNum(nn);
      const local = exerciseLocalIndex(nn);
      return ch && local ? `${ch}-${local}` : String(nn);
    }
    return s;
  }

  /**
   * Миграция старого ключа (B5 / chapter-B5 / ТестN) → локальный chapter-k.
   * Для одноразового прохода по БД до появления новых локальных ключей.
   * @param {unknown} raw
   */
  function migrateExerciseKeyToLocal(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return "";
    const test = /^Тест\s*(\d+)$/i.exec(s);
    if (test) return `8-${Number(test[1])}`;
    const dash = /^(\d+)\s*-\s*(\d+)$/.exec(s);
    if (dash) {
      const ch = Number(dash[1]);
      const k = Number(dash[2]);
      if (ch === 8) return `8-${k}`;
      // До миграции chapter-B5: вторая часть — сквозной номер того же раздела.
      if (exerciseChapterForNum(k) === ch) {
        const local = exerciseLocalIndex(k);
        return local ? `${ch}-${local}` : `${ch}-${k}`;
      }
      return `${ch}-${k}`;
    }
    const n = Number(s);
    if (Number.isFinite(n)) {
      const nn = Math.trunc(n);
      const ch = exerciseChapterForNum(nn);
      const local = exerciseLocalIndex(nn);
      return ch && local ? `${ch}-${local}` : String(nn);
    }
    return s;
  }

  /**
   * Значение для select/UI (как optionValueForB5): число или «ТестN».
   * @param {unknown} raw
   */
  function storageKeyToUiValue(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return "";
    const test = /^Тест\s*(\d+)$/i.exec(s);
    if (test) return `Тест${Number(test[1])}`;
    const dash = /^(\d+)\s*-\s*(\d+)$/.exec(s);
    if (dash) {
      const ch = Number(dash[1]);
      const k = Number(dash[2]);
      if (ch === 8) return `Тест${k}`;
      const maxL = maxLocalForChapter(ch);
      if (maxL && k >= 1 && k <= maxL) {
        const g = localToGlobalB5(ch, k);
        if (g) return String(g);
      }
      if (exerciseChapterForNum(k) === ch) return String(Math.trunc(k));
      const g = localToGlobalB5(ch, k);
      if (g) return String(g);
      return String(Math.trunc(k));
    }
    const n = Number(s);
    if (Number.isFinite(n)) return String(Math.trunc(n));
    return s;
  }

  /** @param {unknown} raw */
  function exerciseKeyAliases(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return [];
    /** @type {Set<string>} */
    const set = new Set();
    set.add(s);
    const canon = canonicalExerciseKey(s);
    if (canon) set.add(canon);
    const ui = storageKeyToUiValue(s);
    if (ui) set.add(ui);
    if (canon) {
      const uiFromCanon = storageKeyToUiValue(canon);
      if (uiFromCanon) set.add(uiFromCanon);
    }

    const addFormsForGlobal = (/** @type {number} */ g) => {
      if (!Number.isFinite(g) || g < 1) return;
      const nn = Math.trunc(g);
      set.add(String(nn));
      const ch = exerciseChapterForNum(nn);
      if (!ch) return;
      const local = exerciseLocalIndex(nn);
      set.add(`${ch}-${nn}`); // старый chapter-B5
      if (local) set.add(`${ch}-${local}`); // новый chapter-local
    };

    const uiNum = Number(ui);
    if (Number.isFinite(uiNum) && !String(ui).startsWith("Тест")) {
      addFormsForGlobal(uiNum);
    } else if (typeof ui === "string" && /^Тест\s*\d+$/i.test(ui)) {
      const tm = /^Тест\s*(\d+)$/i.exec(ui);
      if (tm) {
        set.add(`Тест${Number(tm[1])}`);
        set.add(`8-${Number(tm[1])}`);
      }
    }

    const dash = /^(\d+)\s*-\s*(\d+)$/.exec(canon || s);
    if (dash) {
      const ch = Number(dash[1]);
      const k = Number(dash[2]);
      if (ch === 8) {
        set.add(`Тест${k}`);
        set.add(`8-${k}`);
      } else {
        const g = localToGlobalB5(ch, k) || (exerciseChapterForNum(k) === ch ? k : 0);
        if (g) addFormsForGlobal(g);
      }
    }

    return [...set].filter(Boolean);
  }

  /**
   * @param {string[]} aliases
   * @param {any[]} args
   */
  function sqlExerciseMatch(aliases, args) {
    const list = (Array.isArray(aliases) ? aliases : []).filter(Boolean);
    if (list.length === 0) {
      args.push("");
      return "exercise = ?";
    }
    if (list.length === 1) {
      args.push(list[0]);
      return "exercise = ?";
    }
    for (const a of list) args.push(a);
    return `exercise IN (${list.map(() => "?").join(",")})`;
  }

  return {
    exerciseChapterForNum,
    maxLocalForChapter,
    exerciseLocalIndex,
    localToGlobalB5,
    canonicalExerciseKey,
    migrateExerciseKeyToLocal,
    storageKeyToUiValue,
    exerciseKeyAliases,
    sqlExerciseMatch,
  };
});
