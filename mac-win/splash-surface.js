"use strict";

(function initSplashPct() {
  const CAP = 100;

  function numEl() {
    return document.getElementById("splash-pct-num");
  }

  window.__btcaSetSplashPct = function setSplashPct(pct) {
    const el = numEl();
    if (!el) return;
    const p = Math.max(0, Math.min(CAP, Number(pct) || 0));
    el.textContent = String(Math.round(p));
  };

  const el = numEl();
  if (el) el.textContent = "0";
})();

document.addEventListener("DOMContentLoaded", () => {
  const b = document.getElementById("splash-min-btn");
  if (b && window.splashCtl) {
    b.addEventListener("click", () => {
      window.splashCtl.minimize();
    });
  }
});
