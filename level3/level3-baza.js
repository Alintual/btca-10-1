(function () {
  "use strict";

  function parseTaskOnlyFilter(taskOnly) {
    if (taskOnly == null || taskOnly === "" || taskOnly === "all") return null;
    var n = Number(taskOnly);
    return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null;
  }

  /**
   * @param {string|number|null} [taskOnly] — номер задачи; при exerciseFilter === "all" игнорируется.
   */
  function expandBazaRows(rawRows, exerciseFilter, exerciseRulesFn, b5FromValueFn, taskOnly) {
    function exerciseRulesForKey(exerciseKey) {
      return exerciseRulesFn(b5FromValueFn(exerciseKey));
    }

    function allowedTaskNumbers(exerciseKey) {
      var rules = exerciseRulesForKey(exerciseKey);
      var out = [];
      for (var i = 0; i < rules.requiredByTask.length; i += 1) {
        if (rules.requiredByTask[i] != null) out.push(i + 1);
      }
      return out;
    }

    function pushClusterRows(out, dateIso, exerciseKey, byTask, allowedTasks, rules) {
      var first = true;
      allowedTasks.forEach(function (t) {
        var r = byTask.get(t);
        var reqFromRule = rules.requiredByTask[t - 1];
        var attempts = r && Array.isArray(r.attempts) ? r.attempts : [];
        var multiBold = countBazaApproaches(r) >= 2;
        out.push({
          date: first ? dateIso : "",
          exercise: first ? exerciseKey : "",
          exerciseKey: exerciseKey,
          task: t,
          req: r && r.req != null ? r.req : (reqFromRule == null ? null : Number(reqFromRule)),
          ok: r && r.ok != null ? r.ok : null,
          pct: r && r.pct != null ? r.pct : null,
          sets: r && r.sets != null ? r.sets : null,
          clusterFirst: first,
          attempts: attempts,
          isAttempt: false,
          approachNo: null,
          multiBold: multiBold,
        });
        if (attempts.length > 1) {
          attempts.forEach(function (a, ai) {
            out.push({
              date: "",
              exercise: "",
              exerciseKey: exerciseKey,
              task: null,
              req: null,
              ok: a && a.ok != null ? a.ok : null,
              pct: a && a.pct != null ? a.pct : null,
              sets: null,
              clusterFirst: false,
              attempts: [],
              isAttempt: true,
              approachNo: ai + 1,
              multiBold: false,
            });
          });
        }
        first = false;
      });
    }

    var only = exerciseFilter === "all" ? null : parseTaskOnlyFilter(taskOnly);

    if (exerciseFilter === "all") {
      var byDateExercise = new Map();
      rawRows.forEach(function (r) {
        var d = String(r.date || "");
        var ex = String(r.exercise || "");
        var t = Number(r.task || 0);
        if (!d || !ex || !Number.isFinite(t)) return;
        if (!byDateExercise.has(d)) byDateExercise.set(d, new Map());
        var byEx = byDateExercise.get(d);
        if (!byEx.has(ex)) byEx.set(ex, new Map());
        byEx.get(ex).set(t, r);
      });
      var outAll = [];
      Array.from(byDateExercise.keys()).sort().forEach(function (d) {
        var byEx = byDateExercise.get(d) || new Map();
        Array.from(byEx.keys()).sort().forEach(function (ex) {
          var byTask = byEx.get(ex) || new Map();
          var rules = exerciseRulesForKey(ex);
          pushClusterRows(outAll, d, ex, byTask, allowedTaskNumbers(ex), rules);
        });
      });
      return outAll;
    }

    var rules = exerciseRulesForKey(exerciseFilter);
    var allowedAll = allowedTaskNumbers(exerciseFilter);
    var allowed =
      only != null ? (allowedAll.indexOf(only) >= 0 ? [only] : []) : allowedAll;
    var byDate = new Map();
    rawRows.forEach(function (r) {
      var d = String(r.date || "");
      var t = Number(r.task || 0);
      if (!d || !Number.isFinite(t)) return;
      if (only != null && t !== only) return;
      if (!byDate.has(d)) byDate.set(d, new Map());
      byDate.get(d).set(t, r);
    });
    var out = [];
    Array.from(byDate.keys()).sort().forEach(function (d) {
      pushClusterRows(out, d, exerciseFilter, byDate.get(d) || new Map(), allowed, rules);
    });
    return out;
  }

  function diagramApi() {
    return window.BTCA_BAZA_DIAGRAM;
  }

  function formatBazaReqCell(exerciseRulesFn, b5FromValueFn, exerciseKey, task) {
    var ex = String(exerciseKey || "").trim();
    var t = Number(task || 0);
    if (!ex || !Number.isFinite(t) || t < 1 || t > 12) return "";
    var rules = exerciseRulesFn(b5FromValueFn(ex));
    var baseN = rules.requiredByTask[t - 1];
    if (baseN == null) return "";
    return String(baseN);
  }

  function countBazaApproaches(row) {
    if (!row) return 0;
    var attempts = Array.isArray(row.attempts) ? row.attempts : [];
    if (attempts.length > 0) return attempts.length;
    var sets = row.sets == null ? null : Number(row.sets);
    if (sets != null && Number.isFinite(sets) && sets > 0) return sets;
    var ok = row.ok == null ? null : Number(row.ok);
    if (ok != null && Number.isFinite(ok) && ok > 0) return 1;
    return 0;
  }

  function formatBazaApproachCell(row) {
    if (!row) return "";
    if (row.isAttempt) {
      var n = row.approachNo == null ? null : Number(row.approachNo);
      return n != null && Number.isFinite(n) && n > 0 ? String(n) : "";
    }
    var count = countBazaApproaches(row);
    if (count <= 0) return "";
    if (count === 1) return "1";
    return "-";
  }

  function sanitizeBazaFileIdentifier(raw) {
    return String(raw || "").trim().replace(/[^\w\u0400-\u04FF.-]/g, "").slice(0, 32);
  }

  function buildBazaImportGroupLabel() {
    return "--- ИМПОРТ ---";
  }

  window.BTCA_LEVEL3_BAZA = {
    expandBazaRows: expandBazaRows,
    buildBazaDiagramRender: function () {
      var api = diagramApi();
      return api ? api.buildBazaDiagramRender.apply(api, arguments) : null;
    },
    renderBazaDiagramSvg: function () {
      var api = diagramApi();
      return api ? api.renderBazaDiagramSvg.apply(api, arguments) : "";
    },
    formatBazaReqCell: formatBazaReqCell,
    formatBazaApproachCell: formatBazaApproachCell,
    bazaTaskColor: function (task) {
      var api = diagramApi();
      return api ? api.bazaTaskColor(task) : "#111827";
    },
    sanitizeBazaFileIdentifier: sanitizeBazaFileIdentifier,
    buildBazaImportGroupLabel: buildBazaImportGroupLabel,
    BAZA_EXERCISE_ALL: "all",
    BAZA_FOREIGN_DATA: "__foreign_data__",
    BAZA_GROUP_OWN: "__group_own__",
    BAZA_GROUP_FOREIGN: "__group_foreign__",
  };
})();
