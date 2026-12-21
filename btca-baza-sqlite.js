(function (global) {
  var ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var IDENTIFIER_RE = /^[A-Za-z0-9_-]+$/;
  var KV_KEY_L2 = "baza_file_identifier_user_l2_v1";
  var IDENTIFIER_KV_FALLBACK_L2 = ["baza_file_identifier_user_l2_v1", "baza_file_identifier_v1"];
  /** Внутренняя метка версии приложения в app_kv экспорта (защита от переименования файла). */
  var BACKUP_APP_VERSION_KV = "btca_backup_app_version";
  var BACKUP_APP_VERSION_V101 = "10.1";
  var BACKUP_NAME_V101_RE = /^(.+)101_(?:(limit|all)_)?(\d{8})\.sqlite$/i;
  var BACKUP_NAME_COMPACT_L2_RE = /^(.+)([12])81_(\d{8})\.sqlite$/i;
  var SYSTEM_ID_RE = /^(.+)([12])8\.1$/i;
  var SQLITE_MAGIC = "SQLite format 3\u0000";
  var SCHEMA_SQL =
    "CREATE TABLE results (" +
    "date TEXT NOT NULL, exercise TEXT NOT NULL, task INTEGER NOT NULL, " +
    "req INTEGER, ok INTEGER, pct INTEGER, sets INTEGER, attempts TEXT, " +
    "PRIMARY KEY (date, exercise, task));" +
    "CREATE TABLE app_kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);" +
    "CREATE TABLE notes (date TEXT NOT NULL, exercise TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY (date, exercise));";

  var sqlPromise = null;

  function assetBase() {
    var base = global.__BTCA_BASE__ || "/btca-8-1/";
    if (!/\/$/.test(base)) base += "/";
    return base;
  }

  function loadSqlWasmScript() {
    return new Promise(function (resolve, reject) {
      var src = assetBase() + "vendor/sql-wasm.js";
      if (typeof global.initSqlJs === "function" && document.querySelector('script[data-btca-sqlwasm-src="' + src + '"]')) {
        resolve();
        return;
      }
      var script = document.createElement("script");
      script.src = src;
      script.setAttribute("data-btca-sqlwasm-src", src);
      script.onload = function () {
        resolve();
      };
      script.onerror = function () {
        reject(new Error("sql_wasm_load"));
      };
      document.head.appendChild(script);
    });
  }

  function ensureSqlJs() {
    if (sqlPromise) return sqlPromise;
    sqlPromise = loadSqlWasmScript().then(function () {
      var initSqlJs = global.initSqlJs;
      if (typeof initSqlJs !== "function") throw new Error("sqljs_missing");
      return initSqlJs({
        locateFile: function (file) {
          return assetBase() + "vendor/" + file;
        },
      });
    });
    return sqlPromise;
  }

  function sanitizeBazaFileIdentifier(raw) {
    var trimmed = String(raw ?? "").trim();
    if (!trimmed || !IDENTIFIER_RE.test(trimmed)) return "";
    return trimmed;
  }

  function formatYmd(d) {
    var y = d.getFullYear();
    var mo = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + mo + "-" + day;
  }

  function formatIsoDateAsDdMmYyyyCompact(iso) {
    var m = ISO_RE.exec(String(iso ?? "").trim());
    if (!m) return null;
    return m[3] + m[2] + m[1];
  }

  function buildSystemFileIdentifier(userIdentifier, level) {
    var user = sanitizeBazaFileIdentifier(userIdentifier);
    if (!user) return "";
    return user + String(level) + "8.1";
  }

  /** 10.1: `{id}101_[limit_|all_]ddmmyyyy.sqlite`. */
  function buildBazaBackupFileNameL2(userIdentifier, dateIso, scope) {
    var id = sanitizeBazaFileIdentifier(userIdentifier) || "user";
    var date =
      formatIsoDateAsDdMmYyyyCompact(dateIso) ||
      formatIsoDateAsDdMmYyyyCompact(formatYmd(new Date())) ||
      "--------";
    var kind = String(scope || "").trim().toLowerCase();
    var mid = kind === "limit" || kind === "all" ? kind + "_" : "";
    return id + "101_" + mid + date + ".sqlite";
  }

  function basename(fileName) {
    return String(fileName ?? "")
      .trim()
      .replace(/\\/g, "/")
      .split("/")
      .pop();
  }

  function levelMarker(level) {
    return String(level) + "8.1";
  }

  function containsLevelMarker(raw, level) {
    return String(raw ?? "")
      .toLowerCase()
      .indexOf(levelMarker(level).toLowerCase()) >= 0;
  }

  function parseSystemFileIdentifier(systemId) {
    var raw = String(systemId ?? "").trim();
    var m = SYSTEM_ID_RE.exec(raw);
    if (!m) return null;
    var userId = sanitizeBazaFileIdentifier(m[1] || "");
    if (!userId) return null;
    var levelNum = Number(m[2]);
    if (levelNum !== 1 && levelNum !== 2) return null;
    return { userId: userId, level: levelNum };
  }

  function userIdFromSystemOrRawIdentifier(raw) {
    var parsed = parseSystemFileIdentifier(raw);
    if (parsed) return parsed.userId;
    return sanitizeBazaFileIdentifier(raw);
  }

  /** Разбор имени резервной копии — как `bazaBackupFileName.ts` на Android. */
  function parseBazaBackupFileName(fileName) {
    var base = basename(fileName);
    if (!base) return null;

    var v101 = BACKUP_NAME_V101_RE.exec(base);
    if (v101) {
      var userId101 = sanitizeBazaFileIdentifier(v101[1] || "");
      if (!userId101) return null;
      return {
        id: userId101 + "28.1",
        userId: userId101,
        level: 2,
        scope: v101[2] ? String(v101[2]).toLowerCase() : "",
      };
    }

    var compactL2 = BACKUP_NAME_COMPACT_L2_RE.exec(base);
    if (compactL2) {
      var userId = sanitizeBazaFileIdentifier(compactL2[1] || "");
      var levelNum = Number(compactL2[2]);
      if (!userId || (levelNum !== 1 && levelNum !== 2)) return null;
      return {
        id: userId + levelNum + "8.1",
        userId: userId,
        level: levelNum,
      };
    }
    return null;
  }

  /**
   * Только копии 10.1: в имени обязательно `101_`.
   * Старые У1/У2 (`281_`, `181_`, без маркера) — отклоняем.
   */
  function validateL2BackupFileName(fileName) {
    var base = basename(fileName);
    if (!base || !/\.sqlite$/i.test(base)) return { ok: false, error: "bad_format" };
    if (base.toLowerCase().indexOf("101_") < 0) {
      return { ok: false, error: "wrong_version" };
    }
    var v101 = BACKUP_NAME_V101_RE.exec(base);
    if (!v101) return { ok: false, error: "wrong_version" };
    var userId101 = sanitizeBazaFileIdentifier(v101[1] || "");
    if (!userId101) return { ok: false, error: "bad_format" };
    return {
      ok: true,
      userId: userId101,
      systemId: userId101 + "28.1",
    };
  }

  function isSqliteFileBytes(bytes) {
    if (!bytes || bytes.byteLength < 16) return false;
    var view = new Uint8Array(bytes);
    for (var i = 0; i < 16; i += 1) {
      if (view[i] !== SQLITE_MAGIC.charCodeAt(i)) return false;
    }
    return true;
  }

  function readIdentifierFromBackupDb(db, level) {
    var keys = level === 2 ? IDENTIFIER_KV_FALLBACK_L2 : ["baza_file_identifier_v1"];
    var kvValue = "";
    for (var i = 0; i < keys.length; i += 1) {
      var kvStmt = db.prepare("SELECT value FROM app_kv WHERE key = ? LIMIT 1");
      kvStmt.bind([keys[i]]);
      if (kvStmt.step()) {
        kvValue = String(kvStmt.get()[0] || "").trim();
      }
      kvStmt.free();
      if (kvValue) break;
    }
    if (kvValue) return kvValue;
    var marker = levelMarker(level);
    var anyStmt = db.prepare("SELECT value FROM app_kv WHERE value LIKE ? LIMIT 1");
    anyStmt.bind(["%" + marker + "%"]);
    if (anyStmt.step()) {
      kvValue = String(anyStmt.get()[0] || "").trim();
    }
    anyStmt.free();
    return kvValue;
  }

  function resolveSystemIdFromBackup(pickedName, kvValue, level) {
    var parsedName = parseBazaBackupFileName(pickedName);
    if (parsedName && parsedName.id && containsLevelMarker(parsedName.id, level)) {
      return parsedName.id.trim();
    }

    var kvTrim = String(kvValue || "").trim();
    if (kvTrim) {
      var parsedKv = parseSystemFileIdentifier(kvTrim);
      if (parsedKv && parsedKv.level === level) {
        return parsedKv.userId + level + "8.1";
      }
      if (containsLevelMarker(kvTrim, level)) {
        return kvTrim;
      }
      var built = buildSystemFileIdentifier(kvTrim, level);
      if (built && containsLevelMarker(built, level)) {
        return built;
      }
    }

    var base = basename(pickedName);
    if (base) {
      var stem = base.replace(/\.(sqlite|db)$/i, "");
      if (containsLevelMarker(stem, level)) {
        return stem;
      }
      var m = new RegExp("^(.+?)" + level + "8\\.1", "i").exec(stem);
      if (m && m[1]) {
        return m[1] + level + "8.1";
      }
    }
    return "";
  }

  function extractImportUserId(pickedName, kvValue, level) {
    var systemId = resolveSystemIdFromBackup(pickedName, kvValue, level);
    if (systemId) {
      var parsed = parseSystemFileIdentifier(systemId);
      if (parsed && parsed.userId) {
        return sanitizeBazaFileIdentifier(parsed.userId);
      }
      var raw = userIdFromSystemOrRawIdentifier(systemId);
      if (raw) {
        return sanitizeBazaFileIdentifier(raw);
      }
    }
    return "";
  }

  function readNotesRows(db) {
    var rows = [];
    try {
      var hasNotes = db.exec("SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name='notes';");
      var present =
        hasNotes &&
        hasNotes[0] &&
        hasNotes[0].values &&
        hasNotes[0].values[0] &&
        Number(hasNotes[0].values[0][0]) > 0;
      if (!present) return rows;
      var stmt = db.prepare("SELECT date, exercise, text FROM notes");
      while (stmt.step()) {
        var cells = stmt.get();
        var text = String(cells[2] || "").trim();
        if (!cells[0] || !cells[1] || !text) continue;
        rows.push({
          date: String(cells[0]),
          exercise: String(cells[1]),
          text: text,
        });
      }
      stmt.free();
    } catch (_) {
      return [];
    }
    return rows;
  }

  function readResultsRows(db) {
    var rows = [];
    var stmt = db.prepare("SELECT date, exercise, task, req, ok, pct, sets, attempts FROM results");
    while (stmt.step()) {
      var cells = stmt.get();
      rows.push({
        date: String(cells[0]),
        exercise: String(cells[1]),
        task: Number(cells[2]),
        req: cells[3] == null ? null : Number(cells[3]),
        ok: cells[4] == null ? null : Number(cells[4]),
        pct: cells[5] == null ? null : Number(cells[5]),
        sets: cells[6] == null ? null : Number(cells[6]),
        attempts: cells[7] == null || cells[7] === "" ? [] : (function () {
          try {
            var parsed = typeof cells[7] === "string" ? JSON.parse(cells[7]) : cells[7];
            return Array.isArray(parsed) ? parsed : [];
          } catch (_) { return []; }
        })(),
      });
    }
    stmt.free();
    return rows;
  }

  function readBackupAppVersion(db) {
    try {
      var stmt = db.prepare("SELECT value FROM app_kv WHERE key = ? LIMIT 1");
      stmt.bind([BACKUP_APP_VERSION_KV]);
      var value = "";
      if (stmt.step()) value = String(stmt.get()[0] || "").trim();
      stmt.free();
      return value;
    } catch (_) {
      return "";
    }
  }

  /** У3/10.1: внутри sqlite обязательна метка app_kv btca_backup_app_version=10.1. */
  function validateBackupAppVersion(db, levelNum) {
    if (levelNum !== 2) return { ok: true };
    var ver = readBackupAppVersion(db);
    if (ver !== BACKUP_APP_VERSION_V101) {
      return { ok: false, error: "wrong_version" };
    }
    return { ok: true };
  }

  /**
   * Проверка резервной копии перед импортом — логика как `importBazaDatabase.ts` на Android.
   * 10.1: имя `*101_*.sqlite` + внутренняя метка версии в app_kv, SQLite, таблица `results`.
   */
  function validateBackupForImport(bytes, fileName, level) {
    var levelNum = level === 2 ? 2 : 1;
    var base = basename(fileName);
    if (!base || !/\.sqlite$/i.test(base)) {
      return Promise.resolve({ ok: false, error: "bad_format" });
    }
    if (!isSqliteFileBytes(bytes)) {
      return Promise.resolve({ ok: false, error: "bad_format" });
    }
    if (levelNum === 2) {
      var nameCheck = validateL2BackupFileName(fileName);
      if (!nameCheck.ok) return Promise.resolve(nameCheck);
    }

    return ensureSqlJs()
      .then(function (SQL) {
        var db = new SQL.Database(new Uint8Array(bytes));
        try {
          var check = db.exec(
            "SELECT COUNT(*) AS c FROM sqlite_master WHERE type='table' AND name='results';"
          );
          var hasResults =
            check &&
            check[0] &&
            check[0].values &&
            check[0].values[0] &&
            Number(check[0].values[0][0]) > 0;
          if (!hasResults) return { ok: false, error: "bad_format" };

          var versionCheck = validateBackupAppVersion(db, levelNum);
          if (!versionCheck.ok) return versionCheck;

          var kvValue = readIdentifierFromBackupDb(db, levelNum);
          var importUserId = extractImportUserId(fileName, kvValue, levelNum);
          if (!importUserId) return { ok: false, error: "wrong_level" };

          var systemId = resolveSystemIdFromBackup(fileName, kvValue, levelNum);
          if (systemId && !containsLevelMarker(systemId, levelNum)) {
            return { ok: false, error: "wrong_level" };
          }

          return {
            ok: true,
            rows: readResultsRows(db),
            notes: readNotesRows(db),
            importId: importUserId,
          };
        } finally {
          db.close();
        }
      })
      .catch(function () {
        return { ok: false, error: "import_failed" };
      });
  }

  function exportOwnResultsBackup(rows, userIdentifier, level, notes) {
    var levelNum = level === 2 ? 2 : 1;
    var systemId = buildSystemFileIdentifier(userIdentifier, levelNum);
    if (!systemId) return Promise.reject(new Error("export_failed"));
    return ensureSqlJs().then(function (SQL) {
      var db = new SQL.Database();
      try {
        db.run(SCHEMA_SQL);
        var insertSql =
          "INSERT INTO results(date, exercise, task, req, ok, pct, sets, attempts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)";
        var keep = {};
        (rows || []).forEach(function (row) {
          if (!row || !row.date || !row.exercise || row.task == null) return;
          keep[String(row.date) + "|" + String(row.exercise)] = true;
          db.run(insertSql, [
            String(row.date),
            String(row.exercise),
            Number(row.task),
            row.req == null ? null : Number(row.req),
            row.ok == null ? null : Number(row.ok),
            row.pct == null ? null : Number(row.pct),
            row.sets == null ? null : Number(row.sets),
            row.attempts == null || row.attempts === ""
              ? null
              : (typeof row.attempts === "string" ? row.attempts : JSON.stringify(row.attempts || [])),
          ]);
        });
        (notes || []).forEach(function (note) {
          if (!note || !note.date || !note.exercise) return;
          var text = String(note.text || "").trim();
          if (!text) return;
          if (!keep[String(note.date) + "|" + String(note.exercise)]) return;
          db.run("INSERT INTO notes(date, exercise, text) VALUES (?, ?, ?)", [
            String(note.date),
            String(note.exercise),
            text,
          ]);
        });
        db.run("INSERT OR REPLACE INTO app_kv (key, value) VALUES (?, ?)", [
          levelNum === 2 ? KV_KEY_L2 : "baza_file_identifier_v1",
          systemId,
        ]);
        if (levelNum === 2) {
          db.run("INSERT OR REPLACE INTO app_kv (key, value) VALUES (?, ?)", [
            BACKUP_APP_VERSION_KV,
            BACKUP_APP_VERSION_V101,
          ]);
        }
        try {
          db.run("VACUUM;");
        } catch (_) {
          /* optional */
        }
        return db.export();
      } finally {
        db.close();
      }
    });
  }

  global.BTCA_BAZA_SQLITE = {
    ensureSqlJs: ensureSqlJs,
    BACKUP_APP_VERSION_KV: BACKUP_APP_VERSION_KV,
    BACKUP_APP_VERSION_V101: BACKUP_APP_VERSION_V101,
    buildBazaBackupFileNameL2: buildBazaBackupFileNameL2,
    parseBazaBackupFileName: parseBazaBackupFileName,
    validateL2BackupFileName: validateL2BackupFileName,
    exportOwnResultsBackup: exportOwnResultsBackup,
    validateBackupForImport: validateBackupForImport,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
