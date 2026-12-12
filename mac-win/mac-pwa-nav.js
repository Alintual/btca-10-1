/**
 * ←/→ — переключение листов (Форма / Упражнения / …) как на Windows после выбора вкладки.
 * На PWA Safari фокус часто уходит с вкладки — слушаем стрелки всегда на экране уровня.
 */
(function () {
  "use strict";
  function isTypingTarget(el) {
    if (!el || !(el instanceof Element)) return false;
    var tag = (el.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select") return true;
    if (el.isContentEditable) return true;
    return Boolean(el.closest("input, textarea, select, [contenteditable='true']"));
  }

  function tabs() {
    return Array.prototype.slice.call(document.querySelectorAll("#headerTabs [data-l2-tab]"));
  }

  function activateKey(key) {
    var btn = document.querySelector('#headerTabs [data-l2-tab="' + key + '"]');
    if (btn instanceof HTMLElement) btn.click();
  }

  document.addEventListener(
    "keydown",
    function (e) {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (isTypingTarget(document.activeElement)) return;
      var level2 = document.getElementById("screen-level2");
      if (!level2 || level2.hidden) return;
      var tabsRoot = document.getElementById("headerTabs");
      if (tabsRoot && tabsRoot.hidden) return;
      var list = tabs();
      if (list.length < 2) return;
      e.preventDefault();
      e.stopPropagation();
      var idx = list.findIndex(function (t) {
        return t.classList.contains("is-active");
      });
      if (idx < 0) idx = 0;
      var next =
        e.key === "ArrowRight"
          ? (idx + 1) % list.length
          : (idx - 1 + list.length) % list.length;
      var key = list[next].getAttribute("data-l2-tab");
      if (key) activateKey(key);
    },
    true
  );
})();
