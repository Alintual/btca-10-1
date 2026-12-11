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

  function readLs(key) {
    try {
      return String(localStorage.getItem(key) || "").trim();
    } catch (e) {
      return "";
    }
  }

  function emptyDbResult() {
    return { rows: [], items: [], ok: true, empty: true };
  }

  async function licenseVerify() {
    var deviceId = readLs("btca101.deviceId");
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
      if (token) {
        try {
          localStorage.setItem("btca101.sessionToken", token);
        } catch (e) { }
      }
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
