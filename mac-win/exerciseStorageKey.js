/**
 * Канонический ключ упражнения в БД = как в поле «Упражнение» на «Форме» (`N-k` / `8-k`).
 * Старые записи могли хранить просто `k` или `Тестk` — для запросов даём aliases.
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

  /** @param {unknown} raw */
  function canonicalExerciseKey(raw) {
    const s = String(raw ?? "").trim();
    if (!s) return "";
    const test = /^Тест\s*(\d+)$/i.exec(s);
    if (test) return `8-${Number(test[1])}`;
    const dash = /^(\d+)\s*-\s*(\d+)$/.exec(s);
    if (dash) return `${Number(dash[1])}-${Number(dash[2])}`;
    const n = Number(s);
    if (Number.isFinite(n)) {
      const nn = Math.trunc(n);
      const ch = exerciseChapterForNum(nn);
      return ch ? `${ch}-${nn}` : String(nn);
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
      const n = Number(dash[2]);
      if (ch === 8) return `Тест${n}`;
      return String(n);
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
      const dash = /^(\d+)\s*-\s*(\d+)$/.exec(canon);
      if (dash) {
        set.add(String(Number(dash[2])));
        if (Number(dash[1]) === 8) set.add(`Тест${Number(dash[2])}`);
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
    canonicalExerciseKey,
    storageKeyToUiValue,
    exerciseKeyAliases,
    sqlExerciseMatch,
  };
});
