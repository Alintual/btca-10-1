/**
 * Старт BTCA-macOS: Windows splash → проверка лицензии → Windows UI.
 */
(function () {
  "use strict";
  var BASE = "/btca-10-1/";
  var media = document.getElementById("splash-media");
  var pir = document.getElementById("splash-pir");
  var fallback = document.getElementById("splash-fallback");
  if (media) {
    media.src = BASE + "branding/splash.gif";
    media.onload = function () {
      if (fallback) fallback.style.display = "none";
    };
  }
  if (pir) pir.src = BASE + "branding/pir.png";

  var pct = 0;
  var tick = setInterval(function () {
    pct = Math.min(92, pct + 7 + Math.random() * 5);
    if (window.__btcaSetSplashPct) window.__btcaSetSplashPct(pct);
  }, 180);

  function goApp() {
    clearInterval(tick);
    if (window.__btcaSetSplashPct) window.__btcaSetSplashPct(100);
    setTimeout(function () {
      location.replace("./index.html");
    }, 120);
  }

  function fail(msg) {
    clearInterval(tick);
    var el = document.getElementById("splash-msg");
    if (el) {
      el.hidden = false;
      el.textContent = msg || "Запуск приложения на этом устройстве не возможен!";
      el.style.setProperty("display", "block", "important");
    }
  }

  function boot() {
    var api = window.bisa;
    if (!api || typeof api.getLicenseBootResult !== "function") {
      fail("Мост приложения не загружен.");
      return;
    }
    Promise.resolve(api.getLicenseBootResult())
      .then(function (r) {
        if (r && r.bound !== false && r.subscription_active !== false) {
          goApp();
          return;
        }
        fail((r && r.message) || "Запуск приложения на этом устройстве не возможен!");
      })
      .catch(function () {
        fail("Нет связи с сервером лицензий.");
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
