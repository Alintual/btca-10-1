/**
 * PWA-мост window.bisa для BTCA-macOS (рендерер Windows без Electron).
 * Лицензия уже проверена на загрузочной; БД/медиа — через браузерные API / offline-кэш.
 */
(function () {
  "use strict";

  var BASE = "/btca-10-1/";
  var LICENSE_API = "https://185-212-129-18.sslip.io";

  function assetUrl(rel) {
    var r = String(rel || "").replace(/\\/g, "/").replace(/^\.\//, "");
    if (/^https?:\/\//i.test(r)) return r;
    if (r.indexOf("assets/") === 0) r = r.slice("assets/".length);
    if (r.indexOf("branding/") === 0) return BASE + r;
    if (r.indexOf("offline/") === 0 || r.indexOf("level3/") === 0) return BASE + r;
    if (r.indexOf("icons/") === 0) return BASE + r;
    return BASE + r.replace(/^\//, "");
  }

  var DEVICE_LS = "btca101.deviceId";
  var DEVICE_COOKIE = "btca101_device";
  var IDENTITY_URL = BASE + "offline/btca-identity.json";
  var IDENTITY_CACHE = "btca10-identity";
  var IDENTITY_IDB = "btca10-identity-db";

  function readLs(key) {
    try {
      return String(localStorage.getItem(key) || "").trim();
    } catch (e) {
      return "";
    }
  }

  function writeLs(key, value) {
    try {
      localStorage.setItem(key, String(value || "").trim());
    } catch (e) { }
  }

  function readCookie(name) {
    try {
      var parts = String(document.cookie || "").split(";");
      for (var i = 0; i < parts.length; i++) {
        var pair = parts[i].trim();
        if (pair.indexOf(name + "=") === 0) {
          return decodeURIComponent(pair.slice(name.length + 1)).trim();
        }
      }
    } catch (e) { }
    return "";
  }

  function writeDeviceCookie(deviceId) {
    try {
      var clean = String(deviceId || "").trim();
      if (clean.length < 6) return;
      document.cookie =
        DEVICE_COOKIE +
        "=" +
        encodeURIComponent(clean) +
        "; path=/btca-10-1/; max-age=" +
        60 * 60 * 24 * 400 +
        "; SameSite=Lax";
    } catch (e) { }
  }

  function persistDeviceId(deviceId) {
    var clean = String(deviceId || "").trim();
    if (clean.length < 6) return "";
    writeLs(DEVICE_LS, clean);
    writeDeviceCookie(clean);
    return clean;
  }

  function emptyDbResult() {
    return { rows: [], items: [], ok: true, empty: true };
  }

  function readIdentityFromIdb() {
    return new Promise(function (resolve) {
      try {
        if (!window.indexedDB) {
          resolve(null);
          return;
        }
        var req = indexedDB.open(IDENTITY_IDB, 1);
        req.onerror = function () {
          resolve(null);
        };
        req.onsuccess = function () {
          try {
            var db = req.result;
            if (!db.objectStoreNames.contains("identity")) {
              resolve(null);
              return;
            }
            var tx = db.transaction("identity", "readonly");
            var getReq = tx.objectStore("identity").get("current");
            getReq.onsuccess = function () {
              resolve(getReq.result || null);
            };
            getReq.onerror = function () {
              resolve(null);
            };
          } catch (e) {
            resolve(null);
          }
        };
      } catch (e) {
        resolve(null);
      }
    });
  }

  function readIdentityFromCaches() {
    if (!("caches" in window)) return Promise.resolve(null);
    return caches
      .keys()
      .then(function (names) {
        var preferred = [IDENTITY_CACHE].concat(
          names.filter(function (n) {
            return /:static-install$/.test(n) || n === IDENTITY_CACHE;
          })
        );
        var seen = {};
        function next(i) {
          if (i >= preferred.length) return Promise.resolve(null);
          var name = preferred[i];
          if (!name || seen[name]) return next(i + 1);
          seen[name] = true;
          return caches
            .open(name)
            .then(function (cache) {
              return cache.match(IDENTITY_URL);
            })
            .then(function (response) {
              if (!response) return next(i + 1);
              return response.json().then(function (data) {
                if (data && (data.device_id || data.login)) return data;
                return next(i + 1);
              });
            })
            .catch(function () {
              return next(i + 1);
            });
        }
        return next(0);
      })
      .catch(function () {
        return null;
      });
  }

  /** Как на загрузочной: cookie → localStorage → identityJson → IDB → Cache. */
  async function resolveDeviceId() {
    var fromCookie = readCookie(DEVICE_COOKIE);
    if (fromCookie.length >= 6) return persistDeviceId(fromCookie);

    var fromLs = readLs(DEVICE_LS);
    if (fromLs.length >= 6) {
      writeDeviceCookie(fromLs);
      return fromLs;
    }

    try {
      var fromJson = JSON.parse(readLs("btca101.identityJson") || "null");
      var idJson = fromJson && String(fromJson.device_id || "").trim();
      if (idJson.length >= 6) return persistDeviceId(idJson);
    } catch (e) { }

    var fromIdb = await readIdentityFromIdb();
    var idIdb = fromIdb && String(fromIdb.device_id || "").trim();
    if (idIdb && idIdb.length >= 6) return persistDeviceId(idIdb);

    var fromCache = await readIdentityFromCaches();
    var idCache = fromCache && String(fromCache.device_id || "").trim();
    if (idCache && idCache.length >= 6) return persistDeviceId(idCache);

    return "";
  }

  async function licenseVerify() {
    var deviceId = await resolveDeviceId();
    if (!deviceId || deviceId.length < 6) {
      return {
        bound: false,
        subscription_active: false,
        session_token: "",
        message: "Запуск приложения на этом устройстве не возможен!",
      };
    }
    try {
      var res = await fetch(LICENSE_API + "/v1/auth/device-session", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          device_id: deviceId,
          platform: "pwa",
          app_version: "10.1",
          version_date: "",
          device_label: "macOS/PWA",
          hardware_hash: "",
        }),
      });
      var data = await res.json().catch(function () {
        return null;
      });
      if (!data || !res.ok) {
        return {
          bound: false,
          subscription_active: false,
          session_token: "",
          message: "Нет связи с сервером лицензий. Проверьте интернет и откройте приложение снова.",
        };
      }
      var token = String(data.session_token || readLs("btca101.sessionToken") || "").trim();
      var active = data.subscription_active !== false && !/подписка не активна/i.test(String(data.message || ""));
      var bound = Boolean(data.ok || data.bound || token);
      if (token) writeLs("btca101.sessionToken", token);
      return {
        bound: bound,
        subscription_active: active,
        session_token: token,
        message: String(data.message || ""),
        version_date: String(data.version_date || ""),
      };
    } catch (e) {
      return {
        bound: false,
        subscription_active: false,
        session_token: "",
        message: "Нет связи с сервером лицензий. Проверьте интернет и откройте приложение снова.",
      };
    }
  }

  var zoomFactor = 1;

  window.bisa = {
    getAppMeta: function () {
      return Promise.resolve({
        appVersion: "10.1",
        versionDate: readLs("btca101.packageReleaseDate") || "11.12.2026",
        productName: "BTCA-macOS 10.1",
      });
    },
    getEmbeddedLicense: function () {
      return Promise.resolve(null);
    },
    getLicenseBootResult: function () {
      return licenseVerify();
    },
    verifyDeviceSession: function () {
      return licenseVerify();
    },
    signalRendererBootReady: function () {
      return Promise.resolve(true);
    },
    getUpdateAvailable: function () {
      return Promise.resolve({ available: false });
    },
    refreshUpdateAvailable: function () {
      return Promise.resolve({ available: false });
    },
    takeReleaseInstallFresh: function () {
      return Promise.resolve(false);
    },
    getBrandingLogo: function () {
      return Promise.resolve(assetUrl("branding/logo3.png"));
    },
    getSharedAssetUrl: function (relPath) {
      return Promise.resolve(assetUrl(relPath));
    },
    getSharedAssetUrls: function (relPaths) {
      var list = Array.isArray(relPaths) ? relPaths : [];
      var out = {};
      list.forEach(function (p) {
        out[p] = assetUrl(p);
      });
      return Promise.resolve(out);
    },
    saveBazaScreenshot: function () {
      return Promise.resolve({ ok: false, message: "Сохранение скриншота в PWA — через меню браузера." });
    },
    listPolezAssets: function () {
      return Promise.resolve([]);
    },
    openAccountLogin: function () {
      window.open(BASE + "mac/?open=login", "_blank", "noopener,noreferrer");
      return Promise.resolve(true);
    },
    openExternal: function (url) {
      window.open(String(url || ""), "_blank", "noopener,noreferrer");
      return Promise.resolve(true);
    },
    getZoomFactor: function () {
      return Promise.resolve(zoomFactor);
    },
    setZoomFactor: function (factor) {
      zoomFactor = Math.max(0.7, Math.min(1.4, Number(factor) || 1));
      try {
        document.documentElement.style.zoom = String(zoomFactor);
      } catch (e) { }
      return Promise.resolve(zoomFactor);
    },
    nudgeZoom: function (deltaSteps) {
      return window.bisa.setZoomFactor(zoomFactor + (Number(deltaSteps) || 0) * 0.05);
    },
    getWindowWidthPercent: function () {
      return Promise.resolve({ percent: 100 });
    },
    nudgeWindowWidthPercent: function () {
      return Promise.resolve({ percent: 100 });
    },
    onWindowRestored: function (handler) {
      if (typeof handler !== "function") return function () { };
      window.addEventListener("focus", handler);
      return function () {
        window.removeEventListener("focus", handler);
      };
    },
    dbCapacity: function () {
      return Promise.resolve({ ok: true, remaining: 999, capacity: 999 });
    },
    dbStats: function () {
      return Promise.resolve({ empty: true, fillText: "пуста", count: 0 });
    },
    dbBazaCombinedStats: function () {
      return Promise.resolve({ empty: true, fillText: "пуста", count: 0 });
    },
    dbDeleteAll: function () {
      return Promise.resolve({ ok: true });
    },
    dbBazaDeleteByExercisePeriod: function () {
      return Promise.resolve({ ok: true, deleted: 0 });
    },
    dbBazaDeleteByPeriod: function () {
      return Promise.resolve({ ok: true, deleted: 0 });
    },
    dbBazaDeleteCurrentByFilters: function () {
      return Promise.resolve({ ok: true, deleted: 0 });
    },
    dbSaveCluster: function () {
      return Promise.resolve({ ok: true });
    },
    dbBazaQuery: function () {
      return Promise.resolve(emptyDbResult());
    },
    dbBazaQueryWithSource: function () {
      return Promise.resolve(emptyDbResult());
    },
    dbBazaExport: function () {
      return Promise.resolve({ ok: false, message: "Экспорт БД в macOS PWA будет подключён следующим шагом." });
    },
    dbBazaImport: function () {
      return Promise.resolve({ ok: false, message: "Импорт БД в macOS PWA будет подключён следующим шагом." });
    },
    dbBazaOverwriteOwn: function () {
      return Promise.resolve({ ok: true });
    },
    dbLoadBazaFileIdentifier: function () {
      return Promise.resolve("");
    },
    dbSaveBazaFileIdentifier: function () {
      return Promise.resolve(true);
    },
    dbClearBazaFileIdentifier: function () {
      return Promise.resolve(true);
    },
    dbLoadBazaImportIdentifier: function () {
      return Promise.resolve("");
    },
    dbHasForeignDatabase: function () {
      return Promise.resolve(false);
    },
    dbClearForeignDatabase: function () {
      return Promise.resolve(true);
    },
  };
})();
