/** @typedef {"level1"|"level2"|"about"} Screen */

/** @type {Record<Screen, HTMLElement>} */
const screens = {
  level1: document.getElementById("screen-level1"),
  level2: document.getElementById("screen-level2"),
  about: document.getElementById("screen-about"),
};

/** @type {string} */
let activeL2Pane = "forma";

/**
 * Экран из главного меню (Уровень 1 / 2 / О проекте).
 * Уровни 1 и 2 делят один DOM `#screen-level2`; заглушка `#screen-level1` не используется.
 */
let currentTrainingScreen = /** @type {Screen} */ ("level2");

/** Последний активный тренировочный уровень (для экрана «О проекте» и ключа БД). */
let lastTrainingLevelKey = /** @type {"level1"|"level2"} */ ("level2");

/**
 * Снимки UI по уровням (форма / упражнения / база / полезности), без полей `v` и `screen`.
 * @type {{ level1?: Record<string, unknown>, level2?: Record<string, unknown> } | null}
 */
let uiLevelsByKey = null;

function getAppTrainingLevel() {
  return getDbLevelKey() === "level1" ? 1 : 2;
}

/** Ключ файла БД sql.js (`btca_level1.sqlite` / `btca_level2.sqlite`). */
function getDbLevelKey() {
  if (currentTrainingScreen === "level1") return "level1";
  if (currentTrainingScreen === "level2") return "level2";
  return lastTrainingLevelKey;
}

/** Полоска под системной строкой и смещение шапки: У1 — зелёная, У2 — сиреневая (как рамка кнопки в меню ☰). */
function syncTrainingLevelAccentBar() {
  const bar = document.getElementById("trainingLevelAccentBar");
  const n = getAppTrainingLevel();
  document.body.classList.toggle("is-training-level-1-accent", n === 1);
  document.body.classList.toggle("is-training-level-2-accent", n === 2);
  if (!bar) return;
  if (n === 1 || n === 2) {
    bar.removeAttribute("hidden");
  } else {
    bar.setAttribute("hidden", "");
  }
  bar.setAttribute("aria-hidden", "true");
}

/** Базовый путь JSON «Формы» (список упражнений и т.д.). */
function formaDataDir() {
  return getAppTrainingLevel() === 1 ? "./data/level1" : "./data";
}

/**
 * Ключи рисунков `figN` (`polezCatalog.json`), скрытых на уровне 1 (пункты каталога и карточки; тот же каталог файлов, что у уровня 2).
 * @type {Set<string>}
 */
const POLEZ_LEVEL1_HIDDEN_CATALOG_KEYS = new Set([
  "fig8",
  "fig9",
  "fig10",
  "fig11",
  "fig20",
  "fig21",
]);

/** @type {((key: string) => void) | null} */
let activateL2PaneFn = null;

/**
 * Будущие условия «Записать», завязанные на БД (наличие записей, блокировки, синхронизация и т.д.).
 * Пока данных/правил нет — считаем, что ограничение снято (`true`).
 * @returns {boolean}
 */
function formaSaveDbReady() {
  return true;
}

function setHeaderUi(screen) {
  const center = document.getElementById("headerCenterTitle");
  const tabs = document.getElementById("headerTabs");

  if (center) {
    if (screen === "level2" || screen === "level1" || screen === "about") {
      center.textContent = "Уровень 3 — Продвинутый";
    } else center.textContent = "";
  }

  if (tabs) tabs.hidden = screen !== "level1" && screen !== "level2" && screen !== "about";
}

function closeAppMainMenuFromDom() {
  const appMainMenu = document.getElementById("appMainMenu");
  const mainMenuBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnMainMenu"));
  if (!appMainMenu || !mainMenuBtn) return;
  appMainMenu.classList.remove("is-open");
  mainMenuBtn.setAttribute("aria-expanded", "false");
  appMainMenu.setAttribute("aria-hidden", "true");
  document.body.classList.remove("is-app-main-menu-open");
  if (document.activeElement === mainMenuBtn) mainMenuBtn.blur();
  resetMainMenuStatusHint();
  syncAppPickerBackdrop();
}

/** Закрыть выпадающие списки «Упражнение» / «Раздел» (без «Меню базы» — оно при открытии само их гасит). */
function closeExercisePickerMenusFromDom() {
  /** Снимает capture `pointerdown` у «Формы», иначе меню закрыто через DOM, а слушатель остаётся. */
  /** @type {any} */ (globalThis).btcaCloseFormaExerciseMenu?.();
  for (const menu of document.querySelectorAll(".exercise-menu")) {
    if (!(menu instanceof HTMLElement)) continue;
    if (menu.hidden) continue;
    menu.hidden = true;
    menu.tabIndex = -1;
    menu.classList.remove("is-keyboard-nav");
  }
  for (const btn of document.querySelectorAll('.exercise-picker button.exercise-btn[aria-expanded="true"]')) {
    btn.setAttribute("aria-expanded", "false");
  }
  syncAppPickerBackdrop();
}

/** Кастомные listbox у полей «Упражнение» / «Разделы» (Форма, лист «Упражнения» и т.д.) + «Меню базы». */
function closeAllFieldPickerMenusFromDom() {
  closeExercisePickerMenusFromDom();
  /** @type {any} */ (globalThis).btcaCloseBazaSheetMenu?.();
}

const UI_STATE_STORAGE_KEY = "btca_ui_state_v1";

/** Текст версии (splash / meta); под вкладками листов — оффлайн-подсказка. */
const APP_DISPLAY_VERSION_LABEL = "BTCA-desktop v.10.1 © 2026 Alint's R.lab";
const OFFLINE_STATUS_HINT = "Режим оффлайн доступен...";
const UPDATE_STATUS_HINT = "Есть обновление...";
const ZOOM_STORAGE_KEY = "btca_ui_zoom_v1";
/** Таймер смены жёлтой/зелёной подсказки под «Шрифт». */
let mainMenuStatusHintTimer = /** @type {ReturnType<typeof setTimeout>|null} */ (null);
/** Есть более новая дата пакета на сервере (сравнение с локальной установкой). */
let mainMenuUpdateAvailable = false;

/** Заголовок оверлея «О проекте» — без «© 2026». */
const ABOUT_PROJECT_OVERLAY_HEADING = "Проект BTCA-desktop v.10.1";

const APP_PICKER_BACKDROP_ID = "appPickerBackdrop";

/** @returns {HTMLDivElement} */
function ensureAppPickerBackdropEl() {
  let el = /** @type {HTMLDivElement|null} */ (document.getElementById(APP_PICKER_BACKDROP_ID));
  if (!el) {
    el = document.createElement("div");
    el.id = APP_PICKER_BACKDROP_ID;
    el.className = "app-picker-backdrop";
    el.hidden = true;
    el.setAttribute("aria-hidden", "true");
    const accent = document.getElementById("trainingLevelAccentBar");
    if (accent?.parentNode) accent.parentNode.insertBefore(el, accent.nextSibling);
    else document.body.prepend(el);
    el.addEventListener("click", () => {
      closeAppMainMenuFromDom();
      closeAllFieldPickerMenusFromDom();
      closeNativeDatePickerBackdropsFromDom();
      if (isAboutProjectOverlayOpen) {
        if (currentTrainingScreen === "about") showScreen(/** @type {Screen} */(lastTrainingLevelKey));
        else closeAboutProjectOverlay();
      }
      closeSheetInfoOverlay();
      try {
        /** @type {any} */ (globalThis).btcaClosePolezDescription?.({ reopenCatalog: true });
      } catch {
        /* ignore */
      }
    });
  }
  return el;
}

function isAnyCustomPickerMenuOpen() {
  if (document.getElementById("appMainMenu")?.classList.contains("is-open")) return true;
  if (document.querySelector(".baza-sheet-menu.is-open")) return true;
  for (const menu of document.querySelectorAll(".exercise-menu")) {
    if (menu instanceof HTMLElement && !menu.hidden) return true;
  }
  return false;
}

function isSheetInfoOverlayOpen() {
  const root = document.getElementById("sheetInfoRoot");
  return Boolean(root && !root.hidden);
}

function isPolezDescOverlayOpen() {
  const ov = document.getElementById("polezDescOverlay");
  return Boolean(ov && ov.getAttribute("aria-hidden") === "false");
}

function isAboutOverlayDomOpen() {
  const ov = document.getElementById("aboutProjectOverlay");
  return Boolean(ov && ov.getAttribute("aria-hidden") === "false");
}

function isAnyAppPickerOverlayOpen() {
  if (document.body.classList.contains("is-native-date-picker-open")) return true;
  if (isAboutOverlayDomOpen()) return true;
  if (isSheetInfoOverlayOpen()) return true;
  if (isPolezDescOverlayOpen()) return true;
  return isAnyCustomPickerMenuOpen();
}

/** Низ шапки активного листа (включая полосу-градиент) — верх затемнения строго ниже. */
function getActiveSheetToolbarBottomPx() {
  const level2 = document.getElementById("screen-level2");
  if (!(level2 instanceof HTMLElement) || level2.hidden) return 0;
  const pane = /** @type {HTMLElement|null} */ (
    level2.querySelector(".l2-pane[data-l2-pane]:not([hidden])")
  );
  if (!(pane instanceof HTMLElement)) return 0;
  const toolbar = pane.querySelector(".sheet-toolbar");
  if (!(toolbar instanceof HTMLElement)) return 0;
  const bottom = toolbar.getBoundingClientRect().bottom;
  /* ceil + 1px: нижняя граница/градиент шапки не попадаёт под затемнение (субпиксели). */
  return Number.isFinite(bottom) && bottom > 0 ? Math.ceil(bottom) + 1 : 0;
}

/** Затемнение только ниже шапки листа; нижняя граница шапки (градиент) не затемняется. */
function syncAppPickerBackdropLayout() {
  const el = document.getElementById(APP_PICKER_BACKDROP_ID);
  if (!(el instanceof HTMLElement) || el.hidden) {
    if (el instanceof HTMLElement) el.style.top = "";
    return;
  }
  const topPx = getActiveSheetToolbarBottomPx();
  el.style.top = topPx > 0 ? `${topPx}px` : "";
}

function syncAppPickerBackdrop() {
  const el = ensureAppPickerBackdropEl();
  const open = isAnyAppPickerOverlayOpen();
  el.hidden = !open;
  el.setAttribute("aria-hidden", open ? "false" : "true");
  document.body.classList.toggle("is-app-picker-backdrop-open", open);
  if (open) syncAppPickerBackdropLayout();
  else el.style.top = "";
}

window.addEventListener(
  "resize",
  () => {
    if (document.body.classList.contains("is-app-picker-backdrop-open")) {
      syncAppPickerBackdropLayout();
    }
  },
  { passive: true },
);

function closeNativeDatePickerBackdropsFromDom() {
  document.body.classList.remove("is-native-date-picker-open");
  for (const inp of document.querySelectorAll(
    "input.forma-date-native[type='date'], #bazaPeriodFrom, #bazaPeriodTo",
  )) {
    if (inp instanceof HTMLInputElement && document.activeElement === inp) inp.blur();
  }
  syncAppPickerBackdrop();
}

/** Нативный календарь `<input type="date">` (Форма, фильтры «База»). */
const FORMA_EXERCISE_MENU_FLOAT_CLASS = "is-forma-exercise-menu-floating";

/** Вынести listbox «Упражнение» на «Форме» в fixed-слой — иначе его перекрывают строки таблицы и режет .sheet-scroll. */
function positionFormaExerciseMenu(/** @type {HTMLElement} */ menu, /** @type {HTMLElement} */ btn) {
  const r = btn.getBoundingClientRect();
  menu.style.position = "fixed";
  menu.style.left = `${Math.round(r.left)}px`;
  menu.style.top = `${Math.round(r.bottom + 6)}px`;
  menu.style.width = `${Math.round(Math.max(0, r.width))}px`;
  menu.style.right = "auto";
  menu.style.maxHeight = `${Math.min(360, Math.max(120, window.innerHeight - r.bottom - 16))}px`;
  menu.style.zIndex = "250000";
}

function floatFormaExerciseMenu(
  /** @type {HTMLElement} */ menu,
  /** @type {HTMLElement} */ btn,
  /** @type {HTMLElement} */ pickerHost,
) {
  menu.classList.add(FORMA_EXERCISE_MENU_FLOAT_CLASS);
  document.body.appendChild(menu);
  positionFormaExerciseMenu(menu, btn);
  /** @type {any} */ (menu).btcaFormaPickerHost = pickerHost;
}

function dockFormaExerciseMenu(/** @type {HTMLElement} */ menu) {
  menu.classList.remove(FORMA_EXERCISE_MENU_FLOAT_CLASS);
  menu.style.position = "";
  menu.style.left = "";
  menu.style.top = "";
  menu.style.width = "";
  menu.style.right = "";
  menu.style.maxHeight = "";
  menu.style.zIndex = "";
  const pickerHost = /** @type {any} */ (menu).btcaFormaPickerHost;
  if (pickerHost instanceof HTMLElement && menu.parentNode !== pickerHost) {
    pickerHost.appendChild(menu);
  }
  /** @type {any} */ (menu).btcaFormaPickerHost = null;
}

function wireNativeDatePickerBackdrop(/** @type {HTMLInputElement} */ dateEl) {
  const show = () => {
    document.body.classList.add("is-native-date-picker-open");
    syncAppPickerBackdrop();
  };
  const hide = () => {
    document.body.classList.remove("is-native-date-picker-open");
    syncAppPickerBackdrop();
  };
  dateEl.addEventListener("focus", show);
  dateEl.addEventListener("blur", hide);
  dateEl.addEventListener("change", hide);
}

/** Текст окна «О проекте» (основной блок — `#aboutProjectBody`, блок после «*****» — `#aboutProjectPost`). Источник: Project_desktop_10.docx. */
const ABOUT_PROJECT_BODY_MAIN_TEXT =
  "Приложение проекта разработано для локальной установки на ПК или ноутбуке с операционной системой Windows и рассчитано для обучения и тренировки учеников по Системе тренировок БТКА с уровнем подготовки «Уровень 3 — Продвинутый» (Комплект 2 комплекса БТКА).";

const ABOUT_PROJECT_BODY_POST_TEXT =
  "*****\n" +
  "БТКА (Бильярдный Тренировочный Комплекс Абриколь) — это учебно-тренировочный программный комплекс, предназначенный для комплексного обучения игре на русском бильярде, выработки и закрепления практических навыков ведения бильярдной игры в Пирамиду, как самостоятельно, так и с тренером, с применением современных методик и технологий.\n" +
  "Тренировочный комплекс БТКА в сочетании с уникальной Методологией обучения составляют общую Систему тренировок БТКА школы русского бильярда «Абриколь» г. Красноярск.\n" +
  "Методика обучения https://cloud.mail.ru/public/sujN/mpE8mr6aW (pdf).\n" +
  "*****\n" +
  "В состав проекта входит Приложение — BTCA-Windows 10.1 (дистрибутив .exe).\n" +
  "\n" +
  "Приложение устанавливается через web-страницу Загрузчик БТКА 10.1 https://clc.li/btca-10-1 при условии регистрации персонального аккаунта и активации подписки.\n" +
  "Для регистрации аккаунта требуется: 1. Логин. 2. Пароль. 3. E-mail – по желанию.\n" +
  "Стандартные условия подписки: Срок — от 1 года. Количество устройств — 6. Стоимость — по согласованию.\n" +
  "*** Служба поддержки проекта — interual@gmail.com.\n" +
  "\n" +
  "Ссылка для загрузки и установки Приложения является персональной и привязывается к аккаунту и конкретному устройству!\n" +
  "Для работы Приложения требуется сеть Интернет (режим онлайн) ТОЛЬКО при загрузке, установке/переустановке, после перезапуска Приложения. В режиме работы с Интернет происходит верификация: аккаунта, самого устройства и активность подписки. Во всех других случаях Приложение полностью функционально в режиме работы оффлайн.\n" +
  "*** Режимы работы онлайн/оффлайн переключаются автоматически.\n" +
  "\n" +
  "Приложение:\n" +
  "•  Содержит специфический (соответствующий уровню подготовки) набор упражнений, задач и тестов (в графическом виде), ранжированных по принципу - \"от простого к сложному\", и сгруппированных в тематические разделы по видам тренировок;\n" +
  "•  Включает необходимые инструкции, методическую и справочную информацию;\n" +
  "•  Обеспечивает возможность ввода, хранения и обработки результатов прогресса выполнения учеником практических заданий для последующего статистического анализа с использованием локальной Базы данных;\n" +
  "•  Имеет весь необходимый функционал и автоматизацию, а также интуитивно-понятный интерфейс, что способствует осуществлению полноценного, эффективного тренировочного процесса в комфортных условиях.\n" +
  "\n" +
  "*** При клике по иконке открывается полное описание функционала.\n" +
  "\n" +
  "Основные характеристики версии 10.1 «Уровень 3 — Продвинутый»:\n" +
  "Упражнений – более 150, Задач – более 700, Полезности – интеллектуальная поисковая система по Базе знаний школы: 14 основополагающих документов, 114 рисунков и видео и более 370 тематических материалов.\n" +
  "\n" +
  "Copyright © Юрий Алинт (Андрей Юрьев) 2026";

/** @param {Event} e */
function aboutProjectEventTargetEl(e) {
  const t = e.target;
  if (t instanceof Element) return t;
  if (t && /** @type {Node} */ (t).parentElement instanceof Element) return /** @type {Node} */ (t).parentElement;
  return null;
}

/** @param {string} text */
function formatAboutProjectHtml(text) {
  let s = escapeHtml(text);
  s = s.replace(
    /Методика обучения\s+(https:\/\/[^\s<]+)/g,
    `<a href="$1" title="$1" target="_blank" rel="noopener noreferrer">Методика обучения</a>`,
  );
  s = s.replace(
    /Загрузчик БТКА 10\.1\s+(https:\/\/[^\s<]+)/g,
    `<a href="$1" title="$1" target="_blank" rel="noopener noreferrer">Загрузчик БТКА 10.1</a>`,
  );
  s = s.replace(
    /Бильярдный Тренировочный Комплекс Абриколь\s+(https:\/\/[^\s<]+)/g,
    `<a href="$1" title="$1" target="_blank" rel="noopener noreferrer">Бильярдный Тренировочный Комплекс Абриколь</a>`,
  );
  s = s.replace(/\*([^*\n]+)\*/g, "<strong>$1</strong>");
  return s.replace(/\n/g, "<br>");
}

/** Окно «О проекте» (оверлей поверх листа уровня). */
let isAboutProjectOverlayOpen = false;

/** @returns {Screen} */
function getPersistedScreenName() {
  return currentTrainingScreen;
}

/** @returns {Record<string, unknown>} */
function collectLevelPaneState() {
  /** @type {Record<string, string>} */
  const taskOk = {};
  for (const inp of document.querySelectorAll('#resultsBody tr[data-task] input[data-role="ok"]')) {
    if (!(inp instanceof HTMLInputElement)) continue;
    const tr = inp.closest("tr[data-task]");
    const t = tr?.getAttribute("data-task");
    if (!t) continue;
    /* Сохраняем и неактивные строки: значение остаётся в DOM до смены упражнения. */
    taskOk[t] = String(inp.value ?? "");
  }

  const date = /** @type {HTMLInputElement|null} */ (document.getElementById("trainingDate"));
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const navScroll = document.getElementById("navCardsScroll");
  /** @type {any} */
  const g = globalThis;

  return {
    l2Tab: activeL2Pane,
    trainingDate: date?.value ?? "",
    exerciseValue: sel?.value ?? "",
    taskOk,
    nav: typeof g.btcaGetNavPickerState === "function" ? g.btcaGetNavPickerState() : { sectionKey: "all", exerciseKey: "all" },
    navScrollTop: navScroll instanceof HTMLElement ? navScroll.scrollTop : 0,
    baza:
      typeof g.btcaGetBazaState === "function"
        ? g.btcaGetBazaState()
        : {
          exerciseValue: "",
          taskKey: "all",
          periodFrom: /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodFrom"))?.value ?? "",
          periodTo: /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodTo"))?.value ?? "",
        },
    polez: typeof g.btcaGetPolezState === "function" ? g.btcaGetPolezState() : { catalogKey: "all", scrollTop: 0 },
  };
}

function saveCurrentLevelPaneToCache() {
  if (currentTrainingScreen !== "level1" && currentTrainingScreen !== "level2") return;
  const k = /** @type {"level1"|"level2"} */ (currentTrainingScreen === "level1" ? "level1" : "level2");
  if (!uiLevelsByKey || typeof uiLevelsByKey !== "object") uiLevelsByKey = {};
  uiLevelsByKey[k] = collectLevelPaneState();
}

/** @returns {Record<string, unknown>} */
function collectUiState() {
  const key =
    currentTrainingScreen === "level1"
      ? "level1"
      : currentTrainingScreen === "level2"
        ? "level2"
        : lastTrainingLevelKey;
  const levels = {
    level1:
      uiLevelsByKey?.level1 && typeof uiLevelsByKey.level1 === "object"
        ? { .../** @type {Record<string, unknown>} */ (uiLevelsByKey.level1) }
        : {},
    level2:
      uiLevelsByKey?.level2 && typeof uiLevelsByKey.level2 === "object"
        ? { .../** @type {Record<string, unknown>} */ (uiLevelsByKey.level2) }
        : {},
  };
  levels[key] = collectLevelPaneState();
  uiLevelsByKey = levels;
  return {
    v: 2,
    screen: getPersistedScreenName(),
    lastTrainingLevelKey,
    levels,
  };
}

let uiStatePersistTimer = 0;

function schedulePersistUiState() {
  if (uiStatePersistTimer) window.clearTimeout(uiStatePersistTimer);
  uiStatePersistTimer = window.setTimeout(() => {
    uiStatePersistTimer = 0;
    try {
      localStorage.setItem(UI_STATE_STORAGE_KEY, JSON.stringify(collectUiState()));
    } catch {
      /* ignore */
    }
  }, 400);
}

function flushPersistUiState() {
  if (uiStatePersistTimer) window.clearTimeout(uiStatePersistTimer);
  uiStatePersistTimer = 0;
  try {
    localStorage.setItem(UI_STATE_STORAGE_KEY, JSON.stringify(collectUiState()));
  } catch {
    /* ignore */
  }
}

/** @param {unknown} raw */
function normalizePersistedScreen(raw) {
  const s = typeof raw === "string" ? raw : "";
  if (s === "level2" || s === "about") return /** @type {Screen} */ (s);
  if (s === "level1") return "level2";
  return "level2";
}

/** @param {Record<string, unknown>} o */
function v1RootToPaneState(o) {
  /** @type {Record<string, string>} */
  const taskOk = {};
  const tasks = o.taskOk;
  if (tasks && typeof tasks === "object") {
    for (const [taskStr, val] of Object.entries(/** @type {Record<string, unknown>} */(tasks))) {
      taskOk[taskStr] = val == null ? "" : String(val);
    }
  }
  return {
    l2Tab: o.l2Tab,
    trainingDate: o.trainingDate,
    exerciseValue: o.exerciseValue,
    taskOk,
    nav: o.nav,
    navScrollTop: o.navScrollTop,
    baza: o.baza,
    polez: o.polez,
  };
}

/**
 * Восстановить вкладки/форму/лист «Упражнения»/базу/полезности из снимка одного уровня.
 * @param {unknown} paneRaw
 */
async function applyLevelPaneState(paneRaw) {
  if (!paneRaw || typeof paneRaw !== "object") return;
  const o = /** @type {Record<string, unknown>} */ (paneRaw);

  const date = /** @type {HTMLInputElement|null} */ (document.getElementById("trainingDate"));
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const preferred = getPreferredFormaExerciseInitial();

  if (date && typeof o.trainingDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.trainingDate)) {
    date.value = o.trainingDate;
  } else if (date) {
    date.value = isoLocalDate(new Date());
  }
  syncTrainingDateFaceText();

  const ex = o.exerciseValue;
  if (sel && typeof ex === "string" && [...sel.options].some((opt) => opt.value === ex)) {
    sel.value = ex;
  } else if (sel && [...sel.options].some((opt) => opt.value === preferred)) {
    sel.value = preferred;
  }

  const tabRaw = o.l2Tab;
  const tab =
    typeof tabRaw === "string" && ["forma", "baza", "nav", "polez"].includes(tabRaw) ? tabRaw : "nav";
  activateL2PaneFn?.(tab);

  syncFormaExercisePickerFromSelect();
  const b5 = b5FromSelectValue(sel?.value ?? preferred);
  applyExerciseToTable(b5, { skipExerciseImage: true });

  const tasks = o.taskOk;
  if (tasks && typeof tasks === "object") {
    for (const [taskStr, val] of Object.entries(/** @type {Record<string, unknown>} */(tasks))) {
      const inp = document.querySelector(`#resultsBody tr[data-task="${taskStr}"] input[data-role="ok"]`);
      if (!(inp instanceof HTMLInputElement)) continue;
      inp.value = val == null ? "" : String(val);
    }
  }

  await setExerciseImage(b5);
  showStatusExerciseActive();
  showNavStatusExerciseActive();
  /** @type {any} */ (globalThis).btcaSyncNavFromFormSelect?.();

  const nav = o.nav;
  if (nav && typeof nav === "object" && typeof /** @type {any} */ (globalThis).btcaApplyNavPickerState === "function") {
    /** @type {any} */ (globalThis).btcaApplyNavPickerState(nav);
  }

  const nScroll = o.navScrollTop;
  const navEl = document.getElementById("navCardsScroll");
  if (navEl instanceof HTMLElement && typeof nScroll === "number" && Number.isFinite(nScroll)) {
    requestAnimationFrame(() => {
      navEl.scrollTop = nScroll;
    });
  }

  const bazaSt = o.baza;
  const legacyBazaNav = o.bazaNav;
  const applyBaza = /** @type {any} */ (globalThis).btcaApplyBazaState;
  if (typeof applyBaza === "function") {
    if (bazaSt && typeof bazaSt === "object") {
      applyBaza(bazaSt);
    } else if (legacyBazaNav && typeof legacyBazaNav === "object") {
      const n = /** @type {Record<string, unknown>} */ (legacyBazaNav);
      const ek = typeof n.exerciseKey === "string" ? n.exerciseKey : "all";
      const formaSel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
      const fv = formaSel?.value ?? "";
      applyBaza({
        exerciseValue: ek !== "all" ? ek : fv,
        taskKey: "all",
      });
    }
  }
  /** После восстановления полей «Базы» — обязательный пересчёт/перерендер. */
  /** @type {any} */ (globalThis).btcaRefreshBaza?.();
  const polez = o.polez;
  if (polez && typeof polez === "object" && typeof /** @type {any} */ (globalThis).btcaApplyPolezState === "function") {
    /** @type {any} */ (globalThis).btcaApplyPolezState(polez);
  }

  refreshDerivedUi();
}

/**
 * @param {unknown} saved
 */
async function applyPersistedSession(saved) {
  if (!saved || typeof saved !== "object") return;
  const o = /** @type {Record<string, unknown>} */ (saved);

  if (o.v === 2 && o.levels && typeof o.levels === "object") {
    const lv = /** @type {Record<string, unknown>} */ (o.levels);
    uiLevelsByKey = {};
    if (lv.level1 && typeof lv.level1 === "object") {
      uiLevelsByKey.level1 = { .../** @type {Record<string, unknown>} */ (lv.level1) };
    }
    if (lv.level2 && typeof lv.level2 === "object") {
      uiLevelsByKey.level2 = { .../** @type {Record<string, unknown>} */ (lv.level2) };
    }
    const lk = o.lastTrainingLevelKey;
    if (lk === "level1" || lk === "level2") lastTrainingLevelKey = lk;
    const pane = uiLevelsByKey[getDbLevelKey()];
    await applyLevelPaneState(pane && typeof pane === "object" ? pane : {});
    return;
  }

  if (o.v === 1) {
    if (!uiLevelsByKey || typeof uiLevelsByKey !== "object") uiLevelsByKey = {};
    const mk =
      typeof o.screen === "string" && o.screen === "level1"
        ? /** @type {"level1"|"level2"} */ ("level1")
        : /** @type {"level1"|"level2"} */ ("level2");
    lastTrainingLevelKey = mk;
    uiLevelsByKey[mk] = v1RootToPaneState(o);
    const pane = uiLevelsByKey[getDbLevelKey()];
    await applyLevelPaneState(
      pane && typeof pane === "object" ? pane : /** @type {Record<string, unknown>} */ (uiLevelsByKey[mk] ?? {}),
    );
  }
}

/** @param {Screen} name */
function showScreen(name) {
  closeAppMainMenuFromDom();
  /** @type {any} */ (globalThis).btcaCloseBazaSheetMenu?.();

  if (name === "level1") name = /** @type {Screen} */ ("level2");

  const prevLevel = getAppTrainingLevel();
  const prevScreen = currentTrainingScreen;
  const incomingIsTraining = name === "level1" || name === "level2";
  const incomingLevelNum = name === "level1" ? 1 : name === "level2" ? 2 : null;

  if (
    incomingIsTraining &&
    incomingLevelNum != null &&
    (prevScreen === "level1" || prevScreen === "level2") &&
    prevLevel !== incomingLevelNum
  ) {
    saveCurrentLevelPaneToCache();
  }

  currentTrainingScreen = name;
  if (incomingIsTraining && incomingLevelNum != null) {
    lastTrainingLevelKey = incomingLevelNum === 1 ? "level1" : "level2";
  }

  const elAbout = screens.about;
  const elL1Stub = screens.level1;
  const elL2 = screens.level2;

  if (name === "about") {
    if (elAbout) elAbout.hidden = true;
    if (elL1Stub) elL1Stub.hidden = true;
    if (elL2) elL2.hidden = false;
    openAboutProjectOverlay();
  } else {
    closeAboutProjectOverlay();
    if (elAbout) elAbout.hidden = true;
    if (elL1Stub) elL1Stub.hidden = true;
    if (elL2) elL2.hidden = false;
  }

  setHeaderUi(name);
  void applyHeaderTrainingLogo();

  const levelSwitched =
    incomingIsTraining && incomingLevelNum != null && prevLevel !== incomingLevelNum;
  if (levelSwitched) {
    void (async () => {
      if (typeof BtcaBazaDesktop !== "undefined") {
        await BtcaBazaDesktop.reloadFileIdentifierForCurrentLevel();
      }
      await buildExerciseSelect();
      syncNavTrainingLevelChrome();
      await /** @type {any} */ (globalThis).btcaRemountNavExerciseCards?.();
      const pane = uiLevelsByKey?.[getDbLevelKey()];
      if (pane && typeof pane === "object") {
        await applyLevelPaneState(pane);
      } else {
        syncFormaExercisePickerFromSelect();
        const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
        const b5 = b5FromSelectValue(sel?.value ?? "");
        applyExerciseToTable(b5);
        await setExerciseImage(b5);
      }
      void updateFormaDbFillIndicator();
      void updateBazaHeaderDbIndicator();
      /** @type {any} */ (globalThis).btcaRefreshBaza?.();
      syncPolezCardsForTrainingLevel();
      /** @type {any} */ (globalThis).btcaRefreshPolezCatalogForTrainingLevel?.();
      refreshDerivedUi();
      void hydrateFormaNote();
      schedulePersistUiState();
    })();
  } else if (name === "level1" || name === "level2") {
    syncNavTrainingLevelChrome();
    syncPolezCardsForTrainingLevel();
    /** @type {any} */ (globalThis).btcaRefreshPolezCatalogForTrainingLevel?.();
  }

  syncTrainingLevelAccentBar();

  schedulePersistUiState();
}

function syncNavTrainingLevelChrome() {
  const sectionFilter = document.getElementById("navSectionFilter");
  if (sectionFilter instanceof HTMLElement) {
    const hide = getAppTrainingLevel() === 1;
    sectionFilter.style.display = hide ? "none" : "";
    sectionFilter.toggleAttribute("aria-hidden", hide);
  }
}

function syncPolezCardsForTrainingLevel() {
  const hideL1 = POLEZ_LEVEL1_HIDDEN_CATALOG_KEYS;
  for (const el of document.querySelectorAll("[data-btca-polez-key]")) {
    if (!(el instanceof HTMLElement)) continue;
    const k = el.dataset.btcaPolezKey ?? "";
    const hide = getAppTrainingLevel() === 1 && hideL1.has(k);
    el.classList.toggle("polez-card--level-hidden", hide);
  }
}

function isoLocalDate(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** Отображение на кнопке «Дата»: дд-мм-гггг. Возвращает `null`, если строка не ISO `гггг-мм-дд`. */
function formatIsoDateAsDdMmYyyy(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
  if (!m) return null;
  const yyyy = m[1];
  const mm = m[2];
  const dd = m[3];
  return `${dd}-${mm}-${yyyy}`;
}

/** Ось X диаграммы «База»: «5 янв» — число без ведущего нуля, месяц тремя буквами, без года. */
function formatIsoDateForDiagramAxis(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
  if (!m) return null;
  const day = String(Number(m[3]));
  const monthNum = Number(m[2]);
  const mon3 = [
    "янв",
    "фев",
    "мар",
    "апр",
    "май",
    "июн",
    "июл",
    "авг",
    "сен",
    "окт",
    "ноя",
    "дек",
  ];
  if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) return null;
  return `${day} ${mon3[monthNum - 1]}`;
}

/** @param {unknown} s */
function escapeHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/** Текст на видимой кнопке «Дата» (нативный input скрыт под ней — иначе в shadow остаётся синее выделение). */
function syncTrainingDateFaceText() {
  const inp = /** @type {HTMLInputElement|null} */ (document.getElementById("trainingDate"));
  const faceEl = document.getElementById("trainingDateFace");
  if (!inp || !(faceEl instanceof HTMLElement)) return;
  const v = (inp.value || "").trim();
  if (!v.length) {
    faceEl.textContent = "—";
    faceEl.setAttribute("aria-label", "Дата тренировки, открыть календарь");
    return;
  }
  const shown = formatIsoDateAsDdMmYyyy(v);
  faceEl.textContent = shown ?? v;
  faceEl.setAttribute(
    "aria-label",
    shown ? `Дата тренировки ${shown}, открыть календарь` : "Дата тренировки, открыть календарь",
  );
}

/** Видимая кнопка + скрытый `input[type=date]` в шапке «База» (как «Дата» на «Форме»). */
function syncBazaToolbarDateFace(inpId, faceId, ariaBase) {
  const inp = /** @type {HTMLInputElement|null} */ (document.getElementById(inpId));
  const faceEl = document.getElementById(faceId);
  if (!inp || !(faceEl instanceof HTMLElement)) return;
  const v = (inp.value || "").trim();
  if (!v.length) {
    faceEl.textContent = "—";
    faceEl.setAttribute("aria-label", `${ariaBase}, открыть календарь`);
    return;
  }
  const shown = formatIsoDateAsDdMmYyyy(v);
  faceEl.textContent = shown ?? v;
  faceEl.setAttribute(
    "aria-label",
    shown ? `${ariaBase} ${shown}, открыть календарь` : `${ariaBase}, открыть календарь`,
  );
}

function wireBazaPeriodDates() {
  const pairs = [
    { inp: "bazaPeriodFrom", face: "bazaPeriodFromFace", aria: "Дата начала периода" },
    { inp: "bazaPeriodTo", face: "bazaPeriodToFace", aria: "Дата окончания периода" },
  ];
  for (const { inp, face, aria } of pairs) {
    const dateEl = /** @type {HTMLInputElement|null} */ (document.getElementById(inp));
    const faceEl = document.getElementById(face);
    if (!dateEl || !(faceEl instanceof HTMLElement)) continue;

    dateEl.addEventListener("keydown", (e) => {
      if (e.key === "Tab" || e.key === "Shift") return;
      if (e.key.startsWith("Arrow")) return;
      if (e.key === "Enter" || e.key === " ") return;
      if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) return;
      e.preventDefault();
    });
    dateEl.addEventListener("paste", (e) => e.preventDefault());

    const openDatePickerFromUserGesture = () => {
      dateEl.focus();
      try {
        if (typeof dateEl.showPicker === "function") dateEl.showPicker();
      } catch {
        /* ignore */
      }
    };

    faceEl.addEventListener("click", () => {
      openDatePickerFromUserGesture();
    });
    faceEl.addEventListener("keydown", (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        openDatePickerFromUserGesture();
      }
    });

    dateEl.addEventListener("change", () => {
      syncBazaToolbarDateFace(inp, face, aria);
      schedulePersistUiState();
    });
    wireNativeDatePickerBackdrop(dateEl);
  }

  syncBazaToolbarDateFace("bazaPeriodFrom", "bazaPeriodFromFace", "Дата начала периода");
  syncBazaToolbarDateFace("bazaPeriodTo", "bazaPeriodToFace", "Дата окончания периода");
}

/** Первая строка меню базы — по её ширине задаётся ширина панели (+ padding в sync). */
const BAZA_SHEET_MENU_FIRST_LINE = "🔵 Удалить данные по Упражнению";

/** Подсказка для пункта «Удалить данные по Упражнению» (в т.ч. при неактивном состоянии «Упражнение = Все»). */
const BAZA_MENU_DELETE_BY_EXERCISE_HINT =
  "Удаляются все данные по выбранным в фильтрах конкретному Упражнению за Период";

const BAZA_MENU_DELETE_BY_PERIOD_HINT = "Удаляются все данные за Период";

const BAZA_MENU_SHARE_HINT = "Сохранение диаграммы по Упражнению в файл PNG на Рабочий стол";

/** Ширина итогового PNG (px). */
const BAZA_SCREENSHOT_OUT_WIDTH_PX = 800;

/** Масштаб html2canvas: на HiDPI чуть выше 1 для чёткости, верхняя граница — чтобы не раздувать файл. */
function getBazaScreenshotCaptureScale() {
  const dpr = typeof window.devicePixelRatio === "number" && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  return Math.min(1.75, Math.max(1, dpr));
}

/**
 * @param {HTMLElement[]} segments
 * @param {number} targetW
 */
async function stitchBazaScreenshotSegments(segments, targetW) {
  const h2c = /** @type {any} */ (globalThis).html2canvas;
  if (typeof h2c !== "function") throw new Error("html2canvas");
  const captureScale = getBazaScreenshotCaptureScale();
  const bg = "#0b1220";
  /** @type {HTMLCanvasElement[]} */
  const strips = [];
  const tw = Math.max(1, targetW);
  for (const el of segments) {
    if (!(el instanceof HTMLElement)) continue;
    /** @type {Record<string, unknown>} */
    const opts = {
      backgroundColor: bg,
      scale: captureScale,
      useCORS: true,
      logging: false,
      allowTaint: true,
    };
    if (el.classList.contains("baza-period-results-wrap")) {
      Object.assign(opts, {
        height: el.scrollHeight,
        width: el.scrollWidth,
        onclone: /** @param {Document} doc */ (doc) => {
          const w = doc.querySelector(".baza-period-results-wrap");
          if (w instanceof HTMLElement) {
            w.style.maxHeight = "none";
            w.style.overflow = "visible";
            w.style.height = "auto";
          }
        },
      });
    }
    const c = await h2c(el, opts);
    const nh = Math.max(1, Math.round(c.height * (tw / Math.max(c.width, 1))));
    const strip = document.createElement("canvas");
    strip.width = tw;
    strip.height = nh;
    const sctx = strip.getContext("2d");
    if (!sctx) continue;
    sctx.imageSmoothingEnabled = true;
    sctx.imageSmoothingQuality = "high";
    sctx.drawImage(c, 0, 0, c.width, c.height, 0, 0, tw, nh);
    strips.push(strip);
  }
  const totalH = strips.reduce((sum, s) => sum + s.height, 0);
  const out = document.createElement("canvas");
  out.width = tw;
  out.height = totalH;
  const ctx = out.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, out.width, out.height);
  let y = 0;
  for (const s of strips) {
    ctx.drawImage(s, 0, y);
    y += s.height;
  }
  return out;
}

/** ISO `YYYY-MM-DD` → `дд.мм.гггг` */
function formatBazaFileDateLabel(iso) {
  const s = String(iso ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return "--";
  return `${m[3]}.${m[2]}.${m[1]}`;
}

/** ISO `YYYY-MM-DD` → `ddmmyyyy` (без разделителей). */
function formatBazaFileDateDdMmYyyy(iso) {
  const s = String(iso ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return "--------";
  return `${m[3]}${m[2]}${m[1]}`;
}

/** `{userId}{L}8.1` → `{userId}{L}81` для имён файлов меню «База». */
function systemIdToFilePrefix(systemId) {
  const id = String(systemId ?? "").trim() || "user18.1";
  return id.replace(/8\.1$/i, "81");
}

/** Наибольшая дата из фильтров «Период» (ISO `YYYY-MM-DD`). */
function maxBazaPeriodIso(fromIso, toIso) {
  const isoRe = /^\d{4}-\d{2}-\d{2}$/;
  const from = isoRe.test(String(fromIso ?? "").trim()) ? String(fromIso).trim() : "";
  const to = isoRe.test(String(toIso ?? "").trim()) ? String(toIso).trim() : "";
  if (from && to) return from > to ? from : to;
  if (to) return to;
  if (from) return from;
  return isoLocalDate(new Date());
}

/** `{id}{L}81_upr{N}_ddmmyyyy.png` — дата = максимум периода на графике. */
function buildBazaScreenshotFileName(systemId, exerciseVal, fromIso, toIso) {
  const prefix = systemIdToFilePrefix(systemId);
  const n = String(exerciseVal ?? "x").replace(/[\\/:*?"<>|]+/g, "_");
  const date = formatBazaFileDateDdMmYyyy(maxBazaPeriodIso(fromIso, toIso));
  return `${prefix}_upr${n}_${date}.png`;
}

function setBazaScreenshotFreeze(/** @type {boolean} */ on) {
  const el = document.getElementById("bazaScreenshotFreeze");
  if (!(el instanceof HTMLElement)) return;
  el.hidden = !on;
  el.setAttribute("aria-hidden", on ? "false" : "true");
  document.body.classList.toggle("is-baza-screenshot-freeze", on);
}

/** У1/У2: только лёгкое затемнение (.app-picker-backdrop), без freeze и размытия. */
function setBazaScreenshotCaptureOverlay(/** @type {boolean} */ on) {
  setBazaScreenshotFreeze(false);
  const el = ensureAppPickerBackdropEl();
  el.hidden = !on;
  el.setAttribute("aria-hidden", on ? "false" : "true");
  document.body.classList.toggle("is-app-picker-backdrop-open", on);
  if (on) syncAppPickerBackdropLayout();
  else el.style.top = "";
}

/** Один PNG: хедер листа «База» + диаграмма, 800 px; файл в «BTCA 8.1» на Рабочем столе. */
async function runBazaScreenshotExport(systemId) {
  if (typeof /** @type {any} */ (globalThis).html2canvas !== "function") {
    return { ok: false, error: "missing_capture" };
  }

  const toolbar = document.getElementById("bazaSheetToolbar");
  const diagram = document.getElementById("bazaDiagramPanel");
  if (!(toolbar instanceof HTMLElement) || !(diagram instanceof HTMLElement)) {
    return { ok: false, error: "missing_capture" };
  }

  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
  const ex = String(sel?.value ?? "");
  if (!sel || ex === "" || ex === "all") {
    return { ok: false, error: "need_exercise" };
  }

  const fromInp = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodFrom"));
  const toInp = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodTo"));
  const fromIso = String(fromInp?.value ?? "").trim();
  const toIso = String(toInp?.value ?? "").trim();
  const queryEx =
    ex === /** @type {any} */ (globalThis).BtcaBazaDesktop?.BAZA_FOREIGN_DATA ? "all" : ex;
  const fileName = buildBazaScreenshotFileName(systemId, queryEx, fromIso, toIso);

  const scrollEl = /** @type {HTMLElement|null} */ (
    document.querySelector('.l2-pane[data-l2-pane="baza"] .baza-body')
  );
  const prevTop = scrollEl ? scrollEl.scrollTop : 0;

  setBazaScreenshotCaptureOverlay(true);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(undefined))));

  try {
    if (scrollEl) scrollEl.scrollTop = 0;
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));

    const canvas = await stitchBazaScreenshotSegments([toolbar, diagram], BAZA_SCREENSHOT_OUT_WIDTH_PX);
    const blob = await new Promise((res) => canvas.toBlob((b) => res(b), "image/png", 1));
    if (!(blob instanceof Blob)) return { ok: false, error: "missing_capture" };
    const ab = await blob.arrayBuffer();
    const saved = await /** @type {any} */ (window.bisa).saveBazaScreenshot?.({
      fileName,
      bytes: new Uint8Array(ab),
    });
    if (!saved?.ok) return { ok: false, error: "save_failed" };
    return { ok: true, path: saved.path };
  } catch {
    return { ok: false, error: "capture_failed" };
  } finally {
    if (scrollEl) scrollEl.scrollTop = prevTop;
    setBazaScreenshotCaptureOverlay(false);
    syncAppPickerBackdrop();
  }
}

function wireBazaSheetMenu() {
  if (typeof BtcaBazaDesktop === "undefined") return;
  BtcaBazaDesktop.init({
    getDbLevelKey,
    getAppTrainingLevel,
    onAfterDbChange: () => {
      void updateFormaDbFillIndicator();
      void updateBazaHeaderDbIndicator();
    },
    runBazaScreenshotExport,
    schedulePersistUiState,
    syncAppPickerBackdrop,
    closeAppMainMenu: closeAppMainMenuFromDom,
    closeExercisePickerMenus: closeExercisePickerMenusFromDom,
  });
}

function wireNav() {
  const mainMenuBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnMainMenu"));
  const appMainMenu = document.getElementById("appMainMenu");
  const menuHost = document.querySelector(".topbar-menu-host");

  /** Пункты Главного меню (плоский список) — для стартового фокуса. */
  const getAppMainMenuFocusables = () => {
    if (!appMainMenu) return /** @type {HTMLElement[]} */ ([]);
    return Array.from(
      appMainMenu.querySelectorAll(
        'button.app-main-menu__item[role="menuitem"], button.app-main-menu__scale-btn:not(:disabled)'
      )
    ).filter((el) => el instanceof HTMLElement && !el.hidden);
  };

  /**
   * Строки Главного меню для клавиатуры:
   * — menuitem = отдельная строка;
   * — блок «Шрифт»/«Окно» = строка с кнопками ± по горизонтали.
   * @returns {HTMLElement[][]}
   */
  const getAppMainMenuRows = () => {
    if (!appMainMenu) return [];
    const panel = appMainMenu.querySelector(".app-main-menu__panel");
    if (!(panel instanceof HTMLElement)) return [];
    /** @type {HTMLElement[][]} */
    const rows = [];
    for (const child of panel.children) {
      if (!(child instanceof HTMLElement) || child.hidden) continue;
      if (child.matches('button.app-main-menu__item[role="menuitem"]')) {
        rows.push([child]);
        continue;
      }
      if (child.classList.contains("app-main-menu__item--scale")) {
        const btns = Array.from(
          child.querySelectorAll("button.app-main-menu__scale-btn:not(:disabled)")
        ).filter((el) => el instanceof HTMLElement && !el.hidden);
        if (btns.length) rows.push(btns);
      }
    }
    return rows;
  };

  const openAppMainMenu = () => {
    if (!appMainMenu || !mainMenuBtn) return;
    closeSheetInfoOverlay();
    closeAllFieldPickerMenusFromDom();
    appMainMenu.classList.add("is-open");
    mainMenuBtn.setAttribute("aria-expanded", "true");
    appMainMenu.setAttribute("aria-hidden", "false");
    document.body.classList.add("is-app-main-menu-open");
    mainMenuBtn.blur();
    void (async () => {
      await syncMainMenuUpdateAvailableFlag(true);
      if (!appMainMenu.classList.contains("is-open")) return;
      playMainMenuStatusHint();
    })();
    void restoreWindowWidthLabel();
    syncAppPickerBackdrop();
    requestAnimationFrame(() => {
      const items = getAppMainMenuFocusables();
      items[0]?.focus({ preventScroll: true });
    });
  };

  if (!window.__btcaWindowWidthResizeSyncWired) {
    window.__btcaWindowWidthResizeSyncWired = true;
    window.addEventListener(
      "resize",
      () => {
        if (!appMainMenu?.classList.contains("is-open")) return;
        void restoreWindowWidthLabel();
      },
      { passive: true },
    );
  }

  const toggleAppMainMenu = () => {
    if (!appMainMenu) return;
    if (appMainMenu.classList.contains("is-open")) closeAppMainMenuFromDom();
    else openAppMainMenu();
  };

  mainMenuBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleAppMainMenu();
  });

  document.addEventListener("click", (e) => {
    if (!appMainMenu?.classList.contains("is-open")) return;
    const t = e.target;
    if (t instanceof Node && menuHost?.contains(t)) return;
    closeAppMainMenuFromDom();
  });

  document.addEventListener("keydown", (e) => {
    if (!appMainMenu?.classList.contains("is-open")) return;
    if (e.key === "Escape") {
      closeAppMainMenuFromDom();
      mainMenuBtn?.blur();
      return;
    }
    if (
      e.key !== "ArrowDown" &&
      e.key !== "ArrowUp" &&
      e.key !== "ArrowRight" &&
      e.key !== "ArrowLeft"
    ) {
      return;
    }
    const rows = getAppMainMenuRows();
    if (rows.length === 0) return;
    e.preventDefault();
    const ae = document.activeElement;
    let rowIdx = 0;
    let colIdx = 0;
    if (ae instanceof HTMLElement) {
      for (let r = 0; r < rows.length; r++) {
        const c = rows[r].indexOf(ae);
        if (c >= 0) {
          rowIdx = r;
          colIdx = c;
          break;
        }
      }
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const delta = e.key === "ArrowDown" ? 1 : -1;
      const nextRow = (rowIdx + delta + rows.length) % rows.length;
      const row = rows[nextRow];
      const nextCol = Math.min(colIdx, row.length - 1);
      row[nextCol]?.focus({ preventScroll: true });
      return;
    }
    // ←/→ — только внутри текущей строки, по кругу (без смены строки).
    const row = rows[rowIdx];
    if (row.length === 0) return;
    const delta = e.key === "ArrowRight" ? 1 : -1;
    const nextCol = (colIdx + delta + row.length) % row.length;
    row[nextCol]?.focus({ preventScroll: true });
  });

  for (const btn of document.querySelectorAll("[data-nav]")) {
    btn.addEventListener("click", () => {
      const target = /** @type {HTMLElement} */ (btn).dataset.nav;
      if (!target) return;
      closeAppMainMenuFromDom();
      if (target === "account") {
        void /** @type {any} */ (window.bisa).openAccountLogin?.();
        return;
      }
      if (target === "level1") {
        showScreen(/** @type {Screen} */("level2"));
        return;
      }
      showScreen(/** @type {Screen} */(target));
    });
  }

  const zoomOut = document.getElementById("btnZoomOut");
  const zoomIn = document.getElementById("btnZoomIn");
  const applyZoomNudge = (/** @type {number} */ delta) => {
    void (async () => {
      try {
        const z = await /** @type {any} */ (window.bisa).nudgeZoom?.(delta);
        await syncZoomLabel(z);
        /* Zoom меняет CSS innerHeight; без обновления --app-shell-h низ листа поднимается. */
        syncAppShellHeightAfterRestore();
      } catch {
        /* ignore */
      }
    })();
  };
  zoomOut?.addEventListener("click", (e) => {
    e.stopPropagation();
    applyZoomNudge(-1);
  });
  zoomIn?.addEventListener("click", (e) => {
    e.stopPropagation();
    applyZoomNudge(1);
  });

  const winWOut = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnWindowWidthOut"));
  const winWIn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnWindowWidthIn"));
  const applyWindowWidthNudge = (/** @type {number} */ delta) => {
    const btn = delta < 0 ? winWOut : winWIn;
    if (btn?.disabled) return;
    void (async () => {
      try {
        const st = await /** @type {any} */ (window.bisa).nudgeWindowWidthPercent?.(delta);
        syncWindowWidthControls(st);
      } catch {
        /* ignore */
      }
    })();
  };
  winWOut?.addEventListener("click", (e) => {
    e.stopPropagation();
    applyWindowWidthNudge(-1);
  });
  winWIn?.addEventListener("click", (e) => {
    e.stopPropagation();
    applyWindowWidthNudge(1);
  });

  if (!window.__btcaMainMenuHotkeysWired) {
    window.__btcaMainMenuHotkeysWired = true;
    window.addEventListener("keydown", (e) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const plus =
        e.key === "+" || e.key === "=" || e.code === "NumpadAdd" || e.code === "Equal";
      const minus =
        e.key === "-" || e.key === "_" || e.code === "NumpadSubtract" || e.code === "Minus";
      if (!plus && !minus) return;
      const delta = plus ? 1 : -1;
      if (e.shiftKey && !e.altKey) {
        e.preventDefault();
        applyZoomNudge(delta);
        return;
      }
      if (e.altKey && !e.shiftKey) {
        e.preventDefault();
        applyWindowWidthNudge(delta);
      }
    });
  }

  for (const btn of document.querySelectorAll("[data-back]")) {
    btn.addEventListener("click", () => {
      closeAppMainMenuFromDom();
      showScreen(/** @type {Screen} */("level2"));
    });
  }
}

/** Логотип только в верхней шапке приложения: Уровень 3 — `logo3.png`. */
async function applyHeaderTrainingLogo() {
  const wrap = document.getElementById("logoWrap");
  const img = /** @type {HTMLImageElement|null} */ (document.getElementById("brandLogoImg"));
  if (!wrap || !img) return;

  const rel = "assets/branding/logo3.png";
  sharedAssetUrlCache.delete("assets/branding/logo3.png");
  sharedAssetUrlCache.delete("assets/branding/logo1.png");
  sharedAssetUrlCache.delete("assets/branding/logo2.png");

  /** @type {string|null} */
  let url = null;
  try {
    url = await /** @type {any} */ (window.bisa).getSharedAssetUrl?.(rel);
  } catch {
    url = null;
  }
  if (!url) {
    try {
      url = new URL(`./${rel}`, window.location.href).href;
    } catch {
      url = null;
    }
  }
  if (!url) {
    try {
      /* index: `desktop/src/renderer/index.html` → на уровень выше `desktop` лежит `BTCA_app/assets/…` */
      url = new URL(`../../../${rel}`, window.location.href).href;
    } catch {
      url = null;
    }
  }
  if (!url) {
    try {
      url = new URL(`../../${rel}`, window.location.href).href;
    } catch {
      url = null;
    }
  }
  if (!url) return;

  img.src = url;

  if (img.complete && img.naturalWidth === 0) wrap.classList.add("is-fallback");
}

async function wireBrandingLogo() {
  const wrap = document.getElementById("logoWrap");
  const img = /** @type {HTMLImageElement|null} */ (document.getElementById("brandLogoImg"));
  if (!wrap || !img) return;

  img.addEventListener("error", () => {
    wrap.classList.add("is-fallback");
  });
  img.addEventListener("load", () => {
    if (img.naturalWidth > 0) wrap.classList.remove("is-fallback");
  });

  await applyHeaderTrainingLogo();
}

/** Иконка «База» (шапка Формы/Базы, кнопка «Записать», картинка в объединённой ячейке) — через main, как остальные ассеты вне asar. */
async function wireBrandingBazaIcons() {
  const rel = "assets/branding/baza.png";
  /** @type {string|null} */
  let url = null;
  try {
    url = await window.bisa.getSharedAssetUrl(rel);
  } catch {
    url = null;
  }
  if (!url) {
    try {
      url = new URL(`./${rel}`, window.location.href).href;
    } catch {
      url = rel;
    }
  }
  const setSrc = (/** @type {HTMLImageElement|null} */ el) => {
    if (!el) return;
    el.src = url || rel;
  };
  setSrc(/** @type {HTMLImageElement|null} */(document.querySelector("img.btn-save-forma__icon")));
  setSrc(/** @type {HTMLImageElement|null} */(document.querySelector("img.sheet-toolbar-baza-icon")));
  setSrc(/** @type {HTMLImageElement|null} */(document.querySelector("#mergedLeftArea img.baza-img")));
  const clipRel = "assets/branding/clip.png";
  let clipUrl = clipRel;
  try {
    clipUrl = (await window.bisa.getSharedAssetUrl(clipRel)) || clipRel;
  } catch {
    clipUrl = clipRel;
  }
  bazaNoteClipSrc = clipUrl;
  document.querySelectorAll("img.forma-note-clip, img.baza-note-clip-img").forEach((el) => {
    if (el instanceof HTMLImageElement) el.src = clipUrl;
  });
}

let bazaNoteClipSrc = "assets/branding/clip.png";

async function loadOwnBazaNoteMap() {
  /** @type {Map<string, string>} */
  const map = new Map();
  if (typeof window.bisa?.dbListNotes !== "function") return map;
  try {
    const notes = await window.bisa.dbListNotes(getDbLevelKey());
    for (const n of Array.isArray(notes) ? notes : []) {
      const text = String(n?.text ?? "").trim();
      if (!text) continue;
      const date = String(n?.date ?? "").trim();
      const ex = String(n?.exercise ?? "").trim();
      if (!date || !ex) continue;
      map.set(`${date}|${ex}`, text);
      const canon = canonicalExerciseStorageKey(ex) || ex;
      map.set(`${date}|${canon}`, text);
    }
  } catch {
    /* ignore */
  }
  return map;
}

function bazaNoteTextForRow(/** @type {Map<string, string>} */ map, date, exercise) {
  const d = String(date ?? "").trim();
  const ex = String(exercise ?? "").trim();
  if (!d || !ex) return "";
  const canon = canonicalExerciseStorageKey(ex) || ex;
  return map.get(`${d}|${canon}`) || map.get(`${d}|${ex}`) || "";
}

function bazaExerciseCellHtml(exLabel, noteText) {
  if (!noteText) return `<td class="w-ex">${escapeHtml(exLabel)}</td>`;
  return (
    `<td class="w-ex baza-ex-has-note">` +
    `<span class="baza-ex-label">${escapeHtml(exLabel)}</span>` +
    `<button type="button" class="baza-note-clip" data-baza-note="${escapeHtml(noteText)}" aria-label="Примечание">` +
    `<img class="baza-note-clip-img" src="${escapeHtml(bazaNoteClipSrc)}" alt="" decoding="async">` +
    `</button></td>`
  );
}

function openBazaNoteViewer(text) {
  const dlg = document.getElementById("bazaNoteViewer");
  const body = document.getElementById("bazaNoteViewerText");
  if (!dlg || !body) return;
  body.textContent = String(text ?? "");
  dlg.classList.add("is-open");
  dlg.setAttribute("aria-hidden", "false");
}

function closeBazaNoteViewer() {
  const dlg = document.getElementById("bazaNoteViewer");
  if (!dlg) return;
  dlg.classList.remove("is-open");
  dlg.setAttribute("aria-hidden", "true");
}

function wireBazaNoteViewer() {
  const dlg = document.getElementById("bazaNoteViewer");
  dlg?.addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeBazaNoteViewer();
  });
  document.getElementById("bazaPeriodResultsBody")?.addEventListener("click", (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    const btn = t.closest("[data-baza-note]");
    if (!(btn instanceof HTMLElement)) return;
    e.preventDefault();
    e.stopPropagation();
    openBazaNoteViewer(btn.getAttribute("data-baza-note") || "");
  });
}

/** Подсказка в главном меню: жёлтое «Есть обновление…» только если remote > local. */
function playMainMenuStatusHint() {
  const hint = document.getElementById("appMainMenuUpdateHint");
  if (!hint) return;
  if (mainMenuStatusHintTimer) {
    clearTimeout(mainMenuStatusHintTimer);
    mainMenuStatusHintTimer = null;
  }
  hint.hidden = false;
  if (!mainMenuUpdateAvailable) {
    hint.classList.add("is-offline");
    hint.textContent = OFFLINE_STATUS_HINT;
    return;
  }
  hint.classList.remove("is-offline");
  hint.textContent = UPDATE_STATUS_HINT;
  mainMenuStatusHintTimer = setTimeout(() => {
    mainMenuStatusHintTimer = null;
    hint.classList.add("is-offline");
    hint.textContent = OFFLINE_STATUS_HINT;
  }, 2000);
}

function resetMainMenuStatusHint() {
  if (mainMenuStatusHintTimer) {
    clearTimeout(mainMenuStatusHintTimer);
    mainMenuStatusHintTimer = null;
  }
  const hint = document.getElementById("appMainMenuUpdateHint");
  if (!hint) return;
  hint.hidden = true;
  hint.classList.add("is-offline");
  hint.textContent = OFFLINE_STATUS_HINT;
}

async function syncMainMenuUpdateAvailableFlag(/** @type {boolean} */ refresh = false) {
  try {
    const api = /** @type {any} */ (window.bisa);
    const result = refresh
      ? await api.refreshUpdateAvailable?.()
      : await api.getUpdateAvailable?.();
    mainMenuUpdateAvailable = Boolean(result && result.updateAvailable);
  } catch {
    mainMenuUpdateAvailable = false;
  }
}

async function syncZoomLabel(/** @type {number|undefined} */ factor) {
  const label = document.getElementById("zoomFactorLabel");
  let z = Number(factor);
  if (!Number.isFinite(z)) {
    try {
      z = await /** @type {any} */ (window.bisa).getZoomFactor?.();
    } catch {
      z = 1;
    }
  }
  if (!Number.isFinite(z)) z = 1;
  if (label) label.textContent = `${Math.round(z * 100)}%`;
  try {
    localStorage.setItem(ZOOM_STORAGE_KEY, String(z));
  } catch {
    /* ignore */
  }
}

async function restoreZoomFactor() {
  let z = 1;
  try {
    const raw = localStorage.getItem(ZOOM_STORAGE_KEY);
    const n = Number(raw);
    if (Number.isFinite(n) && n >= 0.5 && n <= 2) z = n;
  } catch {
    /* ignore */
  }
  try {
    const applied = await /** @type {any} */ (window.bisa).setZoomFactor?.(z);
    await syncZoomLabel(typeof applied === "number" ? applied : z);
  } catch {
    await syncZoomLabel(z);
  }
  syncAppShellHeightAfterRestore();
}

/**
 * @param {{ percent?: number, canDecrease?: boolean, canIncrease?: boolean }|number|null|undefined} state
 */
function syncWindowWidthControls(state) {
  const label = document.getElementById("windowWidthPercentLabel");
  const btnOut = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnWindowWidthOut"));
  const btnIn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnWindowWidthIn"));

  let percent = NaN;
  let canDecrease = true;
  let canIncrease = true;
  if (typeof state === "number") {
    percent = state;
  } else if (state && typeof state === "object") {
    percent = Number(state.percent);
    if (typeof state.canDecrease === "boolean") canDecrease = state.canDecrease;
    if (typeof state.canIncrease === "boolean") canIncrease = state.canIncrease;
  }

  if (label && Number.isFinite(percent)) label.textContent = `${Math.round(percent)}%`;
  if (btnOut) {
    btnOut.disabled = !canDecrease;
    btnOut.setAttribute("aria-disabled", canDecrease ? "false" : "true");
  }
  if (btnIn) {
    btnIn.disabled = !canIncrease;
    btnIn.setAttribute("aria-disabled", canIncrease ? "false" : "true");
  }
}

async function restoreWindowWidthLabel() {
  try {
    const st = await /** @type {any} */ (window.bisa).getWindowWidthPercent?.();
    syncWindowWidthControls(st);
  } catch {
    /* ignore */
  }
}

const EMBEDDED_LICENSE_STORAGE_KEY = "btca_embedded_license_v1";

async function wireMeta() {
  const el = document.getElementById("headerMeta");
  if (!el) return;
  el.classList.remove("is-offline-hint");
  try {
    const meta = await window.bisa.getAppMeta();
    el.textContent = String(
      /** @type {{ displayVersion?: string }} */(meta).displayVersion ?? APP_DISPLAY_VERSION_LABEL,
    );
    const windowTitle = String(
      /** @type {{ windowTitle?: string }} */ (meta).windowTitle || "",
    ).trim();
    if (windowTitle) {
      try {
        document.title = windowTitle;
      } catch {
        /* ignore */
      }
    }
    const lic =
      /** @type {{ embeddedLicense?: { login?: string, device_id?: string, version_date?: string } }} */ (
        meta
      ).embeddedLicense || {};
    const login = String(lic.login || "").trim();
    const deviceId = String(lic.device_id || "").trim();
    if (login && deviceId) {
      try {
        localStorage.setItem(
          EMBEDDED_LICENSE_STORAGE_KEY,
          JSON.stringify({
            login,
            device_id: deviceId,
            version_date: String(lic.version_date || "").trim(),
          }),
        );
      } catch {
        /* ignore quota */
      }
    }
  } catch {
    el.textContent = APP_DISPLAY_VERSION_LABEL;
  }
}

// --- Лист «Форма», У2.8.1: значение B5 (номер 1..32 или «Тест1»..«Тест8») ---

/** @param {string|number} b5 */
function numericB5(b5) {
  if (typeof b5 === "number" && Number.isFinite(b5)) return b5;
  if (typeof b5 === "string") {
    if (b5.startsWith("Тест")) return null;
    const dash = /^(\d+)\s*-\s*(\d+)$/.exec(b5.trim());
    if (dash) {
      const n = Number(dash[2]);
      return Number.isFinite(n) ? n : null;
    }
    const n = Number(b5);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** @param {unknown} raw */
function parseExportValue(raw) {
  const s = String(raw ?? "").trim();
  if (s.startsWith("Тест")) return s;
  const n = Number(s);
  if (Number.isFinite(n)) return Math.trunc(n);
  return s;
}

/** @param {string|number} b5 */
function exerciseSectionName(b5) {
  if (typeof b5 === "string" && b5.startsWith("Тест")) return "8. Тренировочные тесты";
  const n = numericB5(b5);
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

/** Ячейка «Раздел тренировок» (3.1–3.2) на листе «Форма» для У1. */
const FORMA_LEVEL1_SECTION_BANNER = "Цель - результативность не менее 70 %";

/** Фиксированный порядок строк «Раздел» на листе «Упражнения» (после «Все») — как PWA Уровень 3. */
const NAV_TRAINING_KIND_ORDER = [
  "1. Тренировка чужих прямых",
  "2. Тренировка чужих на резке",
  "3. Тренировка свояков",
  "4. Тренировка отыгрышей",
  "5. Тренировка выходов",
  "6. Тренировка одиночными",
  "7. Игровые тренировки",
  "8. Тренировочные тесты",
];

/** Путь к картинке упражнения в zip/assets: chapterN/N-k.jpg (k — номер внутри раздела). */
function exerciseChapterForB5(/** @type {string|number} */ b5) {
  if (typeof b5 === "string" && b5.indexOf("Тест") === 0) return 8;
  const n = numericB5(b5);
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

/** Локальный индекс картинки внутри chapter (1..), не сквозной номер упражнения. */
function exerciseImageLocalIndex(/** @type {number} */ n) {
  const nn = Math.trunc(n);
  if (nn >= 1 && nn <= 5) return nn;
  if (nn >= 6 && nn <= 13) return nn - 5;
  if (nn >= 14 && nn <= 22) return nn - 13;
  if (nn === 23) return 1;
  if (nn === 24) return 1;
  if (nn >= 25 && nn <= 30) return nn - 24;
  if (nn >= 31 && nn <= 32) return nn - 30;
  return 0;
}

/** @param {string|number} exerciseValue */
function exerciseImageRelPath(exerciseValue) {
  const k = String(exerciseValue ?? "").trim();
  const testMatch = /^Тест\s*(\d+)$/i.exec(k);
  if (testMatch) return `assets/level3/exercises/chapter8/8-${testMatch[1]}.jpg`;
  const n = numericB5(k);
  if (n === null || !Number.isFinite(n)) return null;
  const chapter = exerciseChapterForB5(n);
  const local = exerciseImageLocalIndex(n);
  if (!chapter || !local) return null;
  return `assets/level3/exercises/chapter${chapter}/${chapter}-${local}.jpg`;
}

/** @param {string|number} b5 */
function test5to8(b5) {
  return b5 === "Тест5" || b5 === "Тест6" || b5 === "Тест7" || b5 === "Тест8";
}

/** @param {string|number} b5 */
function tests1to7(b5) {
  return ["Тест1", "Тест2", "Тест3", "Тест4", "Тест5", "Тест6", "Тест7"].includes(/** @type {string} */(b5));
}

/** Условие OR из C11–C14: при истине задача скрыта (пустая ячейка C). */
/** @param {string|number} b5 */
function orC11to14(b5) {
  const n = numericB5(b5);
  if (n !== null) {
    if (n >= 12 && n <= 25) return true;
    if (n >= 26 && n <= 32) return true;
  }
  return b5 === "Тест1" || b5 === "Тест2" || b5 === "Тест3" || b5 === "Тест4" || test5to8(b5);
}

/** Условие OR из C15–C16. */
/** @param {string|number} b5 */
function orC15to16(b5) {
  const n = numericB5(b5);
  if (n === 6 || n === 7) return true;
  if (n !== null && n >= 12 && n <= 32) return true;
  return b5 === "Тест1" || b5 === "Тест2" || b5 === "Тест3" || b5 === "Тест4" || test5to8(b5);
}

/**
 * Уровень 1 — лист «Форма» в `Копия У1.8.1.xlsx` (столбцы C5–C10; C11–C16 пустые).
 * Неактивные строки: класс `is-task-unused`, пустые №/требуемое, disabled — как на У2.
 * @param {string|number} b5
 * @param {number} task 1..12
 */
function taskActiveLevel1(b5, task) {
  const n = numericB5(b5);
  if (task >= 7 && task <= 12) return false;
  if (task === 1) return true;

  if (task === 2 || task === 3) {
    return !(n === 9 || n === 10 || n === 11 || n === 14 || b5 === "Тест1");
  }
  if (task === 4) {
    return !(n === 9 || n === 10 || n === 11 || n === 12 || n === 14 || b5 === "Тест1");
  }
  if (task === 5) {
    return !(
      n === 1 ||
      n === 2 ||
      n === 9 ||
      n === 10 ||
      n === 11 ||
      n === 12 ||
      n === 14 ||
      b5 === "Тест1"
    );
  }
  if (task === 6) {
    return n === 3 || n === 4 || n === 6 || n === 7 || n === 8 || n === 13;
  }
  return false;
}

/**
 * D5 и общая ветка D6:D10 для У1 (при непустой C).
 * @param {string|number} b5
 * @param {number} task 1..12
 */
function requiredStrikesLevel1(b5, task) {
  const n = numericB5(b5);
  if (task === 1) {
    if (n === 9 || n === 10 || b5 === "Тест1") return 30;
    if (n === 14) return 16;
    return 15;
  }
  if (task >= 2 && task <= 6) {
    if (n === 14) return 16;
    return 15;
  }
  return null;
}

/**
 * Строка задачи активна, если в «Форме» в C{4+task} не пусто.
 * @param {string|number} b5
 * @param {number} task 1..12
 */
function taskActive(b5, task) {
  if (b5 === "" || b5 === undefined || b5 === null) return false;

  if (getAppTrainingLevel() === 1) {
    return taskActiveLevel1(b5, task);
  }

  const n = numericB5(b5);
  if (n === 6 || n === 7) {
    return task >= 1 && task <= 10;
  }

  if (task === 1) return true;

  if (task === 2) {
    return !(n === 25 || n === 32 || b5 === "Тест2" || b5 === "Тест8");
  }
  if (task === 3 || task === 4) {
    return !(n === 22 || n === 23 || n === 25 || n === 28 || n === 32 || b5 === "Тест2" || b5 === "Тест8");
  }
  if (task === 5) {
    return !(
      n === 22 ||
      n === 23 ||
      n === 25 ||
      n === 27 ||
      n === 31 ||
      n === 28 ||
      n === 32 ||
      b5 === "Тест1" ||
      b5 === "Тест2" ||
      b5 === "Тест8"
    );
  }
  if (task === 6) {
    return !(
      n === 13 ||
      n === 22 ||
      n === 23 ||
      n === 25 ||
      n === 27 ||
      n === 28 ||
      n === 31 ||
      n === 32 ||
      b5 === "Тест1" ||
      b5 === "Тест2" ||
      b5 === "Тест8"
    );
  }
  if (task === 7 || task === 8 || task === 9) {
    return !orC11to14(b5);
  }
  if (task === 10 || task === 11 || task === 12) {
    return !orC15to16(b5);
  }
  return false;
}

/**
 * Требуемые удары (D5..D16), только для активной строки задачи.
 * @param {string|number} b5
 * @param {number} task 1..12
 */
function requiredStrikes(b5, task) {
  if (!taskActive(b5, task)) return null;
  if (getAppTrainingLevel() === 1) {
    return requiredStrikesLevel1(b5, task);
  }
  const n = numericB5(b5);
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

/** @param {string|number} b5 */
function activeTaskCount(b5) {
  let c = 0;
  for (let t = 1; t <= 12; t += 1) {
    if (taskActive(b5, t)) c += 1;
  }
  return c;
}

/** @param {string|number} b5 */
function exerciseRules(b5) {
  /** @type {(number|null)[]} */
  const requiredByTask = [];
  for (let task = 1; task <= 12; task += 1) {
    const req = requiredStrikes(b5, task);
    requiredByTask.push(req === null ? null : req);
  }
  return { tasks: activeTaskCount(b5), requiredByTask };
}

// --- Общие ассеты упражнений: кэш URL, пакетный IPC, ограниченная параллель чанков (лист «Упражнения» + Форма) ---

/** @type {Map<string, string|null>} */
const sharedAssetUrlCache = new Map();

/** Макс. путей за один вызов `getSharedAssetUrls` (чанк + лимит в main). */
const SHARED_ASSET_URL_BATCH_MAX = 400;

/** Параллельных чанков к main (не больше одновременных тяжёлых IPC). */
const SHARED_ASSET_URL_PARALLEL_CHUNKS = 3;

/**
 * Ограниченная параллель по «воркерам» (очередь промисов).
 * @template T, R
 * @param {T[]} items
 * @param {number} limit
 * @param {(item: T, index: number) => Promise<R>} fn
 * @returns {Promise<R[]>}
 */
async function mapPool(items, limit, fn) {
  const n = items.length;
  const results = /** @type {R[]} */ (new Array(n));
  if (n === 0) return results;
  const pool = Math.max(1, Math.min(limit, n));
  let next = 0;

  const worker = async () => {
    while (true) {
      const i = next;
      next += 1;
      if (i >= n) return;
      results[i] = await fn(items[i], i);
    }
  };

  await Promise.all(Array.from({ length: pool }, () => worker()));
  return results;
}

/**
 * Резолвит `file://` для уже распакованных путей (с кэшем; без ленивой распаковки zip).
 * @param {string[]} relPaths
 * @returns {Promise<Map<string, string|null>>}
 */
async function resolveSharedAssetUrls(relPaths) {
  const uniq = [...new Set(relPaths.map((r) => String(r ?? "").trim()).filter(Boolean))];
  const missing = uniq.filter((r) => !sharedAssetUrlCache.has(r));
  if (missing.length === 0) {
    return new Map(uniq.map((r) => [r, sharedAssetUrlCache.get(r) ?? null]));
  }

  /** @type {string[][]} */
  const chunks = [];
  for (let i = 0; i < missing.length; i += SHARED_ASSET_URL_BATCH_MAX) {
    chunks.push(missing.slice(i, i + SHARED_ASSET_URL_BATCH_MAX));
  }

  await mapPool(chunks, SHARED_ASSET_URL_PARALLEL_CHUNKS, async (chunk) => {
    /** @type {Record<string, string|null>} */
    const batch = await window.bisa.getSharedAssetUrls(chunk);
    for (const rel of chunk) {
      const url = batch[rel] ?? null;
      if (url) sharedAssetUrlCache.set(rel, url);
    }
  });

  return new Map(uniq.map((r) => [r, sharedAssetUrlCache.get(r) ?? null]));
}

/**
 * Если файла ещё нет в кэше — лениво достаёт JPG упражнений из zip (видимые карточки / Форма).
 * @param {string[]} relPaths
 * @returns {Promise<Map<string, string|null>>}
 */
async function ensureSharedAssetUrls(relPaths) {
  const uniq = [...new Set(relPaths.map((r) => String(r ?? "").trim()).filter(Boolean))];
  if (uniq.length === 0) return new Map();

  const existing = await resolveSharedAssetUrls(uniq);
  const need = uniq.filter((r) => !existing.get(r));
  if (need.length === 0) return existing;

  try {
    /** @type {Record<string, string|null>} */
    const batch = await /** @type {any} */ (window.bisa).ensureSharedAssets?.(need);
    if (batch && typeof batch === "object") {
      for (const rel of need) {
        const url = batch[rel] ?? null;
        if (url) sharedAssetUrlCache.set(rel, url);
      }
    }
  } catch {
    /* ignore — карточка останется без картинки */
  }

  return new Map(uniq.map((r) => [r, sharedAssetUrlCache.get(r) ?? null]));
}

/**
 * Один путь; после первого резолва попадает в `sharedAssetUrlCache`.
 * @param {string} rel
 * @returns {Promise<string|null>}
 */
async function getCachedSharedAssetUrl(rel) {
  const r = String(rel ?? "").trim();
  if (!r) return null;
  const m = await resolveSharedAssetUrls([r]);
  return m.get(r) ?? null;
}

/**
 * Один путь с ленивой распаковкой упражнения при необходимости.
 * @param {string} rel
 * @returns {Promise<string|null>}
 */
async function getOrEnsureSharedAssetUrl(rel) {
  const r = String(rel ?? "").trim();
  if (!r) return null;
  const m = await ensureSharedAssetUrls([r]);
  return m.get(r) ?? null;
}

/**
 * Фон main распаковал exercises — подставить src в ещё pending карточки «Упражнения».
 * @param {unknown} rels
 */
function applyExerciseAssetsReadyFromMain(rels) {
  const list = Array.isArray(rels)
    ? rels.map((r) => String(r ?? "").trim()).filter(Boolean)
    : [];
  if (!list.length) return;
  const want = new Set(list);

  void (async () => {
    const urlMap = await ensureSharedAssetUrls(list);
    const imgs = document.querySelectorAll('.l2-pane[data-l2-pane="nav"] img[data-btca-rel]');
    for (const el of imgs) {
      const im = /** @type {HTMLImageElement} */ (el);
      const rel = (im.dataset.btcaRel || "").trim();
      if (!rel || !want.has(rel)) continue;
      const url = urlMap.get(rel);
      if (!url) continue;
      const hadSrc = (im.getAttribute("src") || "").trim();
      im.dataset.btcaHasUrl = "1";
      delete im.dataset.btcaPending;
      delete im.dataset.btcaSrc;
      if (hadSrc === url && im.complete) {
        im.dispatchEvent(new Event("load"));
        continue;
      }
      im.src = url;
      if (im.complete && im.naturalWidth > 0) {
        im.dispatchEvent(new Event("load"));
      }
    }
  })();
}

function wireExerciseAssetsReadyFromMain() {
  try {
    /** @type {any} */ (window.bisa).onExerciseAssetsReady?.(applyExerciseAssetsReadyFromMain);
  } catch {
    /* ignore */
  }
}

/** Сколько первых карточек листа «Упражнения» грузим сразу (остальные — через IntersectionObserver). */
const NAV_EXERCISE_IMG_EAGER_COUNT = 8;

async function setExerciseImage(b5) {
  const img = /** @type {HTMLImageElement|null} */ (document.getElementById("exerciseImage"));
  if (!img) return;

  const hideImage = () => {
    img.src = "";
    img.style.display = "none";
  };

  const showImage = (url) => {
    img.style.display = "block";
    img.src = url;
  };

  const relPath = exerciseImageRelPath(b5);
  const candidates = relPath ? [relPath] : [];

  for (const rel of candidates) {
    // Ленивая распаковка exercises zip при первом показе на «Форме».
    // eslint-disable-next-line no-await-in-loop
    const url = await getOrEnsureSharedAssetUrl(rel);
    if (url) {
      showImage(url);
      try {
        await img.decode();
      } catch {
        /* decode может упасть на повреждённом файле — картинка всё равно показана */
      }
      return;
    }
  }

  hideImage();
}

/** Кнопка и меню «Упражнение» на «Форме» по текущему значению select (без картинки и таблицы). */
function syncFormaExercisePickerFromSelect() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById("exerciseBtn"));
  if (!sel || !btn) return;
  btn.textContent = sel.selectedOptions?.[0]?.textContent ?? sel.value ?? "—";
  rebuildExercisePickerMenu();
}

/** @param {string|number} b5 */
function b5FromSelectValue(selValue) {
  const s = String(selValue ?? "").trim();
  if (s.startsWith("Тест")) return s;
  const dash = /^(\d+)\s*-\s*(\d+)$/.exec(s);
  if (dash) {
    const ch = Number(dash[1]);
    const n = Number(dash[2]);
    if (ch === 8 && Number.isFinite(n)) return `Тест${n}`;
    if (Number.isFinite(n)) return n;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : s;
}

/** Номер упражнения как в поле «Упражнение» / в БД после «Записать» (`2-5`, `8-1` — локально в разделе). */
function formatBazaExerciseCell(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  const keys = /** @type {any} */ (globalThis).BtcaExerciseKeys;
  if (keys && typeof keys.canonicalExerciseKey === "function") {
    return keys.canonicalExerciseKey(s) || exerciseOptionLabel(b5FromSelectValue(s));
  }
  return exerciseOptionLabel(b5FromSelectValue(s));
}

/** Ключ для записи в БД — тот же текст, что в поле «Упражнение». */
function canonicalExerciseStorageKey(raw) {
  return formatBazaExerciseCell(raw);
}

/** @param {string|number} b5 */
function optionValueForB5(b5) {
  return typeof b5 === "number" ? String(b5) : b5;
}

/** @param {string|number} b5 */
function exerciseOptionLabel(b5) {
  const testMatch = typeof b5 === "string" ? /^Тест\s*(\d+)$/i.exec(b5) : null;
  if (testMatch) return `8-${testMatch[1]}`;
  const n = numericB5(b5);
  if (n === null || !Number.isFinite(n)) return String(b5);
  const chapter = exerciseChapterForB5(n);
  const local = exerciseImageLocalIndex(n);
  if (!chapter || !local) return String(Math.trunc(n));
  return `${chapter}-${local}`;
}

function getPreferredFormaExerciseInitial() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  /** Как PWA Уровень 3: стартовое упражнение «10». */
  const preferred = optionValueForB5(10);
  if (!sel || sel.options.length === 0) return preferred;
  if ([...sel.options].some((o) => o.value === preferred)) return preferred;
  return sel.options[0]?.value ?? preferred;
}

async function buildExerciseSelect() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  if (!sel) return;

  /** @type {{ value: string|number, label: string, section: string }[]} */
  let items = [];

  try {
    const res = await fetch(`${formaDataDir()}/forma_exercise_list.json`);
    if (res.ok) {
      /** @type {{ row: number, value: string }[]} */
      const rows = await res.json();
      for (const row of rows) {
        const b5 = parseExportValue(row.value);
        items.push({
          value: b5,
          label: exerciseOptionLabel(b5),
          section: exerciseSectionName(b5),
        });
      }
    }
  } catch {
    items = [];
  }

  if (items.length === 0) {
    for (let i = 1; i <= 32; i += 1) {
      items.push({ value: i, label: exerciseOptionLabel(i), section: exerciseSectionName(i) });
    }
    for (let t = 1; t <= 8; t += 1) {
      const name = `Тест${t}`;
      items.push({ value: name, label: name, section: exerciseSectionName(name) });
    }
  }

  for (const it of items) {
    if (getAppTrainingLevel() === 1) it.section = "";
  }

  sel.innerHTML = "";

  /** @type {Map<string, typeof items>} */
  const groups = new Map();
  for (const it of items) {
    if (!groups.has(it.section)) groups.set(it.section, []);
    groups.get(it.section)?.push(it);
  }

  for (const [section, list] of groups) {
    if (section === "") {
      for (const it of list) {
        const opt = document.createElement("option");
        opt.value = optionValueForB5(it.value);
        opt.textContent = it.label;
        sel.appendChild(opt);
      }
      continue;
    }
    const og = document.createElement("optgroup");
    og.label = section;
    for (const it of list) {
      const opt = document.createElement("option");
      opt.value = optionValueForB5(it.value);
      opt.textContent = it.label;
      og.appendChild(opt);
    }
    sel.appendChild(og);
  }

  const preferred = getPreferredFormaExerciseInitial();
  if ([...sel.options].some((o) => o.value === preferred)) {
    sel.value = preferred;
  } else if (sel.options[0]) {
    sel.value = sel.options[0].value;
  }

  rebuildExercisePickerMenu();

  const bazaSel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
  if (bazaSel) {
    bazaSel.innerHTML = sel.innerHTML;
    if ([...bazaSel.options].some((o) => o.value === sel.value)) {
      bazaSel.value = sel.value;
    } else if (bazaSel.options[0]) {
      bazaSel.value = bazaSel.options[0].value;
    }
    rebuildBazaExercisePickerMenu();
  }
}

async function navExerciseItems() {
  /** @type {{ value: string|number, label: string, section: string }[]} */
  let items = [];

  try {
    const res = await fetch(`${formaDataDir()}/forma_exercise_list.json`);
    if (res.ok) {
      /** @type {{ row: number, value: string }[]} */
      const rows = await res.json();
      for (const row of rows) {
        const b5 = parseExportValue(row.value);
        items.push({
          value: b5,
          label: exerciseOptionLabel(b5),
          section: exerciseSectionName(b5),
        });
      }
    }
  } catch {
    items = [];
  }

  if (items.length === 0) {
    const maxEx = getAppTrainingLevel() === 1 ? 14 : 32;
    for (let i = 1; i <= maxEx; i += 1) {
      items.push({ value: i, label: exerciseOptionLabel(i), section: exerciseSectionName(i) });
    }
  }

  if (getAppTrainingLevel() === 1) {
    const name = "Тест1";
    if (!items.some((it) => typeof it.value === "string" && String(it.value).trim() === name)) {
      items.push({
        value: name,
        label: exerciseOptionLabel(name),
        section: exerciseSectionName(name),
      });
    }
  } else {
    for (let t = 1; t <= 8; t += 1) {
      const name = `Тест${t}`;
      if (items.some((it) => typeof it.value === "string" && String(it.value).trim() === name)) continue;
      items.push({ value: name, label: name, section: exerciseSectionName(name) });
    }
  }

  return items;
}

/**
 * DOM id листа «Упражнения» (карточки упражнений).
 * @typedef {{
 *   cards: string,
 *   cardsScroll: string,
 *   status: string,
 *   sectionBtn: string,
 *   sectionMenu: string,
 *   sectionFilter: string,
 *   exerciseBtn: string,
 *   exerciseMenu: string,
 *   exerciseFilter: string,
 * }} NavPaneDomIds
 */

/** @type {NavPaneDomIds} */
const NAV_PANE_IDS_DEFAULT = {
  cards: "navCards",
  cardsScroll: "navCardsScroll",
  status: "navStatusLine",
  sectionBtn: "navSectionBtn",
  sectionMenu: "navSectionMenu",
  sectionFilter: "navSectionFilter",
  exerciseBtn: "navExerciseBtn",
  exerciseMenu: "navExerciseMenu",
  exerciseFilter: "navExerciseFilter",
};

/** @type {{ close: () => void }[]} */
const navPickerOutsideClosers = [];
let navPickerOutsideClickInstalled = false;

/** Закрытие выпадающих списков фильтров на всех листах с карточками (лист «Упражнения», Полезности, …). */
function registerNavPickerOutsideClose(close) {
  navPickerOutsideClosers.push({ close });
  if (navPickerOutsideClickInstalled) return;
  navPickerOutsideClickInstalled = true;
  document.addEventListener("click", (e) => {
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    if (path.some((n) => n instanceof Element && n.closest("#resultsTable tr.row-ex-controls"))) return;
    const inPicker = path.some((n) => n instanceof Element && n.closest?.(".exercise-picker"));
    if (inPicker) return;
    for (const c of navPickerOutsideClosers) c.close();
  });
}

/** @type {(() => void)[]} */
const btcaNavPaneFormSyncers = [];
/** @type {(() => void)[]} */
const btcaNavExercisePickerWidthSyncers = [];
let lastFormaExercisePickerWidthPx = 0;

function publishBtcaNavSyncGlobals() {
  /** @type {any} */ (globalThis).btcaSyncNavFromFormSelect = () => {
    for (const fn of btcaNavPaneFormSyncers) fn();
  };
  /** @type {any} */ (globalThis).btcaSyncNavExercisePickerWidth = () => {
    for (const fn of btcaNavExercisePickerWidthSyncers) fn();
  };
}

function getFormaExercisePickerWidthPx() {
  const tdEx = /** @type {HTMLElement|null} */ (
    document.querySelector("#resultsTable tr.row-ex-controls td.cell-ex.w-ex")
  );
  const formaBtn = /** @type {HTMLElement|null} */ (document.getElementById("exerciseBtn"));
  const tdWidth = tdEx ? Math.ceil(tdEx.getBoundingClientRect().width - 12) : 0;
  const btnWidth = formaBtn ? Math.ceil(formaBtn.getBoundingClientRect().width) : 0;
  const activeSheet = /** @type {HTMLElement|null} */ (
    document.querySelector(".l2-pane:not([hidden]) > .sheet")
  );
  const rootStyle = getComputedStyle(document.documentElement);
  const pad = Number.parseFloat(rootStyle.getPropertyValue("--forma-toolbar-pad-x")) || 12;
  const sheetWidth = activeSheet ? Math.ceil(activeSheet.getBoundingClientRect().width) : 0;
  const derivedWidth = sheetWidth > 0 ? Math.ceil(Math.max(0, (sheetWidth - pad * 2) * 0.2 - 12)) : 0;

  if (Number.isFinite(tdWidth) && tdWidth > 0) {
    lastFormaExercisePickerWidthPx = tdWidth;
    return tdWidth;
  }
  if (Number.isFinite(btnWidth) && btnWidth > 0) {
    lastFormaExercisePickerWidthPx = btnWidth;
    return btnWidth;
  }
  if (Number.isFinite(derivedWidth) && derivedWidth > 0) {
    lastFormaExercisePickerWidthPx = derivedWidth;
    return derivedWidth;
  }
  return lastFormaExercisePickerWidthPx;
}

function setFixedExerciseFilterWidthFromForma(exerciseFilter) {
  if (!(exerciseFilter instanceof HTMLElement)) return;
  const w = getFormaExercisePickerWidthPx();
  if (!Number.isFinite(w) || w <= 0) return;
  exerciseFilter.style.width = `${w}px`;
  exerciseFilter.style.minWidth = `${w}px`;
  exerciseFilter.style.maxWidth = `${w}px`;
}

function scheduleExerciseFilterWidthSync() {
  requestAnimationFrame(() => {
    /** @type {any} */ (globalThis).btcaSyncNavExercisePickerWidth?.();
    requestAnimationFrame(() => {
      /** @type {any} */ (globalThis).btcaSyncNavExercisePickerWidth?.();
    });
  });
}

/**
 * Кастомный выпадающий список в стиле выбора упражнения на листе «Форма».
 * @param {HTMLButtonElement} btn
 * @param {HTMLElement} menu
 * @param {() => { key: string, label: string }[]} getOptions
 * @param {() => string} getSelectedKey
 * @param {(key: string, label: string) => void} onSelect
 * @param {() => void} [closeOthers] — закрыть выпадающий список другого фильтра листа «Упражнения»
 * @param {{
 *   placeholder?: string,
 *   getOptions: (query: string) => { key: string, label: string, group?: boolean }[],
 *   getQuery?: () => string,
 *   onQueryChange?: (query: string) => void,
 * }} [searchOpts] — строка поиска вверху списка (лист «Полезности», как PWA «Каталог»); при наличии `getOptions` игнорируется
 * @returns {() => void}
 */
function wireNavExerciseLikePicker(btn, menu, getOptions, getSelectedKey, onSelect, closeOthers, searchOpts) {
  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");

  const catalogUi = Boolean(searchOpts?.catalogUi);
  /** @type {HTMLElement|null} */
  let listEl = null;
  /** @type {HTMLElement|null} */
  let listWrap = null;
  /** @type {HTMLElement|null} */
  let scrollNav = null;
  /** @type {HTMLButtonElement|null} */
  let scrollDownBtn = null;
  /** @type {HTMLButtonElement|null} */
  let scrollUpBtn = null;

  const items = () => Array.from((listEl || menu).querySelectorAll(".exercise-item"));

  /** Текущий поисковый запрос (только при `searchOpts`). */
  let searchQuery = "";
  /** @type {HTMLElement|null} */
  let searchWrap = null;
  /** @type {HTMLInputElement|null} */
  let searchInput = null;
  /** @type {HTMLButtonElement|null} */
  let searchMicBtn = null;
  let voiceBusy = false;
  let syncSearchMicIcon = () => {};
  /** @type {HTMLButtonElement|null} */
  let searchGoBtn = null;
  /** @type {ReturnType<typeof setTimeout>|null} */
  let emptyFlashTimer = null;

  const clearEmptyFlash = () => {
    if (emptyFlashTimer) {
      window.clearTimeout(emptyFlashTimer);
      emptyFlashTimer = null;
    }
    if (!searchInput) return;
    searchInput.classList.remove("is-empty-flash");
    searchInput.removeAttribute("readonly");
  };

  const flashEmptySearch = (savedQuery) => {
    if (!searchInput) return;
    clearEmptyFlash();
    searchInput.value = "Ничего не найдено";
    searchInput.classList.add("is-empty-flash");
    searchInput.setAttribute("readonly", "readonly");
    emptyFlashTimer = window.setTimeout(() => {
      emptyFlashTimer = null;
      if (!searchInput?.isConnected) return;
      searchInput.classList.remove("is-empty-flash");
      searchInput.removeAttribute("readonly");
      searchInput.value = savedQuery;
      try {
        const len = searchInput.value.length;
        searchInput.focus({ preventScroll: true });
        searchInput.setSelectionRange(len, len);
      } catch {
        /* ignore */
      }
    }, 2000);
  };

  if (searchOpts) {
    menu.classList.toggle("polez-catalog-menu--search", catalogUi);
    searchWrap = document.createElement("div");
    searchWrap.className = "exercise-search-wrap";
    searchInput = document.createElement("input");
    searchInput.type = "search";
    searchInput.className = "exercise-search-input";
    searchInput.autocomplete = "off";
    searchInput.spellcheck = false;
    searchInput.placeholder = searchOpts.placeholder ?? "Ваш запрос...";
    searchInput.setAttribute("aria-label", searchOpts.placeholder ?? "Поиск");
    searchInput.setAttribute("enterkeyhint", "search");

    if (catalogUi) {
      const field = document.createElement("div");
      field.className = "polez-catalog-search-field";
      field.appendChild(searchInput);
      searchMicBtn = document.createElement("button");
      searchMicBtn.type = "button";
      searchMicBtn.className = "polez-catalog-search-mic";
      searchMicBtn.setAttribute("aria-label", "Голосовой ввод");
      searchMicBtn.title = "Голосовой ввод";
      const micImg = document.createElement("img");
      micImg.alt = "";
      micImg.draggable = false;
      micImg.dataset.btcaRel = "assets/branding/micr_0_.png";
      searchMicBtn.appendChild(micImg);
      field.appendChild(searchMicBtn);
      searchWrap.appendChild(field);

      searchGoBtn = document.createElement("button");
      searchGoBtn.type = "button";
      searchGoBtn.className = "polez-catalog-search-btn";
      searchGoBtn.innerHTML =
        '<span class="polez-catalog-search-btn-icon" aria-hidden="true">🔎</span>' +
        '<span class="polez-catalog-search-btn-label">Найти</span>';
      searchWrap.appendChild(searchGoBtn);

      listWrap = document.createElement("div");
      listWrap.className = "polez-catalog-list-wrap";
      listEl = document.createElement("div");
      listEl.className = "polez-catalog-list";
      listEl.setAttribute("role", "listbox");
      scrollNav = document.createElement("div");
      scrollNav.className = "polez-catalog-scroll-nav";
      scrollNav.hidden = true;
      scrollDownBtn = document.createElement("button");
      scrollDownBtn.type = "button";
      scrollDownBtn.className = "polez-catalog-scroll-btn polez-catalog-scroll-btn--down";
      scrollDownBtn.setAttribute("aria-label", "Вниз");
      scrollDownBtn.title = "Вниз";
      const downImg = document.createElement("img");
      downImg.alt = "";
      downImg.draggable = false;
      scrollUpBtn = document.createElement("button");
      scrollUpBtn.type = "button";
      scrollUpBtn.className = "polez-catalog-scroll-btn polez-catalog-scroll-btn--up";
      scrollUpBtn.setAttribute("aria-label", "Наверх");
      scrollUpBtn.title = "Наверх";
      const upImg = document.createElement("img");
      upImg.alt = "";
      upImg.draggable = false;
      void (async () => {
        try {
          const u = await window.bisa.getSharedAssetUrl("assets/branding/up_list.png");
          const src = u || "assets/branding/up_list.png";
          downImg.src = src;
          upImg.src = src;
        } catch {
          downImg.src = "assets/branding/up_list.png";
          upImg.src = "assets/branding/up_list.png";
        }
      })();
      scrollDownBtn.appendChild(downImg);
      scrollUpBtn.appendChild(upImg);
      scrollNav.appendChild(scrollDownBtn);
      scrollNav.appendChild(scrollUpBtn);
      listWrap.appendChild(listEl);
      listWrap.appendChild(scrollNav);
    } else {
      searchWrap.appendChild(searchInput);
    }
  }

  const scrollHost = () => listEl || menu;

  /** Вниз/Наверх — по вертикали в середине высоты строк «Весь список» и нижней («Словарь…»). */
  const syncCatalogScrollBtnAlign = () => {
    if (!catalogUi || !listEl || !listWrap) return;
    const first =
      listEl.querySelector(".exercise-item--catalog-all") || listEl.querySelector(".exercise-item");
    const allItems = listEl.querySelectorAll(".exercise-item");
    const last = allItems.length ? allItems[allItems.length - 1] : null;
    const cs = getComputedStyle(listEl);
    const padTop = parseFloat(cs.paddingTop) || 0;
    const padBottom = parseFloat(cs.paddingBottom) || 0;
    if (scrollDownBtn && first instanceof HTMLElement) {
      const rowH = first.getBoundingClientRect().height;
      const btnH = scrollDownBtn.offsetHeight || 40;
      scrollDownBtn.style.top = `${Math.round(padTop + (rowH - btnH) / 2)}px`;
      scrollDownBtn.style.bottom = "auto";
    }
    if (scrollUpBtn && last instanceof HTMLElement) {
      const rowH = last.getBoundingClientRect().height;
      const btnH = scrollUpBtn.offsetHeight || 40;
      scrollUpBtn.style.bottom = `${Math.round(padBottom + (rowH - btnH) / 2)}px`;
      scrollUpBtn.style.top = "auto";
    }
  };

  const updateCatalogScrollNav = () => {
    if (!catalogUi || !scrollNav || !listEl) return;
    const maxScroll = Math.max(0, listEl.scrollHeight - listEl.clientHeight);
    const needScroll = maxScroll > 2;
    if (!needScroll) {
      scrollNav.hidden = true;
      return;
    }
    scrollNav.hidden = false;
    const top = listEl.scrollTop;
    if (scrollUpBtn) scrollUpBtn.hidden = top <= 2;
    if (scrollDownBtn) scrollDownBtn.hidden = top >= maxScroll - 2;
    syncCatalogScrollBtnAlign();
  };

  /** Низ списка «Каталог» — до низа зелёного листа (как окно «Инфо»), без лимита 70vh/520px. */
  const syncCatalogMenuHeight = () => {
    if (!catalogUi || menu.hidden) return;
    const sheet = btn.closest(".sheet");
    if (!(sheet instanceof HTMLElement)) return;
    const gap = 6; /* как CSS top: calc(100% + 6px) */
    const h = Math.max(120, Math.round(sheet.getBoundingClientRect().bottom - btn.getBoundingClientRect().bottom - gap));
    menu.style.maxHeight = `${h}px`;
    menu.style.height = `${h}px`;
  };

  const closeMenu = () => {
    if (catalogUi && window.BTCA_VOICE && typeof window.BTCA_VOICE.cancel === "function") {
      window.BTCA_VOICE.cancel();
    }
    voiceBusy = false;
    menu.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    menu.tabIndex = -1;
    if (catalogUi) {
      menu.style.maxHeight = "";
      menu.style.height = "";
    }
    clearEmptyFlash();
    syncAppPickerBackdrop();
  };

  const catalogOptionsHaveItems = (opts) => {
    for (const o of opts || []) {
      if ((/** @type {any} */ (o))?.group === true) continue;
      if ((/** @type {any} */ (o))?.catalogAll === true) continue;
      if (String(o.key ?? "") === "all") continue;
      return true;
    }
    return false;
  };

  const rebuildItems = () => {
    const opts = searchOpts ? searchOpts.getOptions(searchQuery) : getOptions();
    /** @type {HTMLElement} */
    const dest = listEl || menu;
    // Поле поиска / обёртку списка не пересоздаём — иначе теряется фокус при вводе.
    if (searchWrap) {
      if (catalogUi && listWrap && listEl) {
        for (const ch of Array.from(menu.children)) {
          if (ch !== searchWrap && ch !== listWrap) ch.remove();
        }
        if (searchWrap.parentElement !== menu) menu.prepend(searchWrap);
        if (listWrap.parentElement !== menu) menu.appendChild(listWrap);
        listEl.innerHTML = "";
      } else {
        for (const ch of Array.from(menu.children)) {
          if (ch !== searchWrap) ch.remove();
        }
        if (searchWrap.parentElement !== menu) menu.prepend(searchWrap);
      }
    } else {
      menu.innerHTML = "";
    }
    menu.setAttribute("role", "listbox");
    menu.tabIndex = -1;

    const selectedKey = getSelectedKey();
    for (const o of opts) {
      const anyO = /** @type {any} */ (o);
      // Опциональные "заголовки групп" (для списка упражнений при «Раздел = Все»)
      if (anyO?.group === true || String(o.key ?? "").startsWith("__group:")) {
        const groupEl = document.createElement("div");
        groupEl.className = "exercise-group";
        groupEl.textContent = o.label;
        dest.appendChild(groupEl);
        continue;
      }
      const item = document.createElement("button");
      item.type = "button";
      item.className = "exercise-item";
      item.tabIndex = -1;
      item.dataset.value = o.key;
      item.classList.toggle("is-selected", o.key === selectedKey);

      if (catalogUi) {
        if (anyO.catalogAll) item.classList.add("exercise-item--catalog-all");
        const row = document.createElement("span");
        row.className = "exercise-item__row";
        if (anyO.catalogHot != null && anyO.catalogHot !== "") {
          const hotEl = document.createElement("span");
          hotEl.className = "exercise-item__hot";
          hotEl.textContent = `${String(anyO.catalogHot)} 🔥 `;
          row.appendChild(hotEl);
          const titleEl = document.createElement("span");
          titleEl.className = "exercise-item__title";
          titleEl.textContent = String(anyO.catalogTitle ?? "");
          row.appendChild(titleEl);
        } else {
          const titleEl = document.createElement("span");
          titleEl.className = "exercise-item__title";
          titleEl.textContent = String(anyO.catalogTitle ?? o.label ?? "");
          row.appendChild(titleEl);
        }
        item.appendChild(row);
      } else {
        item.textContent = o.label;
      }

      item.addEventListener("click", () => {
        btn.textContent = o.label;
        // Как PWA: сначала закрыть список, затем применить выбор.
        closeMenu();
        onSelect(o.key, o.label);
      });
      dest.appendChild(item);
    }
    updateCatalogScrollNav();
  };

  const applyCatalogSearch = () => {
    if (!searchOpts || !searchInput) return;
    if (searchInput.classList.contains("is-empty-flash")) return;
    searchQuery = searchInput.value;
    searchOpts.onQueryChange?.(searchQuery);
    const exact = searchQuery.trim();
    if (typeof searchOpts.selectExactHot === "function" && /^\d+$/.test(exact)) {
      const hotKey = searchOpts.selectExactHot(exact);
      if (hotKey) {
        clearEmptyFlash();
        const label = getOptions().find?.((x) => x.key === hotKey)?.label || exact;
        closeMenu();
        onSelect(hotKey, label);
        return;
      }
    }
    rebuildItems();
    const host = scrollHost();
    host.scrollTop = 0;
    const hasQuery = exact !== "";
    setActiveIndex(hasQuery && items().length > 1 ? 1 : 0, { scrollIntoView: false });
    updateCatalogScrollNav();
    if (catalogUi && exact && !catalogOptionsHaveItems(searchOpts.getOptions(searchQuery))) {
      flashEmptySearch(exact);
      return;
    }
    clearEmptyFlash();
    try {
      searchInput.focus({ preventScroll: true });
      const len = searchInput.value.length;
      searchInput.setSelectionRange(len, len);
    } catch {
      /* ignore */
    }
  };

  /**
   * @param {number} idx
   * @param {{ scrollIntoView?: boolean }} [opts]
   */
  const setActiveIndex = (idx, opts = {}) => {
    const scrollIntoView = opts.scrollIntoView !== false;
    const all = items();
    if (all.length === 0) return;
    const i = Math.max(0, Math.min(all.length - 1, idx));
    for (const el of all) el.classList.remove("is-active");
    const el = all[i];
    el.classList.add("is-active");
    if (scrollIntoView) el.scrollIntoView({ block: "nearest" });
  };

  let keyboardNav = false;
  /** @param {boolean} on */
  const setKeyboardNav = (on) => {
    keyboardNav = on;
    menu.classList.toggle("is-keyboard-nav", on);
  };

  let lastPointerX = 0;
  let lastPointerY = 0;

  const syncActiveUnderPointer = () => {
    if (menu.hidden) return;
    if (keyboardNav) return;
    const hit = document.elementFromPoint(lastPointerX, lastPointerY);
    const row = hit instanceof Element ? hit.closest(".exercise-item") : null;
    if (!(row instanceof HTMLButtonElement)) return;
    const all = items();
    const idx = all.indexOf(row);
    if (idx < 0) return;
    setActiveIndex(idx, { scrollIntoView: false });
  };

  /** @param {PointerEvent} e */
  const onMenuPointerMove = (e) => {
    if (menu.hidden) return;
    if (keyboardNav) setKeyboardNav(false);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    syncActiveUnderPointer();
  };

  /** @param {PointerEvent} e */
  const onMenuPointerOver = (e) => {
    if (menu.hidden) return;
    if (keyboardNav) setKeyboardNav(false);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    const t = e.target instanceof Element ? e.target : null;
    const row = t?.closest(".exercise-item");
    if (!(row instanceof HTMLButtonElement)) return;
    const all = items();
    const idx = all.indexOf(row);
    if (idx < 0) return;
    setActiveIndex(idx, { scrollIntoView: false });
  };

  const onMenuPointerLeave = () => {
    if (menu.hidden) return;
    if (keyboardNav) return;
    const all = items();
    const selectedKey = getSelectedKey();
    const selectedIdx = all.findIndex((x) => x instanceof HTMLElement && x.dataset.value === selectedKey);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0, { scrollIntoView: false });
  };

  const open = () => {
    if (btn.disabled) return;
    closeAppMainMenuFromDom();
    closeOthers?.();
    if (searchOpts && searchInput) {
      clearEmptyFlash();
      searchQuery = searchOpts.getQuery ? String(searchOpts.getQuery() ?? "") : searchQuery;
      searchInput.value = searchQuery;
    }
    rebuildItems();
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    syncCatalogMenuHeight();

    const all = items();
    const selectedKey = getSelectedKey();
    const selectedIdx = all.findIndex((x) => x instanceof HTMLElement && x.dataset.value === selectedKey);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    menu.tabIndex = 0;
    if (searchInput) searchInput.focus({ preventScroll: true });
    else menu.focus({ preventScroll: true });
    if (catalogUi) syncSearchMicIcon();
    setKeyboardNav(false);
    syncAppPickerBackdrop();
    requestAnimationFrame(() => {
      syncCatalogMenuHeight();
      updateCatalogScrollNav();
    });
  };

  if (catalogUi) {
    window.addEventListener(
      "resize",
      () => {
        if (menu.hidden) return;
        syncCatalogMenuHeight();
        updateCatalogScrollNav();
      },
      { passive: true },
    );
    searchGoBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      applyCatalogSearch();
    });
    const micIconUrl = async (rel) => {
      try {
        const u = await window.bisa.getSharedAssetUrl(rel);
        if (u) return u;
      } catch {
        /* ignore */
      }
      return rel;
    };
    syncSearchMicIcon = () => {
      if (!searchMicBtn) return;
      const img = searchMicBtn.querySelector("img");
      const listening = Boolean(window.BTCA_VOICE && window.BTCA_VOICE.isListening()) || voiceBusy;
      const fieldActive = Boolean(searchInput && document.activeElement === searchInput);
      const icon = listening
        ? "assets/branding/micr_3_.png"
        : fieldActive
          ? "assets/branding/micr_1_.png"
          : "assets/branding/micr_0_.png";
      if (img) {
        img.dataset.btcaRel = icon;
        void micIconUrl(icon).then((u) => {
          if (img.dataset.btcaRel === icon) img.src = u;
        });
      }
      searchMicBtn.classList.toggle("is-ready", !listening && fieldActive);
      searchMicBtn.classList.toggle("is-listening", listening);
      searchMicBtn.setAttribute("aria-pressed", listening ? "true" : "false");
    };
    const finishVoiceSearch = (rawText) => {
      voiceBusy = false;
      if (!searchInput || !searchInput.isConnected || menu.hidden) {
        syncSearchMicIcon();
        return;
      }
      let phrase = String(rawText || "").trim();
      if (window.BTCA_VOICE && typeof window.BTCA_VOICE.normalizeSearchPhrase === "function") {
        phrase = window.BTCA_VOICE.normalizeSearchPhrase(phrase);
      }
      if (phrase) {
        clearEmptyFlash();
        searchInput.value = phrase;
      }
      syncSearchMicIcon();
      if (phrase) applyCatalogSearch();
      else {
        try {
          searchInput.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
        syncSearchMicIcon();
      }
    };
    const stopVoiceAndSearch = () => {
      if (!voiceBusy && !(window.BTCA_VOICE && window.BTCA_VOICE.isListening())) return;
      voiceBusy = true;
      if (!window.BTCA_VOICE) {
        voiceBusy = false;
        syncSearchMicIcon();
        return;
      }
      window.BTCA_VOICE.stop().then((text) => {
        finishVoiceSearch(text);
      }).catch(() => {
        voiceBusy = false;
        syncSearchMicIcon();
      });
    };
    searchMicBtn?.addEventListener("pointerdown", (e) => {
      e.preventDefault();
    });
    searchMicBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!searchInput) return;
      if (voiceBusy || (window.BTCA_VOICE && window.BTCA_VOICE.isListening())) {
        stopVoiceAndSearch();
        return;
      }
      if (document.activeElement !== searchInput) {
        try {
          searchInput.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
        syncSearchMicIcon();
        return;
      }
      clearEmptyFlash();
      searchInput.value = "";
      searchQuery = "";
      searchOpts?.onQueryChange?.("");
      rebuildItems();
      scrollHost().scrollTop = 0;
      setActiveIndex(0, { scrollIntoView: false });
      updateCatalogScrollNav();
      if (!window.BTCA_VOICE) return;
      voiceBusy = true;
      syncSearchMicIcon();
      window.BTCA_VOICE.start({
        onPartial: (text) => {
          if (!searchInput || !searchInput.isConnected || menu.hidden) return;
          let shown = String(text || "").trim();
          if (window.BTCA_VOICE && typeof window.BTCA_VOICE.normalizeSearchPhrase === "function") {
            shown = window.BTCA_VOICE.normalizeSearchPhrase(shown);
          }
          if (!shown) return;
          clearEmptyFlash();
          searchInput.value = shown;
        },
        onSilence: () => {
          if (!voiceBusy && !(window.BTCA_VOICE && window.BTCA_VOICE.isListening())) return;
          stopVoiceAndSearch();
        },
      }).then(() => {
        voiceBusy = Boolean(window.BTCA_VOICE && window.BTCA_VOICE.isListening());
        syncSearchMicIcon();
      }).catch(() => {
        voiceBusy = false;
        syncSearchMicIcon();
        try {
          searchInput.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
      });
    });
    searchInput?.addEventListener("focus", () => syncSearchMicIcon());
    searchInput?.addEventListener("blur", () => {
      window.setTimeout(() => syncSearchMicIcon(), 0);
    });
    if (window.BTCA_VOICE && typeof window.BTCA_VOICE.preload === "function") {
      window.BTCA_VOICE.preload();
    }
    syncSearchMicIcon();
    searchInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        applyCatalogSearch();
      }
    });
    listEl?.addEventListener("scroll", () => updateCatalogScrollNav(), { passive: true });
    scrollDownBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!listEl) return;
      listEl.scrollTo({ top: Math.max(0, listEl.scrollHeight - listEl.clientHeight), behavior: "smooth" });
      window.setTimeout(updateCatalogScrollNav, 0);
      window.setTimeout(updateCatalogScrollNav, 320);
    });
    scrollUpBtn?.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!listEl) return;
      listEl.scrollTo({ top: 0, behavior: "smooth" });
      window.setTimeout(updateCatalogScrollNav, 0);
      window.setTimeout(updateCatalogScrollNav, 320);
    });
  } else {
    searchInput?.addEventListener("input", () => {
      searchQuery = searchInput.value;
      searchOpts?.onQueryChange?.(searchQuery);
      rebuildItems();
      const hasQuery = searchQuery.trim() !== "";
      setActiveIndex(hasQuery && items().length > 1 ? 1 : 0, { scrollIntoView: false });
      menu.scrollTop = 0;
    });
  }

  menu.addEventListener("pointermove", onMenuPointerMove);
  menu.addEventListener("pointerover", onMenuPointerOver);
  /** Колесо: capture на .exercise-picker — иначе `.nav-cards-scroll` ниже по слою перехватывает колесо. */
  const picker = btn.closest(".exercise-picker");
  /** @param {WheelEvent} e */
  const onPickerWheelCapture = (e) => {
    if (menu.hidden) return;
    const t = e.target instanceof Node ? e.target : null;
    if (!t || (t !== menu && !menu.contains(t))) return;
    e.preventDefault();
    e.stopPropagation();
    const host = scrollHost();
    host.scrollTop += e.deltaY;
    updateCatalogScrollNav();
    if (!keyboardNav) {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => syncActiveUnderPointer());
      });
    }
  };
  picker?.addEventListener("wheel", onPickerWheelCapture, { passive: false, capture: true });
  menu.addEventListener("pointerleave", onMenuPointerLeave);

  btn.addEventListener("click", () => {
    if (!menu.hidden) closeMenu();
    else open();
  });

  registerNavPickerOutsideClose(() => closeMenu());

  menu.addEventListener("keydown", (e) => {
    if (menu.hidden) return;

    if (e.key === "Escape") {
      e.preventDefault();
      closeMenu();
      btn.focus({ preventScroll: true });
      return;
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setKeyboardNav(true);
      const all = items();
      let current = all.findIndex((x) => x.classList.contains("is-active"));
      if (current < 0) {
        const selectedKey = getSelectedKey();
        current = all.findIndex((x) => x instanceof HTMLElement && x.dataset.value === selectedKey);
        if (current < 0) current = 0;
      }
      const next = e.key === "ArrowDown" ? current + 1 : current - 1;
      setActiveIndex(next < 0 ? 0 : next >= all.length ? all.length - 1 : next);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const active = menu.querySelector(".exercise-item.is-active");
      if (active instanceof HTMLButtonElement) active.click();
    }
  });

  closeMenu();
  return closeMenu;
}

/**
 * Подогнать фиксированную ширину выпадающих кнопок под самую длинную подпись.
 * @param {(HTMLElement|null|undefined)[]} hosts
 * @param {{ key: string, label: string }[][]} optionSets
 * @param {{ minOuterWidth?: number, horizontalPad?: number }} [opts]
 */
function setNavFilterPickersFixedWidth(hosts, optionSets, opts) {
  const validHosts = hosts.filter((h) => h instanceof HTMLElement);
  if (validHosts.length === 0) return;

  const minOuter = opts && typeof opts.minOuterWidth === "number" ? opts.minOuterWidth : 200;
  const horizontalPad = opts && typeof opts.horizontalPad === "number" ? opts.horizontalPad : 2;

  const measurer = document.createElement("button");
  measurer.type = "button";
  measurer.className = "exercise-btn";
  measurer.style.position = "absolute";
  measurer.style.visibility = "hidden";
  measurer.style.left = "-99999px";
  measurer.style.top = "0";
  measurer.style.width = "auto";
  document.body.appendChild(measurer);

  let maxW = 0;
  for (const opts of optionSets) {
    for (const o of opts) {
      measurer.textContent = o.label;
      const w = Math.ceil(measurer.getBoundingClientRect().width);
      if (w > maxW) maxW = w;
    }
  }

  measurer.remove();

  const fixed = Math.max(minOuter, maxW + horizontalPad);
  for (const h of validHosts) h.style.width = `${fixed}px`;
}

/** @param {string|number} value */
function navCardAssetRelForValue(value) {
  return exerciseImageRelPath(value) || "assets/level3/exercises/chapter1/1-1.jpg";
}

/** URL `gal.png` для кнопки «Активно» на листе «Упражнения». */
let navPickGalUrlCached = "";
async function ensureNavPickGalUrl() {
  if (navPickGalUrlCached) return navPickGalUrlCached;
  try {
    const u = await window.bisa?.getSharedAssetUrl?.("assets/branding/gal.png");
    navPickGalUrlCached = u || "assets/branding/gal.png";
  } catch {
    navPickGalUrlCached = "assets/branding/gal.png";
  }
  return navPickGalUrlCached;
}

/**
 * Активное упражнение: gal.png + «Активно» (чёрный); иначе 🎯 «Выбрать».
 * Строка вверху видимой части кнопки; иконка по вертикали по центру текста.
 * @param {HTMLButtonElement} btn
 * @param {boolean} consumed
 * @param {string} [galUrl]
 */
function setNavPickButtonConsumed(btn, consumed, galUrl) {
  btn.classList.toggle("nav-pick-btn--consumed", consumed);
  /* Не disabled: в Electron/Chromium :disabled мутит <img>. Блокируем через aria + CSS. */
  btn.disabled = false;
  btn.setAttribute("aria-disabled", consumed ? "true" : "false");
  btn.tabIndex = consumed ? -1 : 0;
  let row = /** @type {HTMLElement|null} */ (btn.querySelector(".nav-pick-btn__row"));
  let icon = /** @type {HTMLElement|null} */ (btn.querySelector(".nav-pick-btn__icon"));
  let text = /** @type {HTMLElement|null} */ (btn.querySelector(".nav-pick-btn__text"));
  if (!row || !icon || !text) {
    btn.textContent = "";
    row = document.createElement("span");
    row.className = "nav-pick-btn__row";
    icon = document.createElement("span");
    icon.className = "nav-pick-btn__icon";
    icon.setAttribute("aria-hidden", "true");
    text = document.createElement("span");
    text.className = "nav-pick-btn__text";
    row.append(icon, text);
    btn.appendChild(row);
  }
  if (consumed) {
    const src = galUrl || navPickGalUrlCached || "assets/branding/gal.png";
    icon.innerHTML =
      `<img class="nav-pick-btn__gal" src="${escapeHtml(src)}" alt="" draggable="false" decoding="async">`;
    const galImg = /** @type {HTMLImageElement|null} */ (icon.querySelector(".nav-pick-btn__gal"));
    /* Win: 19px, файл assets/branding/gal.png как есть; слот 15px как у «Выбрать». */
    if (galImg) {
      galImg.style.width = "19px";
      galImg.style.height = "19px";
      galImg.style.opacity = "1";
      galImg.style.filter = "none";
      galImg.style.objectFit = "contain";
      galImg.style.display = "block";
      galImg.style.marginTop = "-2px";
    }
    icon.style.width = "19px";
    icon.style.height = "15px";
    icon.style.overflow = "visible";
    text.textContent = "Активно";
  } else {
    icon.removeAttribute("style");
    icon.textContent = "🎯";
    text.textContent = "Выбрать";
  }
}

/**
 * @param {{ value: string|number, label: string, section: string }} it
 * @param {HTMLImageElement} img
 */
function buildNavCardObject(it, img) {
  const wrap = document.createElement("div");
  wrap.className = "nav-card is-loading";
  wrap.dataset.value = optionValueForB5(it.value);
  wrap.dataset.section = it.section;

  const top = document.createElement("div");
  top.className = "nav-card-top";

  const pickBtn = document.createElement("button");
  pickBtn.type = "button";
  pickBtn.className = "nav-pick-btn";
  setNavPickButtonConsumed(pickBtn, false);
  pickBtn.addEventListener("click", async () => {
    if (pickBtn.classList.contains("nav-pick-btn--consumed") || pickBtn.getAttribute("aria-disabled") === "true") {
      return;
    }
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
    if (!sel) return;
    const v = optionValueForB5(it.value);
    if (![...sel.options].some((o) => o.value === v)) return;
    const galUrl = await ensureNavPickGalUrl();
    setNavPickButtonConsumed(pickBtn, true, galUrl);
    sel.value = v;
    sel.dispatchEvent(new Event("change"));
    // По ТЗ «Выбрать» с листа «Упражнения»:
    // 1) прокрутить вверх к началу картинки выбранного упражнения
    // 2) пауза 1.5s
    // 3) перейти на «Форму».
    try {
      img.scrollIntoView({ block: "start", inline: "nearest", behavior: "smooth" });
    } catch {
      /* ignore */
    }
    await new Promise((r) => window.setTimeout(r, 1500));
    activateL2PaneFn?.("forma");
  });

  top.appendChild(pickBtn);

  const frame = document.createElement("div");
  frame.className = "nav-card-frame";

  img.alt = "";
  img.decoding = "async";
  img.draggable = false;

  frame.appendChild(img);

  const inner = document.createElement("div");
  inner.className = "nav-card-inner";
  inner.style.visibility = "hidden";
  inner.append(top, frame);
  wrap.appendChild(inner);

  return { el: wrap, img, pickBtn };
}

/**
 * @param {HTMLElement} wrap
 * @param {HTMLImageElement} img
 */
function wireNavCardImageReveal(wrap, img) {
  const inner = /** @type {HTMLElement|null} */ (wrap.querySelector(".nav-card-inner"));
  if (inner) inner.style.visibility = "hidden";

  let settled = false;
  const showCard = async () => {
    if (settled) return;
    settled = true;
    try {
      /* decode() на отдельных JPG в Electron иногда не резолвится — без таймаута карточка вечно is-loading. */
      if (img.complete && img.naturalWidth > 0 && typeof img.decode === "function") {
        await Promise.race([
          img.decode().catch(() => {}),
          new Promise((resolve) => window.setTimeout(resolve, 1200)),
        ]);
      }
    } catch {
      /* decode необязателен / повреждённый файл */
    }
    requestAnimationFrame(() => {
      if (inner) inner.style.visibility = "visible";
      wrap.classList.remove("is-loading");
    });
  };

  /** Если file:// уже в кэше, load может не прийти после поздней установки src. */
  const armReveal = () => {
    img.addEventListener("load", () => void showCard(), { once: true });
    img.addEventListener("error", () => void showCard(), { once: true });
    if (img.complete && (img.naturalWidth > 0 || (img.getAttribute("src") || "").trim())) {
      void showCard();
    }
  };

  const mustHaveImage = (img.dataset.btcaHasUrl ?? "").trim() === "1";
  const deferredAttr = (img.getAttribute("data-btca-src") ?? img.dataset.btcaSrc ?? "").trim();
  const pendingLazy = (img.dataset.btcaPending ?? "").trim() === "1";
  if (deferredAttr || pendingLazy) {
    armReveal();
    return;
  }

  armReveal();

  if (mustHaveImage) {
    if (img.complete && img.naturalWidth > 0) void showCard();
    return;
  }

  if (!(img.getAttribute("src") || "").trim()) void showCard();
}

/**
 * Сетка карточек упражнений (лист «Упражнения», База).
 * @param {HTMLElement} cards
 * @param {HTMLElement|null} cardsScroll
 */
async function mountNavExerciseCards(cards, cardsScroll) {
  const all = await navExerciseItems();
  /** @type {{ it: { value: string|number, label: string, section: string }, el: HTMLElement, img: HTMLImageElement, pickBtn: HTMLButtonElement }[]} */
  const objects = [];

  cards.innerHTML = "";

  const allRels = all.map((it) => navCardAssetRelForValue(it.value));
  /* Только уже распакованные; недостающие exercises — по видимым блокам (ensure). */
  const urlMap = await resolveSharedAssetUrls(allRels);

  /** @type {Map<string, HTMLImageElement>} */
  const imgByValue = new Map();

  for (let idx = 0; idx < all.length; idx += 1) {
    const it = all[idx];
    const valueKey = optionValueForB5(it.value);
    const rel = navCardAssetRelForValue(it.value);
    const url = urlMap.get(rel) ?? null;

    const preImg = new Image();
    preImg.decoding = "async";
    preImg.draggable = false;
    preImg.alt = "";
    preImg.dataset.btcaRel = rel;
    if (url) {
      preImg.dataset.btcaHasUrl = "1";
      if (idx < NAV_EXERCISE_IMG_EAGER_COUNT) {
        preImg.loading = "eager";
        preImg.src = url;
      } else {
        preImg.dataset.btcaSrc = url;
      }
    } else if (idx < NAV_EXERCISE_IMG_EAGER_COUNT) {
      preImg.dataset.btcaPending = "1";
    } else {
      preImg.dataset.btcaPending = "1";
    }

    imgByValue.set(valueKey, preImg);
  }

  const frag = document.createDocumentFragment();
  for (const it of all) {
    const valueKey = optionValueForB5(it.value);
    const preImg = imgByValue.get(valueKey) ?? new Image();
    const obj = buildNavCardObject(it, preImg);

    frag.appendChild(obj.el);
    objects.push({ it, el: obj.el, img: obj.img, pickBtn: obj.pickBtn });
  }
  cards.appendChild(frag);

  for (const o of objects) {
    wireNavCardImageReveal(o.el, o.img);
  }

  /**
   * Подгрузить src для видимых img: готовый file:// или ленивый ensure из zip.
   * Карточка остаётся в `is-loading`, пока картинка не придёт (понятно без лишнего текста).
   * @param {HTMLImageElement[]} imgs
   */
  /**
   * @param {HTMLImageElement} im
   * @param {string} url
   */
  const assignNavCardImageSrc = (im, url) => {
    im.dataset.btcaHasUrl = "1";
    delete im.dataset.btcaPending;
    delete im.dataset.btcaSrc;
    if ((im.getAttribute("src") || "") === url && im.complete) {
      im.dispatchEvent(new Event("load"));
      return;
    }
    im.src = url;
    if (im.complete && im.naturalWidth > 0) {
      im.dispatchEvent(new Event("load"));
    }
  };

  const materializeNavCardImages = async (imgs) => {
    const list = imgs.filter((im) => im instanceof HTMLImageElement);
    if (!list.length) return;

    /** @type {string[]} */
    const ensureRels = [];
    for (const im of list) {
      const ready = (im.dataset.btcaSrc || "").trim();
      if (ready) {
        assignNavCardImageSrc(im, ready);
        continue;
      }
      if ((im.getAttribute("src") || "").trim()) {
        delete im.dataset.btcaPending;
        if (im.complete) im.dispatchEvent(new Event("load"));
        continue;
      }
      const rel = (im.dataset.btcaRel || "").trim();
      if (rel) ensureRels.push(rel);
    }

    if (ensureRels.length) {
      const ensured = await ensureSharedAssetUrls(ensureRels);
      for (const im of list) {
        if ((im.getAttribute("src") || "").trim()) {
          if (im.complete) im.dispatchEvent(new Event("load"));
          continue;
        }
        const rel = (im.dataset.btcaRel || "").trim();
        const url = rel ? ensured.get(rel) : null;
        delete im.dataset.btcaPending;
        if (url) {
          assignNavCardImageSrc(im, url);
        } else {
          /* Нет файла — снять loading-состояние через error/reveal. */
          im.dispatchEvent(new Event("error"));
        }
      }
    }
  };

  /** @type {IntersectionObserver|null} */
  let navLazyImageObserver = null;

  const scrollRoot = cardsScroll instanceof HTMLElement ? cardsScroll : null;

  const eagerImgs = objects
    .slice(0, NAV_EXERCISE_IMG_EAGER_COUNT)
    .map((o) => o.img)
    .filter((im) => im.dataset.btcaPending === "1" || im.dataset.btcaSrc);
  await materializeNavCardImages(eagerImgs);

  if (scrollRoot) {
    navLazyImageObserver = new IntersectionObserver(
      (entries) => {
        /** @type {HTMLImageElement[]} */
        const batch = [];
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const im = /** @type {HTMLImageElement} */ (entry.target);
          navLazyImageObserver?.unobserve(im);
          if (im.dataset.btcaSrc || im.dataset.btcaPending === "1" || im.dataset.btcaRel) {
            batch.push(im);
          }
        }
        if (batch.length) void materializeNavCardImages(batch);
      },
      { root: scrollRoot, rootMargin: "320px 0px", threshold: 0.01 },
    );
    for (const o of objects) {
      if (o.img.dataset.btcaSrc || o.img.dataset.btcaPending === "1") {
        navLazyImageObserver.observe(o.img);
      }
    }
  } else {
    const rest = objects
      .slice(NAV_EXERCISE_IMG_EAGER_COUNT)
      .map((o) => o.img)
      .filter((im) => im.dataset.btcaPending === "1" || im.dataset.btcaSrc);
    await materializeNavCardImages(rest);
  }

  return { objects, all, navLazyImageObserver, materializeNavCardImages };
}

/**
 * Лист «Упражнения»: карточки упражнений и фильтры.
 * @param {NavPaneDomIds} [ids]
 */
function wireNavPane(ids = NAV_PANE_IDS_DEFAULT) {
  const cards = document.getElementById(ids.cards);
  const cardsScroll = document.getElementById(ids.cardsScroll);
  const status = document.getElementById(ids.status);
  const sectionBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById(ids.sectionBtn));
  const sectionMenu = document.getElementById(ids.sectionMenu);
  const sectionFilter = document.getElementById(ids.sectionFilter);
  const exerciseBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById(ids.exerciseBtn));
  const exerciseMenu = document.getElementById(ids.exerciseMenu);
  const exerciseFilter = document.getElementById(ids.exerciseFilter);
  if (!cards || !status) return Promise.resolve();

  /** @type {{ it: { value: string|number, label: string, section: string }, el: HTMLElement, img: HTMLImageElement, pickBtn: HTMLButtonElement }[]} */
  const objects = [];

  /** Все упражнения для листа «Упражнения» (пересобирается при смене уровня 1/2). */
  /** @type {{ value: string|number, label: string, section: string }[]} */
  let navAllItems = [];

  /** Опции выпадающего «Раздел» (мутабельно). */
  /** @type {{ key: string, label: string }[]} */
  const sectionOptions = [];

  const rebuildNavSectionOptions = () => {
    sectionOptions.length = 0;
    sectionOptions.push({ key: "all", label: "Все" });
    const sectionsPresent = new Set();
    for (const it of navAllItems) {
      if (it.section && it.section !== "—") sectionsPresent.add(it.section);
    }
    for (const sec of NAV_TRAINING_KIND_ORDER) {
      if (!sectionsPresent.has(sec)) continue;
      sectionOptions.push({ key: sec, label: sec });
    }
    const extraSections = [...sectionsPresent].filter((s) => !NAV_TRAINING_KIND_ORDER.includes(s));
    extraSections.sort((a, b) => a.localeCompare(b, "ru"));
    for (const sec of extraSections) {
      sectionOptions.push({ key: sec, label: sec });
    }
  };

  /** Отложенная подгрузка `src` для картинок ниже первого экрана списка листа «Упражнения». */
  /** @type {IntersectionObserver|null} */
  let navLazyImageObserver = null;
  /** @type {(imgs: HTMLImageElement[]) => Promise<void>} */
  let materializeNavCardImages = async () => {};

  /** @type {() => void} */
  let refreshNavPickButtons = () => { };

  const syncNavCardImageClickable = () => {
    const hot = activeExerciseValue === "all";
    for (const o of objects) {
      o.el.classList.toggle("is-nav-image-hot", hot && !o.el.classList.contains("is-hidden"));
      const frame = /** @type {HTMLElement|null} */ (o.el.querySelector(".nav-card-frame"));
      if (frame) {
        if (hot) {
          frame.setAttribute("role", "button");
          frame.setAttribute(
            "aria-label",
            `Упражнение ${String(o.it.label ?? o.it.value)}`,
          );
          frame.tabIndex = 0;
        } else {
          frame.removeAttribute("role");
          frame.removeAttribute("aria-label");
          frame.tabIndex = -1;
        }
      }
    }
  };

  /** Выбор конкретного упражнения в фильтрах листа (без перехода на «Форму»). */
  const selectNavExerciseByValue = (key, label) => {
    if (key === "all") return;
    activeExerciseValue = key;
    if (exerciseBtn) exerciseBtn.textContent = label;
    if (getAppTrainingLevel() !== 1 && activeSectionKey === "all") {
      const b5 = b5FromSelectValue(key);
      const secName = exerciseSectionName(b5);
      activeSectionKey = secName === "—" ? "all" : secName;
      if (sectionBtn) sectionBtn.textContent = activeSectionKey === "all" ? "Все" : activeSectionKey;
    }
    applyNavFilters();
    refreshNavPickButtons();
    syncNavCardImageClickable();
    schedulePersistUiState();
    syncNavScrollBtns();
  };

  const wireNavCardImageClicks = () => {
    for (const o of objects) {
      const frame = /** @type {HTMLElement|null} */ (o.el.querySelector(".nav-card-frame"));
      if (!frame || frame.dataset.btcaNavImgWired === "1") continue;
      frame.dataset.btcaNavImgWired = "1";
      const activate = () => {
        if (!o.el.classList.contains("is-nav-image-hot")) return;
        const key = optionValueForB5(o.it.value);
        const label = String(o.it.label ?? key).trim() || key;
        selectNavExerciseByValue(key, label);
        requestAnimationFrame(() => scrollNavToTop());
      };
      frame.addEventListener("click", (e) => {
        if (!o.el.classList.contains("is-nav-image-hot")) return;
        e.preventDefault();
        activate();
      });
      frame.addEventListener("keydown", (e) => {
        if (!o.el.classList.contains("is-nav-image-hot")) return;
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        activate();
      });
    }
  };

  /** Видимость карточек: при выбранном упражнении — только оно; иначе при выбранном разделе — все карточки раздела; иначе — все. */
  const applyNavFilters = () => {
    const q = "";
    for (const o of objects) {
      let ok = true;
      if (activeExerciseValue !== "all") {
        ok = optionValueForB5(o.it.value) === activeExerciseValue;
      } else if (activeSectionKey !== "all" && getAppTrainingLevel() !== 1) {
        ok = o.it.section === activeSectionKey;
      }
      const okQuery =
        !q ||
        String(o.it.label).toLowerCase().includes(q) ||
        String(o.it.value).toLowerCase().includes(q);
      o.el.classList.toggle("is-hidden", !(ok && okQuery));
    }
    // Карточки с `is-hidden` имеют `display:none` — Observer их не видит.
    // После снятия скрытия подгружаем видимые (готовый URL или ленивый ensure).
    /** @type {HTMLImageElement[]} */
    const toMaterialize = [];
    for (const o of objects) {
      if (o.el.classList.contains("is-hidden")) continue;
      const im = o.img;
      const deferred = (im.dataset.btcaSrc ?? "").trim();
      const pending = (im.dataset.btcaPending ?? "").trim() === "1";
      if (!deferred && !pending) continue;
      toMaterialize.push(im);
      try {
        navLazyImageObserver?.unobserve(im);
      } catch {
        /* ignore */
      }
    }
    if (toMaterialize.length) {
      void materializeNavCardImages(toMaterialize);
    }
    syncNavCardImageClickable();
  };

  /** @type {string} */
  let activeSectionKey = "all";
  /** @type {string} */
  let activeExerciseValue = "all";

  const navUpBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnNavUp"));
  const navDownBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnNavDown"));
  const navUpImg = /** @type {HTMLImageElement|null} */ (document.getElementById("navUpImg"));
  const navDownImg = /** @type {HTMLImageElement|null} */ (document.getElementById("navDownImg"));

  const scrollState = (sc) => {
    if (!(sc instanceof HTMLElement)) return { up: false, down: false };
    const max = sc.scrollHeight - sc.clientHeight;
    const canDown = max > 1 && sc.scrollTop < max - 1;
    const canUp = max > 1 && sc.scrollTop > 1;
    return { up: canUp, down: canDown };
  };

  const syncNavScrollBtns = () => {
    const onNav = activeL2Pane === "nav";
    const infoOpen = document.body.classList.contains("is-sheet-info-open");
    const arrowsCtx =
      getAppTrainingLevel() === 1
        ? activeExerciseValue === "all"
        : activeExerciseValue === "all" || activeSectionKey === "all";
    const ok = onNav && arrowsCtx && !infoOpen;
    const st = ok ? scrollState(cardsScroll) : { up: false, down: false };
    if (navUpBtn) navUpBtn.style.display = st.up ? "inline-flex" : "none";
    if (navDownBtn) navDownBtn.style.display = st.down ? "inline-flex" : "none";
  };

  const scrollNavToTop = () => {
    if (!(cardsScroll instanceof HTMLElement)) return;
    cardsScroll.scrollTo({ top: 0, left: 0, behavior: "smooth" });
    cardsScroll.focus({ preventScroll: true });
  };


  const syncNavExercisePickerWidthFromForma = () => {
    setFixedExerciseFilterWidthFromForma(exerciseFilter);
  };

  const init = async () => {
    showNavStatusExerciseActive();

    /** @type {any} */ (globalThis).btcaSyncNavScrollBtns = syncNavScrollBtns;
    syncNavScrollBtns();

    const resolveUpImg = async (img) => {
      if (!(img instanceof HTMLImageElement)) return;
      const attr = img.getAttribute("src") ?? "";
      if (String(attr).trim()) return;
      const rel = String(img.dataset.btcaRel ?? "assets/branding/up_list.png");
      try {
        const u = await window.bisa.getSharedAssetUrl(rel);
        if (u) img.src = u;
      } catch {
        /* ignore */
      }
      if (!img.src) img.src = rel;
    };
    await Promise.all([resolveUpImg(navUpImg), resolveUpImg(navDownImg)]);

    navUpBtn?.addEventListener("click", () => {
      if (!(cardsScroll instanceof HTMLElement)) return;
      cardsScroll.scrollTo({ top: 0, left: 0, behavior: "smooth" });
      cardsScroll.focus({ preventScroll: true });
    });
    navDownBtn?.addEventListener("click", () => {
      if (!(cardsScroll instanceof HTMLElement)) return;
      cardsScroll.scrollTo({ top: cardsScroll.scrollHeight, left: 0, behavior: "smooth" });
      cardsScroll.focus({ preventScroll: true });
    });

    cardsScroll?.addEventListener("scroll", () => syncNavScrollBtns(), { passive: true });
    window.addEventListener("resize", () => syncNavScrollBtns());

    navLazyImageObserver?.disconnect();
    navLazyImageObserver = null;

    const mounted = await mountNavExerciseCards(cards, cardsScroll);
    navLazyImageObserver = mounted.navLazyImageObserver;
    materializeNavCardImages = mounted.materializeNavCardImages;

    objects.length = 0;
    for (const o of mounted.objects) objects.push(o);
    navAllItems = mounted.all;
    rebuildNavSectionOptions();

    // По умолчанию показываем всё (в будущем фильтры будут просто менять видимость этих объектов)
    activeSectionKey = "all";
    activeExerciseValue = "all";
    applyNavFilters();
    syncNavScrollBtns();
    wireNavCardImageClicks();

    refreshNavPickButtons = () => {
      const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
      const current = sel && sel.value ? String(sel.value) : "";
      void ensureNavPickGalUrl().then((galUrl) => {
        for (const o of objects) {
          const v = optionValueForB5(o.it.value);
          const isFormActive = current !== "" && v === current;
          setNavPickButtonConsumed(o.pickBtn, isFormActive, galUrl);
        }
      });
    };

    /** Синхронизировать фильтры «Раздел» / «Упражнение» и карточки с выбранным упражнением на листе «Форма». */
    const syncNavFiltersFromFormSelect = () => {
      const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
      if (!sel || !sectionBtn || !exerciseBtn) {
        refreshNavPickButtons();
        return;
      }
      const b5 = b5FromSelectValue(sel.value);
      if (b5 === "" || b5 === undefined || b5 === null) {
        activeSectionKey = "all";
        activeExerciseValue = "all";
        sectionBtn.textContent = "Все";
        exerciseBtn.textContent = "Все";
      } else if (getAppTrainingLevel() === 1) {
        activeSectionKey = "all";
        activeExerciseValue = optionValueForB5(b5);
        sectionBtn.textContent = "Все";
        const lab = (sel.selectedOptions?.[0]?.textContent ?? String(b5)).trim();
        exerciseBtn.textContent = lab || "Все";
      } else {
        const secName = exerciseSectionName(b5);
        activeSectionKey = secName === "—" ? "all" : secName;
        activeExerciseValue = optionValueForB5(b5);
        sectionBtn.textContent = activeSectionKey === "all" ? "Все" : activeSectionKey;
        const lab = (sel.selectedOptions?.[0]?.textContent ?? String(b5)).trim();
        exerciseBtn.textContent = lab || "Все";
      }
      applyNavFilters();
      refreshNavPickButtons();
      syncNavScrollBtns();
      scrollNavToTop();
    };

    /** Динамический список «Упражнение»: упражнения с учётом выбранного раздела.
     * Правило:
     * - если «Раздел» = «Все» → строка «Все» в списке «Упражнение» НЕ показывается
     * - иначе → первая строка списка «Упражнение» = «Все»
     */
    const buildExerciseOptions = () => {
      /** @type {{ key: string, label: string, group?: boolean }[]} */
      const opts = [];

      if (getAppTrainingLevel() === 1) {
        opts.push({ key: "all", label: "Все" });
        for (const it of navAllItems) {
          const v = optionValueForB5(it.value);
          opts.push({ key: v, label: String(it.label ?? v) });
        }
        return opts;
      }

      // Если «Раздел = Все» → показываем ВСЕ упражнения, разделённые по разделам, без строки «Все».
      if (activeSectionKey === "all") {
        /** @type {Map<string, { key: string, label: string }[]>} */
        const bySection = new Map();
        for (const it of navAllItems) {
          const sec = String(it.section ?? "—") || "—";
          const v = optionValueForB5(it.value);
          const row = { key: v, label: String(it.label ?? v) };
          const arr = bySection.get(sec) ?? [];
          arr.push(row);
          bySection.set(sec, arr);
        }

        const secOrder = [
          ...NAV_TRAINING_KIND_ORDER.filter((s) => bySection.has(s)),
          ...[...bySection.keys()].filter((s) => !NAV_TRAINING_KIND_ORDER.includes(s)).sort((a, b) => a.localeCompare(b, "ru")),
        ];

        for (const sec of secOrder) {
          opts.push({ key: `__group:${sec}`, label: sec, group: true });
          for (const r of bySection.get(sec) ?? []) opts.push(r);
        }
        return opts;
      }

      // Иначе: вверху «Все», затем упражнения только выбранного раздела.
      opts.push({ key: "all", label: "Все" });
      const list = navAllItems.filter((it) => it.section === activeSectionKey);
      for (const it of list) {
        const v = optionValueForB5(it.value);
        opts.push({ key: v, label: String(it.label ?? v) });
      }
      return opts;
    };

    const getNavExerciseMenuSelectedKey = () => activeExerciseValue;

    /** @type {{ closeExercise: () => void, closeSection: () => void }} */
    const navPickerPair = {
      closeExercise: () => { },
      closeSection: () => { },
    };

    if (sectionBtn && sectionMenu) {
      navPickerPair.closeSection = wireNavExerciseLikePicker(
        sectionBtn,
        sectionMenu,
        () => sectionOptions,
        () => activeSectionKey,
        (key, label) => {
          activeSectionKey = key;
          sectionBtn.textContent = label;
          if (key === "all") {
            activeExerciseValue = "all";
            if (exerciseBtn) exerciseBtn.textContent = "Все";
          } else if (activeExerciseValue !== "all") {
            const still = buildExerciseOptions().some((o) => o.key === activeExerciseValue);
            if (!still) {
              activeExerciseValue = "all";
              if (exerciseBtn) exerciseBtn.textContent = "Все";
            }
          }
          applyNavFilters();
          refreshNavPickButtons();
          schedulePersistUiState();
          syncNavScrollBtns();
          scrollNavToTop();
        },
        () => navPickerPair.closeExercise()
      );
    }

    if (exerciseBtn && exerciseMenu) {
      navPickerPair.closeExercise = wireNavExerciseLikePicker(
        exerciseBtn,
        exerciseMenu,
        () => buildExerciseOptions(),
        getNavExerciseMenuSelectedKey,
        (key, label) => {
          if (key === "all") {
            // Принципиально: выбор «Все» в «Упражнение» НЕ должен менять «Раздел».
            activeExerciseValue = "all";
            exerciseBtn.textContent = "Все";
            applyNavFilters();
            refreshNavPickButtons();
            schedulePersistUiState();
            syncNavScrollBtns();
            scrollNavToTop();
          } else {
            selectNavExerciseByValue(key, label);
            scrollNavToTop();
          }
        },
        () => navPickerPair.closeSection()
      );
    }

    syncNavExercisePickerWidthFromForma();
    const sectionHostsForWidth =
      getAppTrainingLevel() === 1
        ? []
        : /** @type {HTMLElement[]} */ ([sectionFilter].filter((x) => x instanceof HTMLElement));
    setNavFilterPickersFixedWidth(sectionHostsForWidth, [sectionOptions]);
    syncNavExercisePickerWidthFromForma();
    window.addEventListener("resize", () => syncNavExercisePickerWidthFromForma(), { passive: true });

    btcaNavPaneFormSyncers.push(syncNavFiltersFromFormSelect);
    btcaNavExercisePickerWidthSyncers.push(syncNavExercisePickerWidthFromForma);
    publishBtcaNavSyncGlobals();
    syncNavFiltersFromFormSelect();

    const applyNavPickerStateFromSaved = (nav) => {
      if (!nav || typeof nav !== "object") return;
      const n = /** @type {Record<string, unknown>} */ (nav);
      const sk = typeof n.sectionKey === "string" ? n.sectionKey : "all";
      const ek0 = typeof n.exerciseKey === "string" ? n.exerciseKey : "all";
      const secOpt = sectionOptions.find((o) => o.key === sk);
      activeSectionKey = secOpt ? sk : "all";
      if (sectionBtn) sectionBtn.textContent = secOpt?.label ?? "Все";
      if (getAppTrainingLevel() === 1) {
        activeSectionKey = "all";
        if (sectionBtn) sectionBtn.textContent = "Все";
      }

      const opts = buildExerciseOptions();
      let ek = ek0;
      if (ek !== "all" && !opts.some((o) => o.key === ek)) ek = "all";
      activeExerciseValue = ek;
      // Если сохранено «Раздел = Все» и при этом выбрано конкретное упражнение — привести раздел к упражнению.
      if (getAppTrainingLevel() !== 1 && activeSectionKey === "all" && activeExerciseValue !== "all") {
        const b5 = b5FromSelectValue(activeExerciseValue);
        const secName = exerciseSectionName(b5);
        activeSectionKey = secName === "—" ? "all" : secName;
        if (sectionBtn) sectionBtn.textContent = activeSectionKey === "all" ? "Все" : activeSectionKey;
      }
      if (exerciseBtn) {
        if (ek === "all") exerciseBtn.textContent = "Все";
        else exerciseBtn.textContent = opts.find((o) => o.key === ek)?.label ?? "Все";
      }
      applyNavFilters();
      refreshNavPickButtons();
      syncNavScrollBtns();
    };

    if (ids.cards === "navCards") {
      /** @type {any} */ (globalThis).btcaGetNavPickerState = () => ({
        sectionKey: activeSectionKey,
        exerciseKey: activeExerciseValue,
      });
      /** @type {any} */ (globalThis).btcaApplyNavPickerState = applyNavPickerStateFromSaved;

      /** @type {any} */ (globalThis).btcaRemountNavExerciseCards = async () => {
        navLazyImageObserver?.disconnect();
        navLazyImageObserver = null;
        const mounted2 = await mountNavExerciseCards(cards, cardsScroll);
        navLazyImageObserver = mounted2.navLazyImageObserver;
        materializeNavCardImages = mounted2.materializeNavCardImages;
        objects.length = 0;
        for (const o of mounted2.objects) objects.push(o);
        navAllItems = mounted2.all;
        rebuildNavSectionOptions();
        const secH =
          getAppTrainingLevel() === 1
            ? []
            : /** @type {HTMLElement[]} */ ([sectionFilter].filter((x) => x instanceof HTMLElement));
        setNavFilterPickersFixedWidth(secH, [sectionOptions]);
        syncNavExercisePickerWidthFromForma();
        wireNavCardImageClicks();
        syncNavFiltersFromFormSelect();
      };
    }
  };

  if (cardsScroll instanceof HTMLElement) {
    // Прокрутка только списка карточек: ↑/↓ двигают содержимое, а хедер/кнопки остаются на месте.
    cardsScroll.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const dy = e.key === "ArrowDown" ? 64 : -64;
      cardsScroll.scrollBy({ top: dy, left: 0, behavior: "auto" });
    });

    // По клику внутри области карточек — дать фокус, чтобы стрелки сразу работали.
    cardsScroll.addEventListener("pointerdown", () => {
      cardsScroll.focus({ preventScroll: true });
    });
  }

  return init();
}

/** Область «Успешные удары за период»: высота = ширина окна; ширина — по возможности как у `.sheet-table-wrap` на «Форме», иначе 100% колонки (те же отступы, что у таблицы). */
function syncBazaChartPanelLayout() {
  const panel = document.getElementById("bazaChartPanel");
  if (!(panel instanceof HTMLElement)) return;

  const formaPane = document.querySelector('.l2-pane[data-l2-pane="forma"]');
  const wrap = document.querySelector(".sheet-forma .sheet-table-wrap");
  const canMeasure = wrap instanceof HTMLElement && formaPane instanceof HTMLElement && !formaPane.hidden;
  if (canMeasure) {
    const w = Math.ceil(wrap.getBoundingClientRect().width);
    if (w > 0) panel.style.width = `${w}px`;
    else panel.style.width = "";
  } else {
    panel.style.width = "";
  }

  // Высоту не фиксируем: окно подложки должно расти по контенту.
  panel.style.height = "";
  syncBazaOkPctColumnsToDiagram();
}

/**
 * «База»: граница Успех/% на уровне правого края окна графика (`.baza-diagram-plot`).
 * Ширину % увеличиваем за счёт Успех; Дата/Упр/Задачи/Требуется/Подход фиксированы (70%).
 */
function syncBazaOkPctColumnsToDiagram() {
  const pane = document.querySelector('.l2-pane[data-l2-pane="baza"]');
  const table = document.querySelector(".baza-period-results-table");
  const plot = document.querySelector(".baza-diagram-plot");
  if (!(pane instanceof HTMLElement) || !(table instanceof HTMLElement)) return;

  const FIXED_BEFORE_OK = 0.15 + 0.18 + 0.1 + 0.17 + 0.1;
  const rem = 1 - FIXED_BEFORE_OK;
  const MIN_OK = 0.08;
  const MIN_PCT = 0.09;

  let okFrac = 0.16;
  let pctFrac = rem - okFrac;

  if (plot instanceof HTMLElement) {
    const tableRect = table.getBoundingClientRect();
    const plotRect = plot.getBoundingClientRect();
    if (tableRect.width > 0 && plotRect.width > 0 && plotRect.right > tableRect.left) {
      const plotRightFrac = (plotRect.right - tableRect.left) / tableRect.width;
      okFrac = plotRightFrac - FIXED_BEFORE_OK;
      pctFrac = 1 - plotRightFrac;
    }
  }

  if (!Number.isFinite(okFrac) || !Number.isFinite(pctFrac) || okFrac < MIN_OK || pctFrac < MIN_PCT) {
    okFrac = Math.max(MIN_OK, rem - Math.max(MIN_PCT, 0.14));
    pctFrac = rem - okFrac;
  } else {
    if (pctFrac < MIN_PCT) {
      pctFrac = MIN_PCT;
      okFrac = rem - pctFrac;
    }
    if (okFrac < MIN_OK) {
      okFrac = MIN_OK;
      pctFrac = rem - okFrac;
    }
    const sum = okFrac + pctFrac;
    if (Math.abs(sum - rem) > 0.0001) {
      pctFrac = rem - okFrac;
    }
  }

  pane.style.setProperty("--baza-ok-w", `${(okFrac * 100).toFixed(3)}%`);
  pane.style.setProperty("--baza-pct-w", `${(pctFrac * 100).toFixed(3)}%`);
}

/**
 * Лист «База данных»: «Упражнение» — как на «Форме» (разделы через optgroup),
 * «Задача» — задачи 1…12 выбранного упражнения, первая строка «Все».
 */
function wireBazaPane() {
  const bazaSel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
  const exerciseBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaExerciseBtn"));
  const exerciseMenu = document.getElementById("bazaExerciseMenu");
  const exerciseFilter = document.getElementById("bazaExerciseFilter");
  const taskBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaTaskBtn"));
  const taskMenu = document.getElementById("bazaTaskMenu");
  const taskFilter = document.getElementById("bazaTaskFilter");
  const tbody = document.getElementById("bazaPeriodResultsBody");
  const diagramPanel = document.getElementById("bazaDiagramPanel");
  const diagramPlot = /** @type {HTMLElement|null} */ (
    diagramPanel instanceof HTMLElement ? diagramPanel.querySelector(".baza-diagram-plot") : null
  );
  const diagramLegend = document.getElementById("bazaDiagramLegend");
  const diagramAndResultsWrap = /** @type {HTMLElement|null} */ (document.querySelector(".baza-period-results-wrap"));
  const periodFrom = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodFrom"));
  const periodTo = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodTo"));
  const periodFromFace = document.getElementById("bazaPeriodFromFace");
  const periodToFace = document.getElementById("bazaPeriodToFace");
  if (!bazaSel) return Promise.resolve();

  const bazaForeignExerciseAllValue = () =>
    /** @type {any} */(globalThis).BtcaBazaDesktop?.BAZA_FOREIGN_DATA ?? "__foreign_data__";

  /** «Все» в «Текущие» (`all`) или в «Импорт» (`__foreign_data__`, только У2). */
  const isBazaExerciseAllSelection = (raw) => {
    const v = String(raw ?? "");
    if (!v || v === "all") return true;
    return getAppTrainingLevel() === 2 && v === bazaForeignExerciseAllValue();
  };

  const isBazaExerciseFieldDisabled = () =>
    Boolean(exerciseBtn?.disabled) || String(exerciseBtn?.textContent ?? "").trim() === "---";

  /** Диаграмма — только для конкретного упражнения при доступных данных за период (как У1). */
  const shouldShowBazaDiagramChart = () =>
    !isBazaExerciseFieldDisabled() && !isBazaExerciseAllSelection(bazaSel.value);

  /** @type {string} */
  let activeTaskKey = "all";

  /** @returns {{ from: string, to: string }} */
  const currentPeriod = () => ({
    from: periodFrom?.value ?? "",
    to: periodTo?.value ?? "",
  });

  /** Фиксированные цвета линий для задач 1..12. */
  const TASK_COLORS = {
    1: "#368079",
    2: "#EC0F3E",
    3: "#2B77DD",
    4: "#19CA19",
    5: "#C88A76",
    6: "#FD6C8B",
    7: "#918E8E",
    8: "#ECD32B",
    9: "#3D3D3D",
    10: "#D545FF",
    11: "#3BD5E3",
    12: "#7A5A49",
  };

  const setPeriodEmptyUi = (on) => {
    if (periodFromFace instanceof HTMLElement) {
      periodFromFace.textContent = on ? "---" : periodFromFace.textContent;
      periodFromFace.toggleAttribute("disabled", on);
      periodFromFace.style.pointerEvents = "";
    }
    if (periodToFace instanceof HTMLElement) {
      periodToFace.textContent = on ? "---" : periodToFace.textContent;
      periodToFace.toggleAttribute("disabled", on);
      periodToFace.style.pointerEvents = "";
    }
    if (periodFrom instanceof HTMLInputElement) periodFrom.disabled = on;
    if (periodTo instanceof HTMLInputElement) periodTo.disabled = on;
  };

  const setExerciseEmptyUi = (on) => {
    if (!exerciseBtn) return;
    exerciseBtn.textContent = on ? "---" : exerciseBtn.textContent;
    exerciseBtn.toggleAttribute("disabled", on);
    // Не ставим pointer-events:none — иначе курсор not-allowed не виден.
    exerciseBtn.style.pointerEvents = "";
    try {
      /** @type {any} */ (globalThis).btcaSyncBazaDeleteByPeriodMenuItem?.();
    } catch {
      /* ignore */
    }
    try {
      /** @type {any} */ (globalThis).btcaSyncBazaSheetMenu?.();
    } catch {
      /* ignore */
    }
  };

  const setTaskEmptyUi = (on) => {
    if (!taskBtn) return;
    taskBtn.textContent = on ? "---" : taskBtn.textContent;
    taskBtn.toggleAttribute("disabled", on);
    taskBtn.style.pointerEvents = "";
    try {
      /** @type {any} */ (globalThis).btcaSyncBazaDeleteByPeriodMenuItem?.();
    } catch {
      /* ignore */
    }
  };

  /** «Задача» неактивна при «Упражнение = Все» / «Импорт» или при пустой базе (---). */
  const syncBazaTaskFieldState = () => {
    if (!taskBtn || !bazaSel) return;
    if (exerciseBtn?.disabled || exerciseBtn?.textContent === "---") {
      setTaskEmptyUi(true);
      return;
    }
    const v = String(bazaSel.value || "");
    const foreignVal =
      /** @type {any} */ (globalThis).BtcaBazaDesktop?.BAZA_FOREIGN_DATA ?? "__foreign_data__";
    if (v === "all" || v === foreignVal) {
      activeTaskKey = "all";
      taskBtn.textContent = "Все";
      taskBtn.toggleAttribute("disabled", true);
      taskBtn.style.pointerEvents = "";
    } else {
      taskBtn.toggleAttribute("disabled", false);
      taskBtn.style.pointerEvents = "";
      taskBtn.textContent =
        taskOptionsList().find((o) => o.key === activeTaskKey)?.label ?? "Все";
    }
    try {
      /** @type {any} */ (globalThis).btcaSyncBazaDeleteByPeriodMenuItem?.();
    } catch {
      /* ignore */
    }
  };

  const scrollBazaTo = (el) => {
    const sc = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="baza"] .baza-body'));
    if (!(sc instanceof HTMLElement) || !(el instanceof HTMLElement)) return;
    const scRect = sc.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const target = sc.scrollTop + (elRect.top - scRect.top);
    sc.scrollTo({ top: Math.max(0, target), left: 0, behavior: "smooth" });
    sc.focus({ preventScroll: true });
  };

  /** «Диаграмма» показываем только при выборе конкретного упражнения (не "Все"). */
  const syncDiagramHeight = () => {
    if (!(diagramPanel instanceof HTMLElement)) return;
    if (!shouldShowBazaDiagramChart()) {
      diagramPanel.style.height = "";
      return;
    }
    const bazaPane = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="baza"]'));
    const body = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="baza"] .baza-body'));
    const th = /** @type {HTMLElement|null} */ (document.querySelector(".baza-period-results-table thead"));

    let bodyH = 0;
    if (body instanceof HTMLElement && bazaPane && !bazaPane.hidden) {
      bodyH = Math.ceil(body.clientHeight);
    }
    const mainEl = document.querySelector("main.main");
    if (mainEl instanceof HTMLElement) {
      const cap = mainEl.clientHeight - 96;
      if (cap > 80) bodyH = bodyH > 0 ? Math.min(bodyH, cap) : cap;
    }
    if (bodyH < 80) return;

    let headH = 30;
    if (bazaPane && !bazaPane.hidden && th instanceof HTMLElement) {
      const hh = Math.ceil(th.getBoundingClientRect().height);
      if (hh > 0) headH = hh;
    }
    const h = Math.max(120, bodyH - headH - 1);
    diagramPanel.style.height = `${h}px`;
    syncBazaOkPctColumnsToDiagram();
  };

  const syncDiagramVisibility = () => {
    if (!(diagramPanel instanceof HTMLElement)) return;
    const showChart = shouldShowBazaDiagramChart();
    const titleEl = diagramPanel.querySelector(".baza-diagram-panel__title");
    if (titleEl instanceof HTMLElement) {
      titleEl.textContent = showChart
        ? "Успешные удары по упражнению за период"
        : "Нет данных по упражнению";
    }
    const inner = diagramPanel.querySelector(".baza-diagram-panel__inner");
    if (inner instanceof HTMLElement) inner.style.display = showChart ? "" : "none";
    diagramPanel.style.display = "";
    syncDiagramHeight();
    if (showChart) renderDiagramLegend();
    requestAnimationFrame(() => syncBazaOkPctColumnsToDiagram());
    if (diagramAndResultsWrap instanceof HTMLElement) {
      diagramAndResultsWrap.style.flex = "";
    }
    syncBazaTaskFieldState();
  };

  /**
   * Пересобрать options `bazaExerciseSelect` из упражнений, которые есть в БД за период.
   * @param {string[]} exerciseKeys
   */
  const setExerciseOptionsFromDb = async (ownExerciseKeys, foreignExerciseKeys, selectedKey) => {
    const allItems = await navExerciseItems(); // { value, label, section }
    /** @type {Map<string, { label: string, section: string }>} */
    const meta = new Map();
    for (const it of allItems) {
      meta.set(optionValueForB5(it.value), {
        label: String(it.label ?? it.value),
        section: String(it.section ?? "—") || "—",
      });
    }

    /** @param {string} label @param {{ disabled?: boolean, dbHeader?: boolean }} [opts] */
    const appendBazaGroupHeader = (label, opts = {}) => {
      const opt = document.createElement("option");
      opt.value = `__group:${label}`;
      opt.textContent = label;
      opt.disabled = true;
      opt.dataset.bazaGroupHeader = "1";
      if (opts.disabled) opt.dataset.bazaGroupDisabled = "1";
      if (opts.dbHeader) opt.dataset.bazaDbHeader = "1";
      bazaSel.appendChild(opt);
    };

    /** @param {"own"|"foreign"} source */
    const appendBazaAllOption = (source) => {
      const foreignVal =
        /** @type {any} */ (globalThis).BtcaBazaDesktop?.BAZA_FOREIGN_DATA ?? "__foreign_data__";
      const opt = document.createElement("option");
      opt.value = source === "foreign" ? foreignVal : "all";
      opt.textContent = "Все";
      opt.dataset.bazaSource = source;
      if (source === "foreign") opt.dataset.bazaForeign = "1";
      bazaSel.appendChild(opt);
    };

    /** @param {"own"|"foreign"} source @param {string[]} keys */
    const appendBazaExerciseOptions = (source, keys) => {
      if (getAppTrainingLevel() === 1) {
        const keySet = new Set(keys);
        for (const it of allItems) {
          const k = optionValueForB5(it.value);
          if (!keySet.has(k)) continue;
          const m = meta.get(k) ?? { label: k, section: "—" };
          const opt = document.createElement("option");
          opt.value = k;
          opt.textContent = m.label;
          opt.dataset.bazaSource = source;
          if (source === "foreign") opt.dataset.bazaForeign = "1";
          bazaSel.appendChild(opt);
        }
        for (const key of keys) {
          if ([...bazaSel.options].some((o) => o.value === key && o.dataset.bazaSource === source)) continue;
          const m = meta.get(key) ?? { label: key, section: "—" };
          const opt = document.createElement("option");
          opt.value = key;
          opt.textContent = m.label;
          opt.dataset.bazaSource = source;
          if (source === "foreign") opt.dataset.bazaForeign = "1";
          bazaSel.appendChild(opt);
        }
        return;
      }

      /** @type {Map<string, string[]>} */
      const keysBySection = new Map();
      for (const key of keys) {
        const section = meta.get(key)?.section || "—";
        const arr = keysBySection.get(section) ?? [];
        arr.push(key);
        keysBySection.set(section, arr);
      }

      const seenSections = new Set();
      for (const it of allItems) {
        const sec = String(it.section ?? "—") || "—";
        if (seenSections.has(sec)) continue;
        seenSections.add(sec);
        const sectionKeys = keysBySection.get(sec) ?? [];
        if (!sectionKeys.length) continue;
        appendBazaGroupHeader(sec);
        for (const key of sectionKeys) {
          const m = meta.get(key) ?? { label: key, section: sec };
          const opt = document.createElement("option");
          opt.value = key;
          opt.textContent = m.label;
          opt.dataset.bazaSource = source;
          if (source === "foreign") opt.dataset.bazaForeign = "1";
          bazaSel.appendChild(opt);
        }
      }

      for (const [sec, sectionKeys] of keysBySection.entries()) {
        if (seenSections.has(sec) || !sectionKeys.length) continue;
        appendBazaGroupHeader(sec);
        for (const key of sectionKeys) {
          const m = meta.get(key) ?? { label: key, section: sec };
          const opt = document.createElement("option");
          opt.value = key;
          opt.textContent = m.label;
          opt.dataset.bazaSource = source;
          if (source === "foreign") opt.dataset.bazaForeign = "1";
          bazaSel.appendChild(opt);
        }
      }
    };

    const buildStandard = async () => {
      bazaSel.innerHTML = "";

      if (getAppTrainingLevel() === 1) {
        if (!ownExerciseKeys.length) return;
        appendBazaAllOption("own");
        appendBazaExerciseOptions("own", ownExerciseKeys);
        return;
      }

      if (!ownExerciseKeys.length) {
        return;
      }

      appendBazaGroupHeader("--- ТЕКУЩИЕ ---", { dbHeader: true });
      appendBazaAllOption("own");
      appendBazaExerciseOptions("own", ownExerciseKeys);
    };

    if (getAppTrainingLevel() === 2 && typeof BtcaBazaDesktop !== "undefined") {
      await BtcaBazaDesktop.enhanceExerciseSelect(bazaSel, {
        ownKeys: ownExerciseKeys,
        foreignKeys: foreignExerciseKeys,
        selectedKey,
        selectedSource:
          typeof BtcaBazaDesktop.getDataSource === "function" ? BtcaBazaDesktop.getDataSource() : "own",
        appendForeignOptions: (_label, keys) => {
          const importId =
            typeof BtcaBazaDesktop?.getImportLabelId === "function"
              ? String(BtcaBazaDesktop.getImportLabelId() || "").trim()
              : "";
          const opt = document.createElement("option");
          opt.value = "__group:import";
          opt.textContent = "--- ИМПОРТ ---";
          opt.disabled = true;
          opt.dataset.bazaGroupHeader = "1";
          opt.dataset.bazaDbHeader = "1";
          opt.dataset.bazaImportHeader = "1";
          opt.dataset.bazaImportId = importId;
          bazaSel.appendChild(opt);
          appendBazaAllOption("foreign");
          appendBazaExerciseOptions("foreign", keys);
        },
        buildStandard,
      });
    } else {
      await buildStandard();
      const prefer = typeof selectedKey === "string" ? selectedKey : "";
      const hasPrefer = prefer && [...bazaSel.options].some((o) => o.value === prefer && !o.disabled);
      if (hasPrefer) bazaSel.value = prefer;
      else {
        const first = [...bazaSel.options].find((o) => !o.disabled);
        if (first) bazaSel.value = first.value;
      }
    }

    syncDiagramVisibility();
    try {
      /** @type {any} */ (globalThis).btcaSyncBazaSheetMenu?.();
    } catch {
      /* ignore */
    }
  };

  const syncBazaExercisePickerFromSelect = () => {
    const showAll =
      getAppTrainingLevel() === 2 &&
      typeof /** @type {any} */ (globalThis).BtcaBazaDesktop?.isShowAllMode === "function" &&
      /** @type {any} */ (globalThis).BtcaBazaDesktop.isShowAllMode();
    if (exerciseBtn) {
      exerciseBtn.textContent = showAll ? "Все" : (bazaSel.selectedOptions?.[0]?.textContent ?? "—");
    }
    rebuildBazaExercisePickerMenu();
    try {
      /** @type {any} */ (globalThis).btcaSyncBazaDeleteByExerciseMenuItem?.();
    } catch {
      /* ignore */
    }
    try {
      /** @type {any} */ (globalThis).btcaSyncBazaDeleteByPeriodMenuItem?.();
    } catch {
      /* ignore */
    }
    try {
      /** @type {any} */ (globalThis).btcaSyncBazaSheetMenu?.();
    } catch {
      /* ignore */
    }
    syncBazaTaskFieldState();
  };

  const syncBazaExercisePickerWidthFromForma = () => {
    setFixedExerciseFilterWidthFromForma(exerciseFilter);
  };

  /** Ширина «Период» — CSS `--btca-date-control-width` (как «Дата» на «Форме»); JS больше не трогает. */
  const syncBazaPeriodWidthsFromForma = () => {
    for (const el of document.querySelectorAll(".baza-toolbar-date-stack")) {
      if (!(el instanceof HTMLElement)) continue;
      el.style.width = "";
      el.style.minWidth = "";
      el.style.maxWidth = "";
    }
  };

  /** @type {string[]} */
  let allowedTaskKeys = [];

  const SVG_NS = "http://www.w3.org/2000/svg";

  /** @type {any[] | null} */
  let bazaDiagramLastExpanded = null;
  let bazaDiagramRaf = 0;

  const clearBazaDiagram = () => {
    if (!(diagramPlot instanceof HTMLElement)) return;
    diagramPlot.innerHTML = "";
  };

  /** @param {number} v */
  const clampPct = (v) => Math.min(100, Math.max(0, v));

  /** @type {typeof clearBazaDiagram} */
  const updateBazaDiagram = (expanded) => {
    if (expanded == null) {
      if (bazaDiagramRaf) cancelAnimationFrame(bazaDiagramRaf);
      bazaDiagramRaf = 0;
      bazaDiagramLastExpanded = null;
      clearBazaDiagram();
      return;
    }
    if (!shouldShowBazaDiagramChart()) {
      if (bazaDiagramRaf) cancelAnimationFrame(bazaDiagramRaf);
      bazaDiagramRaf = 0;
      bazaDiagramLastExpanded = null;
      clearBazaDiagram();
      return;
    }
    bazaDiagramLastExpanded = expanded;
    if (bazaDiagramRaf) cancelAnimationFrame(bazaDiagramRaf);
    bazaDiagramRaf = requestAnimationFrame(() => {
      bazaDiagramRaf = 0;
      drawBazaDiagramSvg();
    });
  };

  const scheduleBazaDiagramRedraw = () => {
    if (bazaDiagramLastExpanded === null) return;
    if (!shouldShowBazaDiagramChart()) return;
    if (bazaDiagramRaf) cancelAnimationFrame(bazaDiagramRaf);
    bazaDiagramRaf = requestAnimationFrame(() => {
      bazaDiagramRaf = 0;
      drawBazaDiagramSvg();
    });
  };

  const drawBazaDiagramSvg = () => {
    if (!(diagramPlot instanceof HTMLElement)) return;
    if (bazaDiagramLastExpanded === null) return;
    const expanded = Array.isArray(bazaDiagramLastExpanded) ? bazaDiagramLastExpanded : [];

    diagramPlot.innerHTML = "";

    if (!shouldShowBazaDiagramChart()) return;
    if (!(diagramPanel instanceof HTMLElement) || diagramPanel.style.display === "none") return;

    let curDate = "";
    /** @type {Map<string, Map<number, number[]>>} */
    const byDateTask = new Map();
    for (const r of expanded) {
      if (r?.isAttempt) continue;
      const dRaw = String(r?.date ?? "");
      if (dRaw) curDate = dRaw;
      if (!curDate) continue;
      const t = Number(r?.task);
      if (!Number.isFinite(t)) continue;
      let m = byDateTask.get(curDate);
      if (!m) {
        m = new Map();
        byDateTask.set(curDate, m);
      }
      const attempts = Array.isArray(r?.attempts) ? r.attempts : [];
      if (attempts.length >= 1) {
        m.set(
          t,
          attempts
            .map((a) => (a?.pct == null || a?.pct === "" ? NaN : Number(a.pct)))
            .filter((n) => Number.isFinite(n)),
        );
        continue;
      }
      const p = r?.pct;
      m.set(
        t,
        p == null || p === "" ? [] : [Number(p)].filter((n) => Number.isFinite(n)),
      );
    }
    /** @type {string[]} */
    const dates = [...byDateTask.keys()].sort((a, b) => a.localeCompare(b));

    /** @type {number[]} */
    let taskNumsForChart = allowedTaskKeys
      .map((k) => Number(k))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
    if (activeTaskKey !== "all") {
      const one = Number(activeTaskKey);
      taskNumsForChart = Number.isInteger(one) && one >= 1 && one <= 12 ? [one] : taskNumsForChart;
    }

    const w = Math.max(0, Math.floor(diagramPlot.clientWidth));
    const h = Math.max(0, Math.floor(diagramPlot.clientHeight));
    if (w < 32 || h < 32) return;

    const padL = 44;
    const padR = 10;
    const padT = 10;
    const padB = Math.max(52, 40 + Math.ceil(dates.length * 1.6));
    const plotW = Math.max(1, w - padL - padR);
    const plotH = Math.max(1, h - padT - padB);

    const yPx = (pct) => padT + plotH * (1 - clampPct(pct) / 100);
    const xPx = (idx) =>
      padL + (dates.length <= 1 ? plotW / 2 : (plotW * idx) / (dates.length - 1));

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
    svg.classList.add("baza-diagram-svg");

    const gridG = document.createElementNS(SVG_NS, "g");
    gridG.setAttribute("class", "baza-diagram-grid");

    for (let g = 0; g <= 100; g += 5) {
      const y = yPx(g);
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", String(padL));
      line.setAttribute("x2", String(padL + plotW));
      line.setAttribute("y1", String(y));
      line.setAttribute("y2", String(y));
      const major = g % 10 === 0;
      line.setAttribute("stroke", major ? "rgba(17,24,39,0.26)" : "rgba(17,24,39,0.12)");
      line.setAttribute("stroke-width", major ? "1" : "0.75");
      gridG.appendChild(line);
      if (major && g !== 0) {
        const lbl = document.createElementNS(SVG_NS, "text");
        lbl.setAttribute("x", String(padL - 8));
        lbl.setAttribute("y", String(y + 4));
        lbl.setAttribute("text-anchor", "end");
        lbl.setAttribute("font-size", "13");
        lbl.setAttribute("font-weight", "500");
        lbl.setAttribute("fill", "#000000");
        lbl.textContent = g === 100 ? "100%" : String(g);
        gridG.appendChild(lbl);
      }
    }

    const axY = document.createElementNS(SVG_NS, "line");
    axY.setAttribute("x1", String(padL));
    axY.setAttribute("x2", String(padL));
    axY.setAttribute("y1", String(padT));
    axY.setAttribute("y2", String(padT + plotH));
    axY.setAttribute("stroke", "rgba(17,24,39,0.35)");
    axY.setAttribute("stroke-width", "1");
    gridG.appendChild(axY);

    const axX = document.createElementNS(SVG_NS, "line");
    axX.setAttribute("x1", String(padL));
    axX.setAttribute("x2", String(padL + plotW));
    axX.setAttribute("y1", String(padT + plotH));
    axX.setAttribute("y2", String(padT + plotH));
    axX.setAttribute("stroke", "rgba(17,24,39,0.35)");
    axX.setAttribute("stroke-width", "1");
    gridG.appendChild(axX);

    const axisY = padT + plotH;
    const xTickDown = 6;
    /** Отступ ниже конца риски до опорной точки подписи (конец строки даты). */
    const xLabelGapBelowTick = 5;

    const xLabelsG = document.createElementNS(SVG_NS, "g");
    for (let i = 0; i < dates.length; i += 1) {
      const dIso = dates[i];
      const xi = xPx(i);
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", String(xi));
      tick.setAttribute("x2", String(xi));
      tick.setAttribute("y1", String(axisY));
      tick.setAttribute("y2", String(axisY + xTickDown));
      tick.setAttribute("stroke", "rgba(17,24,39,0.35)");
      tick.setAttribute("stroke-width", "1");
      xLabelsG.appendChild(tick);

      const labelY = axisY + xTickDown + xLabelGapBelowTick;
      const tx = document.createElementNS(SVG_NS, "text");
      const label = formatIsoDateForDiagramAxis(dIso) ?? dIso;
      tx.setAttribute("fill", "#000000");
      tx.setAttribute("font-size", "13");
      tx.setAttribute("font-weight", "500");
      tx.setAttribute("x", String(xi));
      tx.setAttribute("y", String(labelY));
      tx.setAttribute("text-anchor", "end");
      tx.setAttribute("transform", `rotate(-45 ${xi} ${labelY})`);
      tx.textContent = label;
      xLabelsG.appendChild(tx);
    }

    svg.appendChild(gridG);
    svg.appendChild(xLabelsG);

    const seriesG = document.createElementNS(SVG_NS, "g");
    seriesG.setAttribute("class", "baza-diagram-series");

    const pointR = 2.5;
    for (const task of [...taskNumsForChart].sort((a, b) => a - b)) {
      const color = TASK_COLORS[task] ?? "#111827";
      /** @type {{ i: number, x: number, y: number }[]} */
      const pts = [];
      for (let i = 0; i < dates.length; i += 1) {
        const dIso = dates[i];
        const vals = byDateTask.get(dIso)?.get(task) ?? [];
        for (const raw of vals) {
          if (raw == null || !Number.isFinite(raw)) continue;
          pts.push({ i, x: xPx(i), y: yPx(clampPct(raw)) });
        }
      }

      if (pts.length >= 2) {
        const pl = document.createElementNS(SVG_NS, "polyline");
        pl.setAttribute("fill", "none");
        pl.setAttribute("stroke", color);
        pl.setAttribute("stroke-width", "2");
        pl.setAttribute("points", pts.map((p) => `${p.x},${p.y}`).join(" "));
        seriesG.appendChild(pl);
      }

      for (const p of pts) {
        const c = document.createElementNS(SVG_NS, "circle");
        c.setAttribute("cx", String(p.x));
        c.setAttribute("cy", String(p.y));
        c.setAttribute("r", String(pointR));
        c.setAttribute("fill", color);
        c.setAttribute("stroke", color);
        c.setAttribute("stroke-width", "0.75");
        seriesG.appendChild(c);
      }
    }

    svg.appendChild(seriesG);
    diagramPlot.appendChild(svg);
  };

  const renderDiagramLegend = () => {
    if (!(diagramLegend instanceof HTMLElement)) return;
    diagramLegend.innerHTML = "";
    if (!shouldShowBazaDiagramChart()) return;
    /** @type {number[]} */
    let tasks = allowedTaskKeys
      .map((k) => Number(k))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);
    if (activeTaskKey !== "all") {
      const one = Number(activeTaskKey);
      tasks = tasks.filter((n) => n === one);
      if (!tasks.length && Number.isInteger(one) && one >= 1 && one <= 12) tasks = [one];
    }

    const heading = document.createElement("div");
    heading.className = "baza-diagram-legend__heading";
    heading.textContent = "Задачи";
    diagramLegend.appendChild(heading);

    const list = document.createElement("div");
    list.className = "baza-diagram-legend__list";
    list.setAttribute("role", "list");

    for (const n of [...tasks].sort((a, b) => a - b)) {
      const row = document.createElement("div");
      row.className = "baza-diagram-legend__item";
      row.setAttribute("role", "listitem");

      const num = document.createElement("span");
      num.className = "baza-diagram-legend__num";
      num.textContent = String(n);

      const swatch = document.createElement("span");
      swatch.className = "baza-diagram-legend__swatch";
      swatch.setAttribute("aria-hidden", "true");
      swatch.style.backgroundColor = TASK_COLORS[n] ?? "#111827";

      row.append(num, swatch);
      list.appendChild(row);
    }

    diagramLegend.appendChild(list);
  };

  const taskOptionsList = () => {
    /** @type {{ key: string, label: string }[]} */
    const opts = [{ key: "all", label: "Все" }];
    if (!bazaSel.value) return opts;
    for (const k of allowedTaskKeys) {
      const n = Number(k);
      if (Number.isInteger(n) && n >= 1 && n <= 12) opts.push({ key: k, label: k });
    }
    return opts;
  };

  /** Очистить таблицу так, чтобы осталась только шапка + 1-я строка (объединённые ячейки). */
  const showEmptyTableBodyOnly = () => {
    if (!(tbody instanceof HTMLElement)) return;
    tbody.innerHTML = "";
  };

  /** Колонка «Требуется»: только базовое N с «Формы» (без числа подходов). */
  const formatBazaReqCell = (exerciseKey, task, _okMerged, _setsCount) => {
    const ex = String(exerciseKey ?? "").trim();
    const t = Number(task ?? 0);
    if (!ex || !Number.isFinite(t) || t < 1 || t > 12) return "";
    const rules = exerciseRules(b5FromSelectValue(ex));
    const baseN = rules?.requiredByTask?.[t - 1] ?? null;
    if (baseN == null) return "";
    return String(baseN);
  };

  /** Число подходов для суммарной строки. */
  const countBazaApproaches = (r) => {
    const attempts = Array.isArray(r?.attempts) ? r.attempts : [];
    if (attempts.length > 0) return attempts.length;
    const sets = r?.sets == null ? null : Number(r.sets);
    if (sets != null && Number.isFinite(sets) && sets > 0) return sets;
    const ok = r?.ok == null ? null : Number(r.ok);
    if (ok != null && Number.isFinite(ok) && ok > 0) return 1;
    return 0;
  };

  /**
   * Колонка «Подход»: номер на строке подхода; на сумме — «1» / «-».
   * @param {any} r
   */
  const formatBazaApproachCell = (r) => {
    if (r?.isAttempt) {
      const n = r?.approachNo == null ? null : Number(r.approachNo);
      return n != null && Number.isFinite(n) && n > 0 ? String(n) : "";
    }
    const count = countBazaApproaches(r);
    if (count <= 0) return "";
    if (count === 1) return "1";
    return "-";
  };

  /** Развернуть строки БД для всех упражнений (режим «Все» / вся база). */
  const expandAllExercisesFromRaw = (rawRows) => {
    /** @type {Map<string, Map<string, Map<number, any>>>} */
    const byDateExercise = new Map();
    for (const r of rawRows) {
      const d = String(r?.date ?? "");
      const ex = String(r?.exercise ?? "");
      const t = Number(r?.task ?? 0);
      if (!d || !ex || !Number.isFinite(t)) continue;
      let byEx = byDateExercise.get(d);
      if (!byEx) {
        byEx = new Map();
        byDateExercise.set(d, byEx);
      }
      let byTask = byEx.get(ex);
      if (!byTask) {
        byTask = new Map();
        byEx.set(ex, byTask);
      }
      byTask.set(t, r);
    }

    /** @type {any[]} */
    const expanded = [];
    const dates = [...byDateExercise.keys()].sort((a, b) => a.localeCompare(b));
    for (const d of dates) {
      const byEx = byDateExercise.get(d) ?? new Map();
      const exercises = [...byEx.keys()].sort((a, b) => a.localeCompare(b));
      for (const ex of exercises) {
        const byTask = byEx.get(ex) ?? new Map();
        const rules = exerciseRules(b5FromSelectValue(ex));
        const allowedTaskKeysLocal = (rules?.requiredByTask ?? [])
          .map((req, idx) => ({ req, key: idx + 1 }))
          .filter((x) => x.req != null)
          .map((x) => Number(x.key))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);

        let first = true;
        for (const t of allowedTaskKeysLocal) {
          const r = byTask.get(t);
          const reqFromRule = rules?.requiredByTask?.[t - 1] ?? null;
          const attempts = Array.isArray(r?.attempts) ? r.attempts : [];
          expanded.push({
            date: first ? d : "",
            exercise: first ? ex : "",
            task: t,
            req: r?.req ?? (reqFromRule == null ? null : Number(reqFromRule)),
            ok: r?.ok ?? null,
            pct: r?.pct ?? null,
            sets: r?.sets ?? null,
            attempts,
            isAttempt: false,
            approachNo: null,
            multiBold: countBazaApproaches({ ok: r?.ok, sets: r?.sets, attempts }) >= 2,
          });
          if (attempts.length > 1) {
            for (let ai = 0; ai < attempts.length; ai += 1) {
              const a = attempts[ai];
              expanded.push({
                date: "",
                exercise: "",
                task: null,
                req: null,
                ok: a?.ok ?? null,
                pct: a?.pct ?? null,
                sets: null,
                attempts: [],
                isAttempt: true,
                approachNo: ai + 1,
                multiBold: false,
              });
            }
          }
          first = false;
        }
      }
    }
    return expanded;
  };

  /**
   * @param {any[]} rawRows
   * @param {string} exerciseKey
   * @param {number|null} [taskOnly] — если задан (1..12), в таблицу только эта задача
   */
  const expandOneExerciseFromRaw = (rawRows, exerciseKey, taskOnly = null) => {
    const rules = exerciseRules(b5FromSelectValue(exerciseKey));
    const allowedTasksNum = (rules?.requiredByTask ?? [])
      .map((req, idx) => ({ req, key: idx + 1 }))
      .filter((x) => x.req != null)
      .map((x) => Number(x.key))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);

    const only =
      taskOnly != null && Number.isInteger(taskOnly) && taskOnly >= 1 && taskOnly <= 12
        ? taskOnly
        : null;
    const tasksToShow =
      only != null ? (allowedTasksNum.includes(only) ? [only] : []) : allowedTasksNum;

    /** @type {Map<string, Map<number, any>>} */
    const byDate = new Map();
    for (const r of rawRows) {
      const d = String(r?.date ?? "");
      const t = Number(r?.task ?? 0);
      if (!d || !Number.isFinite(t)) continue;
      if (only != null && t !== only) continue;
      let m = byDate.get(d);
      if (!m) {
        m = new Map();
        byDate.set(d, m);
      }
      m.set(t, r);
    }

    /** @type {any[]} */
    const expanded = [];
    const dates = [...byDate.keys()].sort((a, b) => a.localeCompare(b));
    for (const d of dates) {
      const m = byDate.get(d) ?? new Map();
      let first = true;
      for (const t of tasksToShow) {
        const r = m.get(t);
        const reqFromRule = rules?.requiredByTask?.[t - 1] ?? null;
        const attempts = Array.isArray(r?.attempts) ? r.attempts : [];
        expanded.push({
          date: first ? d : "",
          exercise: first ? exerciseKey : "",
          task: t,
          req: r?.req ?? (reqFromRule == null ? null : Number(reqFromRule)),
          ok: r?.ok ?? null,
          pct: r?.pct ?? null,
          sets: r?.sets ?? null,
          attempts,
          isAttempt: false,
          approachNo: null,
          multiBold: countBazaApproaches({ ok: r?.ok, sets: r?.sets, attempts }) >= 2,
        });
        if (attempts.length > 1) {
          for (let ai = 0; ai < attempts.length; ai += 1) {
            const a = attempts[ai];
            expanded.push({
              date: "",
              exercise: "",
              task: null,
              req: null,
              ok: a?.ok ?? null,
              pct: a?.pct ?? null,
              sets: null,
              attempts: [],
              isAttempt: true,
              approachNo: ai + 1,
              multiBold: false,
            });
          }
        }
        first = false;
      }
    }
    return expanded;
  };

  const buildBazaImportSectionTitle = () => {
    const importId =
      typeof BtcaBazaDesktop !== "undefined" && typeof BtcaBazaDesktop.getImportLabelId === "function"
        ? BtcaBazaDesktop.getImportLabelId()
        : "";
    const id = String(importId ?? "").trim();
    return id ? `--- ИМПОРТ - ${id} ---` : "--- ИМПОРТ ---";
  };

  const renderPeriodBazaTableSections = async (from, to, effectiveExercise, foreignVal) => {
    const showAllMode =
      getAppTrainingLevel() === 2 &&
      typeof /** @type {any} */ (globalThis).BtcaBazaDesktop?.isShowAllMode === "function" &&
      /** @type {any} */ (globalThis).BtcaBazaDesktop.isShowAllMode();

    const isOwnAll = effectiveExercise === "all";
    const isForeignAll = effectiveExercise === foreignVal;
    const exForQuery = isOwnAll || isForeignAll ? "all" : effectiveExercise;

    let includeOwn = false;
    let includeForeign = false;

    if (showAllMode) {
      includeOwn = true;
      if (getAppTrainingLevel() === 2) {
        try {
          includeForeign = Boolean(await window.bisa.dbHasForeignDatabase(getDbLevelKey()));
        } catch {
          includeForeign = false;
        }
      }
    } else if (isForeignAll) {
      includeForeign = true;
    } else if (isOwnAll) {
      includeOwn = true;
    } else {
      const q =
        typeof BtcaBazaDesktop !== "undefined"
          ? BtcaBazaDesktop.resolveQuery(effectiveExercise)
          : { source: "own", exerciseForQuery: effectiveExercise };
      includeOwn = q.source === "own";
      includeForeign = q.source === "foreign";
    }

    /** Фильтр таблицы по полю «Задача» (при «Упражнение = Все» задача всегда «Все»). */
    const taskFilterNum = (() => {
      if (isOwnAll || isForeignAll || showAllMode) return null;
      if (activeTaskKey === "all") return null;
      const n = Number(activeTaskKey);
      return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null;
    })();
    const taskForQuery = taskFilterNum != null ? String(taskFilterNum) : "all";

    /** @type {{ title: string, rows: any[] }[]} */
    const sections = [];

    if (includeOwn) {
      let ownRes = null;
      try {
        ownRes = await window.bisa.dbBazaQuery(getDbLevelKey(), {
          from,
          to,
          exercise: exForQuery,
          task: taskForQuery,
        });
      } catch {
        ownRes = null;
      }
      const ownRaw = Array.isArray(ownRes?.rows) ? ownRes.rows : [];
      const ownExpanded =
        isOwnAll || showAllMode
          ? expandAllExercisesFromRaw(ownRaw)
          : expandOneExerciseFromRaw(ownRaw, effectiveExercise, taskFilterNum);
      sections.push({ title: "--- ТЕКУЩИЕ ---", rows: ownExpanded });
    }

    if (includeForeign && getAppTrainingLevel() === 2) {
      let hasForeign = false;
      try {
        hasForeign = await window.bisa.dbHasForeignDatabase(getDbLevelKey());
      } catch {
        hasForeign = false;
      }
      if (hasForeign) {
        let fRes = null;
        try {
          fRes = await window.bisa.dbBazaQueryWithSource(getDbLevelKey(), {
            from,
            to,
            exercise: exForQuery,
            task: taskForQuery,
            source: "foreign",
          });
        } catch {
          fRes = null;
        }
        const forRaw = Array.isArray(fRes?.rows) ? fRes.rows : [];
        const forExpanded =
          isForeignAll || showAllMode
            ? expandAllExercisesFromRaw(forRaw)
            : expandOneExerciseFromRaw(forRaw, effectiveExercise, taskFilterNum);
        sections.push({ title: buildBazaImportSectionTitle(), rows: forExpanded });
      }
    }

    await renderRowsWithSections(sections);
  };

  const renderSectionHeaderRow = (title) =>
    `<tr class="baza-table-section"><td colspan="7" class="baza-table-section__title">${escapeHtml(String(title ?? ""))}</td></tr>`;

  /** @param {{ title?: string, rows: any[] }[]} sections */
  const renderRowsWithSections = async (sections) => {
    if (!(tbody instanceof HTMLElement)) return;
    const noteMap = await loadOwnBazaNoteMap();
    /** @type {string[]} */
    const out = [];
    const secs = Array.isArray(sections) ? sections : [];
    if (secs.length === 0) {
      for (let i = 0; i < 7; i += 1) {
        out.push(
          `<tr>` +
          `<td class="w-date"></td>` +
          `<td class="w-ex"></td>` +
          `<td class="w-task"></td>` +
          `<td class="w-req"></td>` +
          `<td class="w-approach"></td>` +
          `<td class="w-ok"></td>` +
          `<td class="w-pct"></td>` +
          `</tr>`,
        );
      }
      tbody.innerHTML = out.join("");
      return;
    }

    let clusterExercise = "";
    let clusterDate = "";
    for (const sec of secs) {
      const ownSection = String(sec.title ?? "").includes("ТЕКУЩИЕ");
      if (sec.title) out.push(renderSectionHeaderRow(sec.title));
      const list = Array.isArray(sec.rows) ? sec.rows : [];
      for (const r of list) {
        if (r?.isAttempt) {
          const ok = r?.ok == null ? "" : String(r.ok);
          const pct = r?.pct == null ? "" : String(r.pct);
          out.push(
            `<tr class="baza-attempt-row">` +
            `<td class="w-date"></td>` +
            `<td class="w-ex"></td>` +
            `<td class="w-task"></td>` +
            `<td class="w-req"></td>` +
            `<td class="w-approach">${escapeHtml(formatBazaApproachCell(r))}</td>` +
            `<td class="w-ok">${escapeHtml(ok)}</td>` +
            `<td class="w-pct">${escapeHtml(pct)}</td>` +
            `</tr>`,
          );
          continue;
        }
        const dIso = String(r?.date ?? "");
        const d = dIso ? formatIsoDateAsDdMmYyyy(dIso) ?? dIso : "";
        const exRaw = String(r?.exercise ?? "");
        const ex = exRaw.trim() ? formatBazaExerciseCell(exRaw) : "";
        if (dIso.trim()) clusterDate = dIso;
        if (ex.trim()) clusterExercise = exRaw;
        const task = r?.task == null ? "" : String(r.task);
        const req = formatBazaReqCell(clusterExercise, Number(r?.task ?? 0), r?.ok ?? null, r?.sets ?? null);
        const ok = r?.ok == null ? "" : String(r.ok);
        const pct = r?.pct == null ? "" : String(r.pct);
        const isClusterFirst = Boolean(d.trim()) || Boolean(ex.trim());
        const rowClasses = [];
        if (isClusterFirst) rowClasses.push("baza-cluster-first");
        if (r?.multiBold) rowClasses.push("baza-multi-summary");
        const trClass = rowClasses.length ? ` class="${rowClasses.join(" ")}"` : "";
        const noteText =
          ownSection && isClusterFirst ? bazaNoteTextForRow(noteMap, clusterDate, clusterExercise) : "";
        out.push(
          `<tr${trClass}>` +
          `<td class="w-date">${escapeHtml(d)}</td>` +
          bazaExerciseCellHtml(ex, noteText) +
          `<td class="w-task">${escapeHtml(task)}</td>` +
          `<td class="w-req">${escapeHtml(req)}</td>` +
          `<td class="w-approach">${escapeHtml(formatBazaApproachCell(r))}</td>` +
          `<td class="w-ok">${escapeHtml(ok)}</td>` +
          `<td class="w-pct">${escapeHtml(pct)}</td>` +
          `</tr>`,
        );
      }
    }
    tbody.innerHTML = out.join("");
    syncBazaOkPctColumnsToDiagram();
  };

  const renderFullDbTable = async () => {
    /** @type {{ title?: string, rows: any[] }[]} */
    const sections = [];

    /** @type {{ ok?: boolean, rows?: any[] }|null} */
    let ownRes = null;
    try {
      ownRes = await window.bisa.dbBazaQuery(getDbLevelKey(), { from: "", to: "", exercise: "all", task: "all" });
    } catch {
      ownRes = null;
    }
    const ownExpanded = expandAllExercisesFromRaw(Array.isArray(ownRes?.rows) ? ownRes.rows : []);
    sections.push({ title: "--- ТЕКУЩИЕ ---", rows: ownExpanded });

    if (getAppTrainingLevel() === 2) {
      try {
        const hasForeign = await window.bisa.dbHasForeignDatabase(getDbLevelKey());
        if (hasForeign) {
          const fRes = await window.bisa.dbBazaQueryWithSource(getDbLevelKey(), {
            from: "",
            to: "",
            exercise: "all",
            task: "all",
            source: "foreign",
          });
          const forExpanded = expandAllExercisesFromRaw(Array.isArray(fRes?.rows) ? fRes.rows : []);
          sections.push({ title: buildBazaImportSectionTitle(), rows: forExpanded });
        }
      } catch {
        /* ignore */
      }
    }

    await renderRowsWithSections(sections);
  };

  /** @param {any[]} rows */
  const renderRows = (rows) => {
    if (!(tbody instanceof HTMLElement)) return;
    /** @type {string[]} */
    const out = [];

    const list = Array.isArray(rows) ? rows : [];
    if (list.length === 0) {
      // Пустая разлиновка (без данных) — 7 строк как в шаблоне
      for (let i = 0; i < 7; i += 1) {
        out.push(
          `<tr>` +
          `<td class="w-date"></td>` +
          `<td class="w-ex"></td>` +
          `<td class="w-task"></td>` +
          `<td class="w-req"></td>` +
          `<td class="w-approach"></td>` +
          `<td class="w-ok"></td>` +
          `<td class="w-pct"></td>` +
          `</tr>`,
        );
      }
      tbody.innerHTML = out.join("");
      return;
    }

    let clusterExercise = "";
    for (const r of list) {
      if (r?.isAttempt) {
        const ok = r?.ok == null ? "" : String(r.ok);
        const pct = r?.pct == null ? "" : String(r.pct);
        out.push(
          `<tr class="baza-attempt-row">` +
          `<td class="w-date"></td>` +
          `<td class="w-ex"></td>` +
          `<td class="w-task"></td>` +
          `<td class="w-req"></td>` +
          `<td class="w-approach">${escapeHtml(formatBazaApproachCell(r))}</td>` +
          `<td class="w-ok">${escapeHtml(ok)}</td>` +
          `<td class="w-pct">${escapeHtml(pct)}</td>` +
          `</tr>`,
        );
        continue;
      }
      const dIso = String(r?.date ?? "");
      const d = dIso ? formatIsoDateAsDdMmYyyy(dIso) ?? dIso : "";
      const exRaw = String(r?.exercise ?? "");
      const ex = exRaw.trim() ? formatBazaExerciseCell(exRaw) : "";
      if (ex.trim()) clusterExercise = exRaw;
      const task = r?.task == null ? "" : String(r.task);
      const req = formatBazaReqCell(clusterExercise, Number(r?.task ?? 0), r?.ok ?? null, r?.sets ?? null);
      const ok = r?.ok == null ? "" : String(r.ok);
      const pct = r?.pct == null ? "" : String(r.pct);
      const isClusterFirst = Boolean(d.trim()) || Boolean(ex.trim());
      const rowClasses = [];
      if (isClusterFirst) rowClasses.push("baza-cluster-first");
      if (r?.multiBold) rowClasses.push("baza-multi-summary");
      const trClass = rowClasses.length ? ` class="${rowClasses.join(" ")}"` : "";
      out.push(
        `<tr${trClass}>` +
        `<td class="w-date">${escapeHtml(d)}</td>` +
        `<td class="w-ex">${escapeHtml(ex)}</td>` +
        `<td class="w-task">${escapeHtml(task)}</td>` +
        `<td class="w-req">${escapeHtml(req)}</td>` +
        `<td class="w-approach">${escapeHtml(formatBazaApproachCell(r))}</td>` +
        `<td class="w-ok">${escapeHtml(ok)}</td>` +
        `<td class="w-pct">${escapeHtml(pct)}</td>` +
        `</tr>`,
      );
    }
    tbody.innerHTML = out.join("");
    syncBazaOkPctColumnsToDiagram();
  };

  const refreshFromDb = async () => {
    if (typeof BtcaBazaDesktop !== "undefined") {
      await BtcaBazaDesktop.refreshForeignState();
    }
    let st = null;
    try {
      st = await window.bisa.dbBazaCombinedStats(getDbLevelKey());
    } catch {
      st = null;
    }
    if (typeof BtcaBazaDesktop !== "undefined") {
      await BtcaBazaDesktop.refreshCombinedStats();
    }
    const empty = !st || Boolean(st.empty) || Number(st.totalRows ?? 0) <= 0;

    if (empty) {
      setPeriodEmptyUi(true);
      setExerciseEmptyUi(true);
      setTaskEmptyUi(true);
      bazaSel.innerHTML = "";
      if (diagramPanel instanceof HTMLElement) diagramPanel.style.display = "none";
      showEmptyTableBodyOnly();
      updateBazaDiagram(null);
      syncBazaChartPanelLayout();
      return;
    }

    // БД не пустая — включаем поля периода; белый фон задаёт enabled-состояние CSS.
    setPeriodEmptyUi(false);

    syncBazaToolbarDateFace("bazaPeriodFrom", "bazaPeriodFromFace", "Дата начала периода");
    syncBazaToolbarDateFace("bazaPeriodTo", "bazaPeriodToFace", "Дата окончания периода");

    // Период: порядок дат не важен (борьба с «драками» при вводе).
    const raw = currentPeriod();
    let from = raw.from;
    let to = raw.to;
    if (from && to && from > to) {
      const tmp = from;
      from = to;
      to = tmp;
    }
    // Если обе даты равны — это один день (не "всё время")
    // (в SQLite BETWEEN уже инклюзивный, но фиксируем намерение здесь).

    // 1) упражнения, доступные за период (без привязки к текущему упражнению/задаче)
    /** @type {{ ok?: boolean, isEmpty?: boolean, exercises?: string[], rows?: any[] }|null} */
    let exRes = null;
    try {
      exRes = await window.bisa.dbBazaQuery(getDbLevelKey(), { from, to, exercise: "all", task: "all" });
    } catch {
      exRes = null;
    }
    const ownExKeys = Array.isArray(exRes?.exercises) ? exRes.exercises : [];

    /** @type {string[]} */
    let foreignExKeys = [];
    if (getAppTrainingLevel() === 2) {
      try {
        const hasForeign = await window.bisa.dbHasForeignDatabase(getDbLevelKey());
        if (hasForeign) {
          const fRes = await window.bisa.dbBazaQueryWithSource(getDbLevelKey(), {
            from,
            to,
            exercise: "all",
            task: "all",
            source: "foreign",
          });
          foreignExKeys = Array.isArray(fRes?.exercises) ? fRes.exercises : [];
        }
      } catch {
        foreignExKeys = [];
      }
    }

    const prevExercise = String(bazaSel.value || "");
    await setExerciseOptionsFromDb(ownExKeys, foreignExKeys, prevExercise);

    const showAllMode =
      getAppTrainingLevel() === 2 &&
      typeof /** @type {any} */ (globalThis).BtcaBazaDesktop?.isShowAllMode === "function" &&
      /** @type {any} */ (globalThis).BtcaBazaDesktop.isShowAllMode();
    if (showAllMode) {
      bazaSel.value = "all";
      if (exerciseBtn) exerciseBtn.textContent = "Все";
      /** @type {any} */ (globalThis).BtcaBazaDesktop?.onExerciseSelectChange?.("all", { preserveShowAll: true });
      setExerciseEmptyUi(false);
      activeTaskKey = "all";
      if (taskBtn) taskBtn.textContent = "Все";
      syncBazaTaskFieldState();
      syncBazaExercisePickerFromSelect();
      rebuildBazaExercisePickerMenu();
      syncDiagramVisibility();
      await renderFullDbTable();
      updateBazaDiagram(null);
      syncBazaChartPanelLayout();
      return;
    }

    const dataSrc =
      typeof BtcaBazaDesktop !== "undefined" && typeof BtcaBazaDesktop.getDataSource === "function"
        ? BtcaBazaDesktop.getDataSource()
        : "own";
    const sectionExKeys = dataSrc === "foreign" ? foreignExKeys : ownExKeys;
    setExerciseEmptyUi(sectionExKeys.length === 0);
    if (sectionExKeys.length === 0) {
      setTaskEmptyUi(true);
      syncDiagramVisibility();
      showEmptyTableBodyOnly();
      updateBazaDiagram(null);
      syncBazaChartPanelLayout();
      return;
    }

    // 2) таблица: либо все упражнения, либо одно выбранное
    const effectiveExercise = String(bazaSel.value || "");
    const foreignVal =
      /** @type {any} */ (globalThis).BtcaBazaDesktop?.BAZA_FOREIGN_DATA ?? "__foreign_data__";
    syncDiagramVisibility();
    let res = null;
    /** @type {{ ok?: boolean, tasks?: number[], rows?: any[] }|null} */
    let r2 = null;
    try {
      const q =
        typeof BtcaBazaDesktop !== "undefined"
          ? BtcaBazaDesktop.resolveQuery(effectiveExercise)
          : { source: "own", exerciseForQuery: effectiveExercise === "all" ? "all" : effectiveExercise };
      const exForQuery = q.exerciseForQuery === "all" ? "all" : q.exerciseForQuery;
      r2 = await window.bisa.dbBazaQueryWithSource(getDbLevelKey(), {
        from,
        to,
        exercise: exForQuery,
        task: "all",
        source: q.source,
      });
    } catch {
      r2 = null;
    }
    const tasks = Array.isArray(r2?.tasks) ? r2.tasks : [];
    if (effectiveExercise === "all" || effectiveExercise === foreignVal) {
      // «Все»: задача фиксирована как «Все», но логика таблицы/кластеры/окраска — как у конкретного упражнения:
      // группируем по (дата, упражнение) и показываем все задачи упражнения (даже если пустые).
      activeTaskKey = "all";
      allowedTaskKeys = [];
      if (taskBtn) taskBtn.textContent = "Все";
      syncBazaTaskFieldState();
      syncBazaExercisePickerFromSelect();
      rebuildBazaExercisePickerMenu();
      renderDiagramLegend();

      await renderPeriodBazaTableSections(from, to, effectiveExercise, foreignVal);
      updateBazaDiagram(null);
      syncBazaChartPanelLayout();
      return;
    }

    // Список Задача — только номера с реальными данными в БД (ok/sets), как упражнения в списке.
    const rules = exerciseRules(b5FromSelectValue(effectiveExercise));
    const tasksWithDataFromRows = () => {
      /** @type {Set<number>} */
      const seen = new Set();
      const rows = Array.isArray(r2?.rows) ? r2.rows : [];
      for (const r of rows) {
        const t = Number(r?.task ?? 0);
        if (!Number.isInteger(t) || t < 1 || t > 12) continue;
        const ok = r?.ok == null ? null : Number(r.ok);
        const sets = r?.sets == null ? null : Number(r.sets);
        if ((ok != null && Number.isFinite(ok) && ok > 0) || (sets != null && Number.isFinite(sets) && sets > 0)) {
          seen.add(t);
        }
      }
      if (seen.size) return [...seen].sort((a, b) => a - b).map(String);
      const fromQuery = Array.isArray(r2?.tasks) ? r2.tasks : [];
      return fromQuery
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 12)
        .sort((a, b) => a - b)
        .map(String);
    };
    allowedTaskKeys = tasksWithDataFromRows();
    renderDiagramLegend();

    // если выбранная задача отсутствует в списке — сбросить на "Все"
    if (activeTaskKey !== "all" && !allowedTaskKeys.includes(String(activeTaskKey))) {
      activeTaskKey = "all";
      if (taskBtn) taskBtn.textContent = "Все";
      try {
        const q2 =
          typeof BtcaBazaDesktop !== "undefined"
            ? BtcaBazaDesktop.resolveQuery(effectiveExercise)
            : { source: "own", exerciseForQuery: effectiveExercise };
        r2 = await window.bisa.dbBazaQueryWithSource(getDbLevelKey(), {
          from,
          to,
          exercise: q2.exerciseForQuery,
          task: "all",
          source: q2.source,
        });
      } catch {
        /* ignore */
      }
    }
    res = r2;

    syncBazaTaskFieldState();

    syncBazaExercisePickerFromSelect();
    rebuildBazaExercisePickerMenu();
    // пересобрать меню задач под выбранное упражнение
    if (taskBtn) taskBtn.textContent = taskOptionsList().find((o) => o.key === activeTaskKey)?.label ?? "Все";
    // @ts-ignore
    if (typeof taskMenu === "object") {
      // меню строится on-open, но опции берутся из taskOptionsList()
    }

    // Расширяем строки: для каждой даты показываем все задачи упражнения (даже если по ним пусто)
    /** @type {any[]} */
    const rawRows = Array.isArray(res?.rows) ? res.rows : [];
    /** @type {Map<string, Map<number, any>>} */
    const byDate = new Map();
    for (const r of rawRows) {
      const d = String(r?.date ?? "");
      const t = Number(r?.task ?? 0);
      if (!d || !Number.isFinite(t)) continue;
      let m = byDate.get(d);
      if (!m) {
        m = new Map();
        byDate.set(d, m);
      }
      m.set(t, r);
    }

    /** @type {any[]} */
    const expanded = [];
    const dates = [...byDate.keys()].sort((a, b) => a.localeCompare(b));
    const allowedTasksNum = allowedTaskKeys.map((k) => Number(k)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 12);

    for (const d of dates) {
      const m = byDate.get(d) ?? new Map();
      let first = true;
      for (const t of allowedTasksNum) {
        const r = m.get(t);
        const reqFromRule = rules?.requiredByTask?.[t - 1] ?? null;
        const attempts = Array.isArray(r?.attempts) ? r.attempts : [];
        expanded.push({
          date: first ? d : "",
          exercise: first ? effectiveExercise : "",
          task: t,
          req: r?.req ?? (reqFromRule == null ? null : Number(reqFromRule)),
          ok: r?.ok ?? null,
          pct: r?.pct ?? null,
          sets: r?.sets ?? null,
          attempts,
          isAttempt: false,
          approachNo: null,
          multiBold: countBazaApproaches({ ok: r?.ok, sets: r?.sets, attempts }) >= 2,
        });
        if (attempts.length > 1) {
          for (let ai = 0; ai < attempts.length; ai += 1) {
            const a = attempts[ai];
            expanded.push({
              date: "",
              exercise: "",
              task: null,
              req: null,
              ok: a?.ok ?? null,
              pct: a?.pct ?? null,
              sets: null,
              attempts: [],
              isAttempt: true,
              approachNo: ai + 1,
              multiBold: false,
            });
          }
        }
        first = false;
      }
    }

    if (effectiveExercise !== "all" && effectiveExercise !== foreignVal && effectiveExercise !== "" && expanded.length === 0) {
      const preferAllValue = dataSrc === "foreign" ? foreignVal : "all";
      const preferAll =
        [...bazaSel.options].find(
          (o) => o.value === preferAllValue && !o.disabled && (o.dataset.bazaSource ?? "own") === dataSrc,
        ) ?? [...bazaSel.options].find((o) => o.value === preferAllValue && !o.disabled);
      if (preferAll) {
        bazaSel.selectedIndex = preferAll.index;
        /** @type {any} */ (globalThis).BtcaBazaDesktop?.onExerciseSelectChange?.(String(bazaSel.value || ""));
      }
      activeTaskKey = "all";
      if (taskBtn) taskBtn.textContent = "Все";
      syncDiagramVisibility();
      showEmptyTableBodyOnly();
      updateBazaDiagram(null);
      syncBazaChartPanelLayout();
      syncBazaExercisePickerFromSelect();
      return;
    }

    await renderPeriodBazaTableSections(from, to, effectiveExercise, foreignVal);
    syncDiagramHeight();
    updateBazaDiagram(expanded);
    syncBazaChartPanelLayout();
  };

  const applyBazaStateInner = (st) => {
    if (!st || typeof st !== "object") return;
    const n = /** @type {Record<string, unknown>} */ (st);
    const rawEv0 = typeof n.exerciseValue === "string" ? n.exerciseValue : "";
    const foreignVal = /** @type {any} */ (globalThis).BtcaBazaDesktop?.BAZA_FOREIGN_DATA ?? "__foreign_data__";
    const dataSource0 = n.dataSource === "foreign" || rawEv0 === foreignVal ? "foreign" : "own";
    let ev0 = rawEv0;
    if (ev0 === "all" && dataSource0 === "foreign") ev0 = foreignVal;
    const tk0 = typeof n.taskKey === "string" ? n.taskKey : "all";

    const preferredOpt =
      ev0
        ? [...bazaSel.options].find(
          (o) => o.value === ev0 && !o.disabled && (o.dataset.bazaSource ?? "own") === dataSource0,
        ) ?? [...bazaSel.options].find((o) => o.value === ev0 && !o.disabled)
        : null;
    if (preferredOpt) {
      bazaSel.selectedIndex = preferredOpt.index;
    } else if (bazaSel.options[0]) {
      const first = [...bazaSel.options].find((o) => !o.disabled);
      if (first) bazaSel.selectedIndex = first.index;
    }
    /** @type {any} */ (globalThis).BtcaBazaDesktop?.onExerciseSelectChange?.(String(bazaSel.value || ""), {
      preserveShowAll: n.showAll === true,
    });

    const taskNum = Number(tk0);
    const taskOk = tk0 === "all" || (Number.isInteger(taskNum) && taskNum >= 1 && taskNum <= 12);
    activeTaskKey = taskOk ? tk0 : "all";
    if (taskBtn) {
      taskBtn.textContent = taskOptionsList().find((o) => o.key === activeTaskKey)?.label ?? "Все";
    }

    const fromInp = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodFrom"));
    const toInp = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodTo"));
    if (fromInp && toInp) {
      if (typeof n.periodFrom === "string" && /^\d{4}-\d{2}-\d{2}$/.test(n.periodFrom)) {
        fromInp.value = n.periodFrom;
      } else if ("periodFrom" in n) {
        fromInp.value = "";
      }
      if (typeof n.periodTo === "string" && /^\d{4}-\d{2}-\d{2}$/.test(n.periodTo)) {
        toInp.value = n.periodTo;
      } else if ("periodTo" in n) {
        toInp.value = "";
      }
      syncBazaToolbarDateFace("bazaPeriodFrom", "bazaPeriodFromFace", "Дата начала периода");
      syncBazaToolbarDateFace("bazaPeriodTo", "bazaPeriodToFace", "Дата окончания периода");
    }

    if (n.showAll === true) {
      /** @type {any} */ (globalThis).BtcaBazaDesktop?.setShowAllMode?.(true);
    } else if ("showAll" in n) {
      /** @type {any} */ (globalThis).BtcaBazaDesktop?.setShowAllMode?.(false);
    }

    syncBazaExercisePickerFromSelect();
    syncBazaTaskFieldState();
  };

  const init = async () => {
    /** @type {{ closeExercise: () => void, closeTask: () => void }} */
    const bazaPickerPair = {
      closeExercise: () => { },
      closeTask: () => { },
    };

    if (taskBtn && taskMenu) {
      bazaPickerPair.closeTask = wireNavExerciseLikePicker(
        taskBtn,
        taskMenu,
        () => taskOptionsList(),
        () => activeTaskKey,
        (key, label) => {
          const exVal = String(bazaSel.value || "");
          const foreignAllVal =
            /** @type {any} */ (globalThis).BtcaBazaDesktop?.BAZA_FOREIGN_DATA ?? "__foreign_data__";
          if (exVal === "all" || exVal === foreignAllVal) {
            // При «Все» задача всегда «Все», но пересчёт всё равно обязателен.
            activeTaskKey = "all";
            taskBtn.textContent = "Все";
          } else {
            activeTaskKey = key;
            taskBtn.textContent = label;
          }
          syncDiagramVisibility();
          schedulePersistUiState();
          void refreshFromDb();
        },
        () => bazaPickerPair.closeExercise(),
      );
    }

    if (exerciseBtn && exerciseMenu) {
      bazaPickerPair.closeExercise = wireBazaExercisePicker(() => bazaPickerPair.closeTask());
    }

    bazaSel.addEventListener("change", () => {
      /** @type {any} */ (globalThis).BtcaBazaDesktop?.onExerciseSelectChange?.(String(bazaSel.value || ""));
      syncBazaExercisePickerFromSelect();
      syncDiagramVisibility();
      // Прокрутка при выборе упражнения:
      // - «Все» → к началу таблицы
      // - конкретное упражнение → к началу окна диаграммы
      const v = String(bazaSel.value || "");
      const foreignVal =
        /** @type {any} */ (globalThis).BtcaBazaDesktop?.BAZA_FOREIGN_DATA ?? "__foreign_data__";
      if (v === "all" || v === foreignVal) {
        const wrap = document.querySelector(".baza-period-results-wrap");
        if (wrap instanceof HTMLElement) scrollBazaTo(wrap);
      } else {
        if (diagramPanel instanceof HTMLElement) scrollBazaTo(diagramPanel);
        // Как PWA: зафиксировать упражнение на листе «Упражнения» (фильтр), без активации на «Форме».
        /** @type {any} */ (globalThis).btcaApplyNavPickerState?.({
          sectionKey: "all",
          exerciseKey: v,
        });
      }
      activeTaskKey = "all";
      if (taskBtn) taskBtn.textContent = "Все";
      syncBazaTaskFieldState();
      schedulePersistUiState();
      void refreshFromDb();
    });

    /** @type {any} */ (globalThis).btcaGetBazaState = () => ({
      exerciseValue: bazaSel.value ?? "",
      dataSource:
        typeof /** @type {any} */ (globalThis).BtcaBazaDesktop?.getDataSource === "function"
          ? /** @type {any} */ (globalThis).BtcaBazaDesktop.getDataSource()
          : "own",
      taskKey: activeTaskKey,
      periodFrom: /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodFrom"))?.value ?? "",
      periodTo: /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodTo"))?.value ?? "",
    });
    /** @type {any} */ (globalThis).btcaApplyBazaState = applyBazaStateInner;

    syncBazaExercisePickerFromSelect();
    syncBazaExercisePickerWidthFromForma();
    syncBazaPeriodWidthsFromForma();
    syncBazaChartPanelLayout();
    /** @type {any} */ (globalThis).btcaRefreshBaza = () => void refreshFromDb();
    /** @type {any} */ (globalThis).btcaSyncBazaDiagramHeight = () => {
      syncDiagramHeight();
      scheduleBazaDiagramRedraw();
    };
    /* Узкая колонка: по максимуму из «Все» и «12» (на кнопке) + стрелка и небольшой запас (без min 200px). */
    setNavFilterPickersFixedWidth(
      [taskFilter].filter(Boolean),
      [[{ key: "all", label: "Все" }, { key: "12", label: "12" }]],
      { minOuterWidth: 0, horizontalPad: 10 },
    );
    syncBazaExercisePickerWidthFromForma();
    syncBazaPeriodWidthsFromForma();
    syncBazaChartPanelLayout();
    window.addEventListener(
      "resize",
      () => {
        syncBazaExercisePickerWidthFromForma();
        syncBazaPeriodWidthsFromForma();
        syncBazaChartPanelLayout();
      },
      { passive: true },
    );
    btcaNavExercisePickerWidthSyncers.push(syncBazaExercisePickerWidthFromForma);
    btcaNavExercisePickerWidthSyncers.push(syncBazaPeriodWidthsFromForma);
    btcaNavExercisePickerWidthSyncers.push(syncBazaChartPanelLayout);
    publishBtcaNavSyncGlobals();

    periodFrom?.addEventListener("change", () => {
      /** @type {any} */ (globalThis).BtcaBazaDesktop?.setShowAllMode?.(false);
      syncDiagramVisibility();
      schedulePersistUiState();
      void refreshFromDb();
    });
    periodTo?.addEventListener("change", () => {
      /** @type {any} */ (globalThis).BtcaBazaDesktop?.setShowAllMode?.(false);
      syncDiagramVisibility();
      schedulePersistUiState();
      void refreshFromDb();
    });

    window.addEventListener(
      "resize",
      () => {
        syncDiagramHeight();
        scheduleBazaDiagramRedraw();
      },
      { passive: true },
    );

    if (diagramPlot instanceof HTMLElement && typeof ResizeObserver !== "undefined") {
      const ro = new ResizeObserver(() => scheduleBazaDiagramRedraw());
      ro.observe(diagramPlot);
    }
  };

  return init();
}

/** Ключ каталога «Весь список» на листе «Полезности». */
const POLEZ_ALL = "all";

/** Идентификатор пункта «Словарь» в `polezNavCatalog.json`. */
const POLEZ_DICT_ID = "dict";

/**
 * Данные листа «Полезности» — JSON из `renderer/data/` (те же файлы, что у PWA Level 3 `web/public/level3/data/`).
 * Тексты Описаний берутся из `polezSourceIndex.json` (собран из `*_structured.txt`), `polezDescriptions.json` — запасной вариант.
 * @type {{
 *   loaded: boolean,
 *   catalog: { key: string, label: string, file: string|null }[],
 *   nav: { sections: any[] },
 *   sourceIndex: Record<string, any>,
 *   links: { num: string, title: string, href: string }[],
 *   descriptions: Record<string, { title?: string, body?: string }>,
 * }}
 */
const polezData = {
  loaded: false,
  catalog: [],
  nav: { sections: [] },
  sourceIndex: {},
  links: [],
  descriptions: {},
};

/** @type {Promise<typeof polezData>|null} */
let polezDataPromise = null;

/**
 * Загрузить JSON листа «Полезности» (один раз).
 * @returns {Promise<typeof polezData>}
 */
function loadPolezData() {
  if (polezData.loaded) return Promise.resolve(polezData);
  if (polezDataPromise) return polezDataPromise;
  /**
   * @param {string} name
   * @param {any} fallback
   */
  const fetchJson = async (name, fallback) => {
    try {
      const res = await fetch(`./data/${name}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      console.warn(`[polez] не удалось загрузить ${name}`, e);
      return fallback;
    }
  };
  polezDataPromise = (async () => {
    const [catalog, nav, sourceIndex, links, descriptions] = await Promise.all([
      fetchJson("polezCatalog.json", []),
      fetchJson("polezNavCatalog.json", { sections: [] }),
      fetchJson("polezSourceIndex.json", {}),
      fetchJson("polezLinks.json", []),
      fetchJson("polezDescriptions.json", {}),
    ]);
    polezData.catalog = Array.isArray(catalog) ? catalog : [];
    polezData.nav = nav && Array.isArray(nav.sections) ? nav : { sections: [] };
    polezData.sourceIndex = sourceIndex && typeof sourceIndex === "object" ? sourceIndex : {};
    polezData.links = Array.isArray(links) ? links : [];
    polezData.descriptions = descriptions && typeof descriptions === "object" ? descriptions : {};
    polezData.loaded = true;
    return polezData;
  })();
  return polezDataPromise;
}

/**
 * Медиа `assets/level3/polez`: относительный путь (`1.4/1.jpg`, нижний регистр) → `file://` URL.
 * @type {Map<string, string>}
 */
const polezMediaUrlByRel = new Map();
/** @type {Promise<void>|null} */
let polezMediaPromise = null;

/** @param {string} rel */
function polezMediaKey(rel) {
  return String(rel ?? "").trim().replace(/\\/g, "/").replace(/^\/+/, "").toLowerCase();
}

/** Загрузить список медиа из main (`app:polezAssets`) один раз. */
function loadPolezMedia() {
  if (polezMediaPromise) return polezMediaPromise;
  polezMediaPromise = (async () => {
    try {
      const listed = await /** @type {any} */ (window.bisa).listPolezAssets?.();
      for (const it of Array.isArray(listed) ? listed : []) {
        const key = polezMediaKey(it.rel ?? it.file);
        if (key && it.url) polezMediaUrlByRel.set(key, it.url);
      }
    } catch {
      /* ignore */
    }
  })();
  return polezMediaPromise;
}

/**
 * @param {string|null|undefined} rel — путь вида `1.4/1.jpg`
 * @returns {string}
 */
function polezMediaUrl(rel) {
  return polezMediaUrlByRel.get(polezMediaKey(rel ?? "")) ?? "";
}

/** @param {string|null|undefined} file */
function isPolezVideoFile(file) {
  return /\.mp4$/i.test(String(file ?? ""));
}

/** @returns {any[]} */
function polezNavSections() {
  const cat = polezData.nav;
  return cat && Array.isArray(cat.sections) ? cat.sections : [];
}

/** @param {any} item */
function polezNavItemKey(item) {
  if (!item) return "";
  if (item.id) return String(item.id);
  if (item.hot != null && item.hot !== "") return String(item.hot);
  return "";
}

/** @param {any} item */
function isPolezDictionaryItem(item) {
  return Boolean(item && (item.kind === "dictionary" || item.id === POLEZ_DICT_ID || item.docId === "2.3"));
}

/**
 * Пункт каталога по `hot` или `id` (как PWA `polezNavItemByKey`).
 * @param {string} key
 * @returns {any|null}
 */
function polezNavItemByKey(key) {
  const k = String(key ?? "");
  if (!k || k === POLEZ_ALL) return null;
  for (const sec of polezNavSections()) {
    for (const it of sec.items || []) {
      if (it.id && String(it.id) === k) return it;
      if (it.hot != null && String(it.hot) === k) return it;
    }
  }
  return null;
}

/**
 * Пункт каталога с рисунком `figN` (старый ключ состояния `fig10` → новый `hot`).
 * @param {string} figKey
 * @returns {any|null}
 */
function polezNavItemByFigKey(figKey) {
  if (!figKey) return null;
  for (const sec of polezNavSections()) {
    for (const it of sec.items || []) {
      if (isPolezSheetFigureItem(it) && it.figKey === figKey) return it;
    }
  }
  return null;
}

/** @param {number|string|null|undefined} hot */
function formatPolezHotDisplay(hot) {
  if (hot === 0 || hot === "0") return "000";
  return String(hot ?? "");
}

/** @param {string} catalogKey */
function polezCatalogLabelForKey(catalogKey) {
  if (catalogKey === POLEZ_ALL) return "Весь список";
  const item = polezNavItemByKey(catalogKey);
  if (!item) return "Весь список";
  if (isPolezDictionaryItem(item) || item.hot == null || item.hot === "") return String(item.title ?? "");
  return `${formatPolezHotDisplay(item.hot)} 🔥 ${item.title}`;
}

/**
 * Строка `polezCatalog.json` (рисунок на листе) по `figKey`.
 * @param {string|null|undefined} figKey
 */
function polezFigRow(figKey) {
  if (!figKey || figKey === "links") return null;
  return polezData.catalog.find((r) => r.key === figKey) ?? null;
}

/** @param {string} key */
function polezSourceEntry(key) {
  const k = String(key ?? "");
  return k ? (polezData.sourceIndex[k] ?? null) : null;
}

/**
 * Медиа на листе — только раздел 1.4 (`figN`); остальное — в Описании.
 * @param {any} item
 */
function isPolezSheetFigureItem(item) {
  return Boolean(item && item.docId === "1.4" && item.figKey && /^fig\d+$/i.test(String(item.figKey)));
}

/**
 * В Описании есть видео-фигура — на лист не выносим.
 * @param {any} item
 */
function polezSourceHasInlineVideo(item) {
  const entry = item ? polezSourceEntry(polezNavItemKey(item)) : null;
  const figs = entry && Array.isArray(entry.figures) ? entry.figures : [];
  return figs.some((f) => isPolezVideoFile(f && f.file));
}

/**
 * Раздел 1 с рисунком на листе — кнопка «Описание»; видео и остальное — сразу Описание.
 * @param {any} item
 */
function polezOpensDescImmediately(item) {
  if (!item) return false;
  if (polezSourceHasInlineVideo(item) && !isPolezSheetFigureItem(item)) return true;
  if (String(item.sectionId ?? "") !== "1") return true;
  return !isPolezSheetFigureItem(item);
}

/**
 * На уровне 1 скрыты пункты с рисунками из `POLEZ_LEVEL1_HIDDEN_CATALOG_KEYS` (как раньше карточки).
 * @param {any} item
 */
function polezItemAllowedForLevel(item) {
  if (!item) return false;
  if (getAppTrainingLevel() !== 1) return true;
  return !(isPolezSheetFigureItem(item) && POLEZ_LEVEL1_HIDDEN_CATALOG_KEYS.has(String(item.figKey)));
}

/**
 * Нормализация для поиска в Каталоге: регистр + пробелы. Знаки препинания сохраняем — «см.» ≠ «см».
 * @param {unknown} s
 */
function normalizePolezSearch(s) {
  return String(s ?? "")
    .toLowerCase()
    .replace(/\u00a0/g, " ")
    .replace(/[\u2013\u2014\u2212\u2010]/g, "-")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Совпадение поисковой фразы с текстом Описания пункта.
 * @param {any} item
 * @param {string} searchRaw
 */
function polezDescriptionContentMatch(item, searchRaw) {
  const q = String(searchRaw ?? "").trim();
  if (!q) return true;
  const nq = normalizePolezSearch(q);
  if (!nq) return true;
  const key = polezNavItemKey(item) || (isPolezDictionaryItem(item) ? POLEZ_DICT_ID : "");
  if (!key) return false;
  const entry = polezSourceEntry(key);
  const text = entry && entry.text ? String(entry.text) : "";
  if (!text) return false;
  if (text.toLowerCase().includes(q.toLowerCase())) return true;
  return normalizePolezSearch(text).includes(nq);
}

/**
 * @param {any} item
 * @param {string} searchRaw
 */
function polezItemMatchesSearch(item, searchRaw) {
  const q = String(searchRaw ?? "").trim();
  if (!q) return true;
  // Чистый номер → только точный горячий номер (000 / 0 / N)
  if (/^\d+$/.test(q)) {
    if (isPolezDictionaryItem(item) || item.hot == null || item.hot === "") return false;
    if (q === "000" || q === "0") return item.hot === 0 || String(item.hot) === "0";
    return String(item.hot) === q;
  }
  const nq = normalizePolezSearch(q);
  if (!nq) return true;
  // Название пункта
  if (normalizePolezSearch(item.title).includes(nq)) return true;
  // Всё содержание Описания
  return polezDescriptionContentMatch(item, q);
}

/**
 * Пункты выпадающего «Каталога»: «Весь список», затем разделы (заголовки групп) и пункты (`hot 🔥 название`).
 * Поиск — по hot / названию пункта / тексту Описания, не по названию раздела.
 * @param {string} [searchRaw]
 * @returns {{ key: string, label: string, group?: boolean }[]}
 */
function buildPolezCatalogOptions(searchRaw) {
  /** @type {{ key: string, label: string, group?: boolean, catalogAll?: boolean, catalogNoHot?: boolean, catalogHot?: string, catalogTitle?: string }[]} */
  const options = [{ key: POLEZ_ALL, label: "Весь список", catalogAll: true, catalogTitle: "Весь список" }];
  const q = String(searchRaw ?? "").trim();
  for (const sec of polezNavSections()) {
    const allowed = (sec.items || []).filter((it) => polezItemAllowedForLevel(it));
    const itemsToShow = q ? allowed.filter((it) => polezItemMatchesSearch(it, q)) : allowed;
    if (!itemsToShow.length) continue;
    options.push({ key: `__section:${sec.id}`, label: String(sec.title ?? ""), group: true });
    for (const it of itemsToShow) {
      if (isPolezDictionaryItem(it) || it.hot == null || it.hot === "") {
        const title = String(it.title ?? "");
        options.push({
          key: polezNavItemKey(it) || POLEZ_DICT_ID,
          label: title,
          catalogNoHot: true,
          catalogTitle: title,
        });
        continue;
      }
      const hotDisp = formatPolezHotDisplay(it.hot);
      const title = String(it.title ?? "");
      options.push({
        key: String(it.hot),
        label: `${hotDisp} 🔥 ${title}`,
        catalogHot: hotDisp,
        catalogTitle: title,
      });
    }
  }
  return options;
}

/** @param {any} item */
function polezSectionTitleForItem(item) {
  if (!item) return "";
  if (item.sectionTitle) return String(item.sectionTitle);
  const itemKey = polezNavItemKey(item);
  for (const sec of polezNavSections()) {
    for (const it of sec.items || []) {
      if (itemKey && polezNavItemKey(it) === itemKey) return String(sec.title ?? "");
    }
  }
  return "";
}

// ---- Форматирование Описаний (порт PWA `formatPolezSourceBody` / `formatPolezDictionaryBody`) ----

/** @param {string} docId */
function polezFootnotesForDoc(docId) {
  const meta = polezData.sourceIndex && polezData.sourceIndex.__footnotes;
  if (!meta || !docId) return {};
  return meta[docId] || {};
}

/**
 * Старые тексты `polezDescriptions.json`: разрешены только `<b>`, `<i>`, `<a href>`; остальное экранируется.
 * @param {string} body
 */
function formatPolezLegacyBody(body) {
  return escapeHtml(body)
    .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/g, "<strong>$1</strong>")
    .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/g, "<em>$1</em>")
    .replace(
      /&lt;a\s+href=&quot;(https?:\/\/[^&]+)&quot;(\s+target=&quot;_blank&quot;)?(\s+rel=&quot;noopener noreferrer&quot;)?&gt;([\s\S]*?)&lt;\/a&gt;/g,
      '<a href="$1" target="_blank" rel="noopener noreferrer">$4</a>',
    )
    .replace(/\n/g, "<br>");
}

/** @param {string} text */
function gluePolezLinkNewlines(text) {
  let s = String(text ?? "");
  s = s.replace(/\{\s*\n+\s*/g, "{").replace(/\n+\s*\}/g, "}");
  s = s.replace(/\[\s*\n+\s*/g, "[").replace(/\n+\s*\]/g, "]");
  s = s.replace(/\n+\s*(?=\{\d+\})/g, " ");
  s = s.replace(/\n+\s*(?=https?:\/\/)/gi, " ");
  s = s.replace(/(\{\d+\})\s*\n+(?=\{)/g, "$1 ");
  s = s.replace(/(https?:\/\/[^\s\n]+)([.,;:)\]»"']*)\s*\n+(?=[{[])/gi, "$1$2 ");
  return s;
}

/** @param {string} text */
function softGluePolezMarkers(text) {
  let s = String(text ?? "");
  s = s.replace(/\{\s*\n+\s*/g, "{").replace(/\n+\s*\}/g, "}");
  s = s.replace(/\[\s*\n+\s*/g, "[").replace(/\n+\s*\]/g, "]");
  return s;
}

/** @param {string} text */
function stripPolezBotPointRefs(text) {
  let s = String(text ?? "");
  s = s.replace(/п\.\s*\n+\s*/gi, "п. ");
  s = s.replace(/см\.\s*\n+\s*/gi, "см. ");
  s = gluePolezLinkNewlines(s);
  s = s.replace(/см\.\s*п\.\s*\d+(?:\.\d+)+\s*(?=\{)/gi, "см. ");
  s = s.replace(/п\.\s*\d+(?:\.\d+)+\s*(?=\{)/gi, "");
  s = s.replace(/[^\S\n]{2,}/g, " ");
  s = s.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
  return s;
}

/**
 * `<b>`, `<i>`, `<a>` и голые URL в уже экранированном HTML.
 * @param {string} escapedHtml
 */
function applyPolezInlineMarkup(escapedHtml) {
  let html = String(escapedHtml ?? "");
  html = html
    .replace(/&lt;b&gt;([\s\S]*?)&lt;\/b&gt;/g, "<strong>$1</strong>")
    .replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/g, "<em>$1</em>");
  html = html.replace(
    /&lt;a\s+href=&quot;(https?:\/\/[^&]+)&quot;(\s+target=&quot;_blank&quot;)?(\s+rel=&quot;noopener noreferrer&quot;)?&gt;([\s\S]*?)&lt;\/a&gt;/g,
    '<a href="$1" target="_blank" rel="noopener noreferrer">$4</a>',
  );
  html = html.replace(/(https?:\/\/[^\s&<]+)/g, (_m, url) => {
    const clean = String(url).replace(/[.,;:)\]»]+$/u, "");
    const trail = String(url).slice(clean.length);
    return `<a href="${clean}" target="_blank" rel="noopener noreferrer">${clean}</a>${trail}`;
  });
  return html;
}

/**
 * Подсветка поискового запроса в уже собранном HTML (только текстовые узлы между тегами).
 * @param {string} html
 * @param {string} searchRaw
 */
function highlightInHtmlText(html, searchRaw) {
  const q = String(searchRaw ?? "").trim();
  if (!q || !html) return html || "";
  const qLower = q.toLowerCase();
  const qLen = q.length;
  return String(html)
    .split(/(<[^>]+>)/g)
    .map((part) => {
      if (!part || part.charAt(0) === "<") return part;
      const lower = part.toLowerCase();
      let out = "";
      let pos = 0;
      let guard = 0;
      while (pos < part.length && guard < 500) {
        guard += 1;
        const hit = lower.indexOf(qLower, pos);
        if (hit < 0) break;
        out += part.slice(pos, hit);
        out += `<span class="polez-desc-hit">${part.slice(hit, hit + qLen)}</span>`;
        pos = hit + qLen;
      }
      out += part.slice(pos);
      return out;
    })
    .join("");
}

/** @param {string} rest */
function extractDictionaryTermName(rest) {
  const s = String(rest ?? "");
  let end = s.length;
  const idxParen = s.indexOf("(");
  const dashMatch = /[—–]/.exec(s);
  if (idxParen >= 0) end = Math.min(end, idxParen);
  if (dashMatch && dashMatch.index >= 0) end = Math.min(end, dashMatch.index);
  return s.slice(0, end).replace(/\s+$/u, "");
}

/**
 * Словарь: «N. **термин** — определение».
 * @param {string} body
 * @param {string} searchRaw
 */
function formatPolezDictionaryBody(body, searchRaw) {
  const q = String(searchRaw ?? "").trim();
  return String(body ?? "")
    .split("\n")
    .map((line) => {
      const trimmed = String(line ?? "").replace(/^\uFEFF/, "").replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
      // Заголовок документа (# …) — не в теле: он уже в заголовке окна
      if (!trimmed || /^#\s*/.test(trimmed)) return "";
      const m = /^(\d+)\.\s+(.+)$/.exec(trimmed);
      if (!m) {
        const plain = applyPolezInlineMarkup(escapeHtml(trimmed));
        return q ? highlightInHtmlText(plain, q) : plain;
      }
      const num = m[1];
      const rest = m[2];
      const term = extractDictionaryTermName(rest);
      const after = rest.slice(term.length);
      const termHtml = `<strong>${q ? highlightInHtmlText(escapeHtml(term), q) : escapeHtml(term)}</strong>`;
      let afterHtml = applyPolezInlineMarkup(escapeHtml(after));
      if (q) afterHtml = highlightInHtmlText(afterHtml, q);
      return `${escapeHtml(num)}. ${termHtml}${afterHtml}`;
    })
    .filter((part) => part !== "")
    .join("<br>");
}

/**
 * Тело Описания из `*_structured.txt`: `{125}` → переход к пункту каталога, `[N]` → сноска (список литературы).
 * @param {string} body
 * @param {string} docId
 * @param {string} searchRaw
 */
function formatPolezSourceBody(body, docId, searchRaw) {
  const footnotes = polezFootnotesForDoc(docId);
  // 1.4 — один в один с txt; остальные документы — прежняя нормализация
  const raw = (
    docId === "1.4" || docId === "2.1.1" || docId === "2.1.2" || docId === "2.3"
      ? softGluePolezMarkers(String(body ?? ""))
      : stripPolezBotPointRefs(String(body ?? ""))
  )
    .replace(/\{\s*(\d+)\s*\}/g, "{$1}")
    .replace(/\[\s*(\d+)\s*\]/g, "[$1]");
  let html = applyPolezInlineMarkup(escapeHtml(raw));
  html = html.replace(
    /\{\s*(\d+)\s*\}/g,
    (_m, num) => `<a href="#" class="polez-desc-hotref" data-btca-polez-hotref="${num}">{${num}}</a>`,
  );
  html = html.replace(/\[\s*(\d+)\s*\]/g, (_m, num) => {
    const fn = footnotes[num];
    const titleAttr = fn && fn.text ? ` title="${escapeHtml(fn.text)}"` : "";
    return `<a href="#" class="polez-desc-fn" data-btca-polez-fn="${num}"${titleAttr}>[${num}]</a>`;
  });
  // Переносы строк — в самом конце, чтобы не ломать { } / [ ]
  html = html.replace(/\n/g, "<br>");
  const q = String(searchRaw ?? "").trim();
  return q ? highlightInHtmlText(html, q) : html;
}

/**
 * Подпись рисунка — единым предложением по центру, шрифт как у основного текста Описания.
 * @param {string} caption
 */
function polezFigCaptionHtml(caption) {
  const raw = String(caption ?? "").trim().replace(/\s+/g, " ");
  if (!raw) return "";
  return `<figcaption class="polez-desc-fig__cap">${escapeHtml(raw)}</figcaption>`;
}

/**
 * Рисунки/видео из первоисточника под текстом Описания (`entry.figures`, пути `подкаталог/файл`).
 * @param {{ file?: string, caption?: string }[]} figures
 */
function polezInlineFiguresHtml(figures) {
  if (!figures || !figures.length) return "";
  return figures
    .map((fig) => {
      const file = String((fig && fig.file) ?? "");
      const url = polezMediaUrl(file);
      if (!url) return "";
      const cap = String((fig && fig.caption) ?? "");
      const media = isPolezVideoFile(file)
        ? `<video class="polez-desc-video" src="${escapeHtml(url)}" controls playsinline preload="metadata" controlslist="nodownload" title="${escapeHtml(cap)}"></video>`
        : `<img src="${escapeHtml(url)}" alt="${escapeHtml(cap)}" loading="lazy" draggable="false">`;
      return `<figure class="polez-desc-fig">${media}${polezFigCaptionHtml(cap)}</figure>`;
    })
    .join("");
}

/**
 * Примечание при наведении — как `.baza-hover-popup` у картинки «База» на «Форме».
 * @param {HTMLAnchorElement} anchor
 * @param {string} noteText
 */
function wirePolezLinkHoverTooltip(anchor, noteText) {
  anchor.style.cursor = "help";

  /** @type {HTMLElement|null} */
  let hoverPopup = null;
  /** @type {((e: MouseEvent) => void) | null} */
  let onHoverMove = null;

  /** @param {MouseEvent} e */
  const positionHover = (e) => {
    if (!hoverPopup) return;
    const offsetX = 14;
    const offsetY = -10;
    const margin = 8;

    let x = e.clientX + offsetX;
    let y = e.clientY + offsetY;

    const r = hoverPopup.getBoundingClientRect();
    const maxX = window.innerWidth - r.width - margin;
    const maxY = window.innerHeight - r.height - margin;

    if (x > maxX) x = Math.max(margin, e.clientX - r.width - offsetX);
    if (y > maxY) y = maxY;
    if (y < margin) y = margin;

    hoverPopup.style.left = `${Math.round(x)}px`;
    hoverPopup.style.top = `${Math.round(y)}px`;
  };

  const closeHover = () => {
    if (hoverPopup) {
      hoverPopup.remove();
      hoverPopup = null;
    }
    if (onHoverMove) {
      anchor.removeEventListener("mousemove", onHoverMove);
      onHoverMove = null;
    }
  };

  /** @param {MouseEvent} e */
  const openHover = (e) => {
    if (hoverPopup) return;
    hoverPopup = document.createElement("div");
    hoverPopup.className = "polez-link-hover-popup";
    hoverPopup.textContent = noteText;
    hoverPopup.setAttribute("role", "tooltip");

    const tableEl = document.getElementById("resultsTable");
    const tableW = tableEl?.getBoundingClientRect().width ?? 0;
    const w = tableW > 0 ? Math.round(tableW * 0.2) : 220;
    hoverPopup.style.setProperty("width", `${w}px`, "important");
    hoverPopup.style.setProperty("max-width", `${w}px`, "important");
    hoverPopup.style.setProperty("right", "auto", "important");
    hoverPopup.style.setProperty("border-radius", "10px", "important");

    document.body.appendChild(hoverPopup);
    positionHover(e);
    window.requestAnimationFrame(() => positionHover(e));

    onHoverMove = (ev) => positionHover(ev);
    anchor.addEventListener("mousemove", onHoverMove);
  };

  anchor.addEventListener("mouseenter", openHover);
  anchor.addEventListener("mouseleave", closeHover);
}

/**
 * Лист «Полезности» — как PWA Level 3 (JSON-каталог): данные из `renderer/data/polez*.json`,
 * рисунки/видео из `assets/level3/polez` по относительному пути (`1.4/1.jpg`), Описания из `polezSourceIndex.json`.
 * Каталог: разделы + поиск (`buildPolezCatalogOptions`); «Весь список» — только подсказка (как PWA).
 */
function wirePolezPane() {
  const cards = document.getElementById("polezCards");
  const cardsScroll = document.getElementById("polezCardsScroll");
  const forwardBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnPolezForward"));
  const forwardImg = /** @type {HTMLImageElement|null} */ (document.getElementById("polezForwardImg"));
  const descOverlay = /** @type {HTMLElement|null} */ (document.getElementById("polezDescOverlay"));
  const descSection = /** @type {HTMLElement|null} */ (document.getElementById("polezDescSection"));
  const descDocSection = /** @type {HTMLElement|null} */ (document.getElementById("polezDescDocSection"));
  const descHeading = /** @type {HTMLElement|null} */ (document.getElementById("polezDescHeading"));
  const descBody = /** @type {HTMLElement|null} */ (document.getElementById("polezDescBody"));
  const catalogBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("polezCatalogBtn"));
  const catalogMenu = document.getElementById("polezCatalogMenu");
  const catalogFilter = document.getElementById("polezCatalogFilter");
  if (!cards || !catalogBtn || !catalogMenu || !catalogFilter) return Promise.resolve();

  /** @type {{ el: HTMLElement, img: HTMLImageElement|null, rowKey: string }[]} */
  const objects = [];

  const wireNavCardImageReveal = (wrap, img) => {
    const inner = /** @type {HTMLElement|null} */ (wrap.querySelector(".nav-card-inner"));
    if (inner) inner.style.visibility = "hidden";

    let settled = false;
    const showCard = async () => {
      if (settled) return;
      settled = true;
      try {
        if (img.complete && img.naturalWidth > 0 && typeof img.decode === "function") {
          await Promise.race([
            img.decode().catch(() => {}),
            new Promise((resolve) => window.setTimeout(resolve, 1200)),
          ]);
        }
      } catch {
        /* */
      }
      requestAnimationFrame(() => {
        if (inner) inner.style.visibility = "visible";
        wrap.classList.remove("is-loading");
        if (typeof syncPolezForwardBtnPos === "function") syncPolezForwardBtnPos();
      });
    };

    img.addEventListener("load", () => void showCard(), { once: true });
    img.addEventListener("error", () => void showCard(), { once: true });
    if (img.complete && img.naturalWidth > 0) void showCard();
  };

  /**
   * Карточка с рисунком или видео (`.mp4`) в окне `.nav-card-frame`.
   * @param {HTMLImageElement|HTMLVideoElement} media
   */
  const buildPolezCard = (media) => {
    const wrap = document.createElement("div");
    wrap.className = "nav-card is-loading polez-card";
    const frame = document.createElement("div");
    frame.className = "nav-card-frame";
    if (media instanceof HTMLImageElement) {
      media.alt = "";
      media.decoding = "async";
    }
    media.draggable = false;
    frame.appendChild(media);
    const inner = document.createElement("div");
    inner.className = "nav-card-inner";
    inner.style.visibility = "hidden";
    inner.appendChild(frame);
    wrap.appendChild(inner);
    return wrap;
  };

  /** Ключ пункта каталога: `all` или `hot` / `id` из `polezNavCatalog.json`. @type {string} */
  let activeCatalogKey = POLEZ_ALL;

  /** Поисковый запрос «Каталога» (как `state.ui.polez.searchQuery` в PWA); сохраняется между открытиями списка. */
  let polezSearchQuery = "";

  /** Пункты каталога, для которых показываются «Описание» / оверлей (карточка «Ссылки…» — нет). */
  const polezCatalogHasDescriptionUi = (key) => key !== POLEZ_ALL && Boolean(polezNavItemByKey(key));

  /** @type {() => void} */
  let syncPolezForwardBtnPos = () => { };
  /** @type {() => void} */
  let syncPolezDescUi = () => { };
  /** @type {() => void} */
  let openPolezDescription = () => { };
  /**
   * @type {(opts?: { reopenCatalog?: boolean }) => void}
   * `reopenCatalog` — как PWA: после «Назад» с активным поиском снова открыть «Каталог».
   */
  let closePolezDescription = () => { };
  let isPolezDescOpen = false;
  /** @type {DOMRect | null} */
  let polezDescAnchorRect = null;

  /** На основном экране листа есть картинка пособия (не видео / не placeholder). */
  const polezSheetHasFigureImage = () => {
    if (activeCatalogKey === POLEZ_ALL) return false;
    const item = polezNavItemByKey(activeCatalogKey);
    if (!item || !isPolezSheetFigureItem(item) || polezOpensDescImmediately(item)) return false;
    return objects.some((o) => o.rowKey === activeCatalogKey && Boolean(o.img));
  };

  const syncPolezScrollBtns = () => {
    /* Стрелки Вниз/Наверх у окна листа «Полезности» убраны — остаются только в списке Каталога. */
    const overlayBlocksForward = isAboutOverlayDomOpen() || isSheetInfoOverlayOpen();
    const showForward =
      activeL2Pane === "polez" &&
      !isPolezDescOpen &&
      !overlayBlocksForward &&
      polezSheetHasFigureImage();
    if (forwardBtn) forwardBtn.style.display = showForward ? "inline-flex" : "none";
    if (showForward) syncPolezForwardBtnPos();
    syncPolezDescUi();
  };

  /**
   * Собрать карточки под текущий пункт каталога:
   * «Весь список» — только подсказка; пункт 1.4 с рисунком — одна карточка (рисунок/видео);
   * остальные пункты — карточки нет (Описание открывается сразу).
   */
  const renderPolezCards = () => {
    cards.innerHTML = "";
    objects.length = 0;
    const frag = document.createDocumentFragment();

    if (activeCatalogKey === POLEZ_ALL) {
      const hint = document.createElement("p");
      hint.className = "polez-hint";
      hint.textContent = "Выберите пособие в Каталоге или воспользуйтесь поиском.";
      frag.appendChild(hint);
    } else {
      const item = polezNavItemByKey(activeCatalogKey);
      if (item && isPolezSheetFigureItem(item) && !polezOpensDescImmediately(item)) {
        const row = polezFigRow(item.figKey);
        const label = String(row?.label ?? item.title ?? "");
        const file = String(row?.file ?? "");
        const url = file ? polezMediaUrl(file) : "";
        if (url && isPolezVideoFile(file)) {
          const video = document.createElement("video");
          video.className = "polez-sheet-video";
          video.src = url;
          video.controls = true;
          video.preload = "metadata";
          video.setAttribute("playsinline", "");
          video.setAttribute("controlslist", "nodownload");
          video.title = label;
          const wrap = buildPolezCard(video);
          wrap.dataset.btcaPolezKey = String(item.figKey);
          const inner = /** @type {HTMLElement|null} */ (wrap.querySelector(".nav-card-inner"));
          if (inner) inner.style.visibility = "visible";
          wrap.classList.remove("is-loading");
          objects.push({ el: wrap, img: null, rowKey: activeCatalogKey });
          frag.appendChild(wrap);
        } else if (url) {
          const preImg = new Image();
          preImg.decoding = "async";
          preImg.draggable = false;
          preImg.dataset.btcaHasUrl = "1";
          preImg.loading = "eager";
          const wrap = buildPolezCard(preImg);
          wrap.dataset.btcaPolezKey = String(item.figKey);
          preImg.alt = label;
          preImg.src = url;
          objects.push({ el: wrap, img: preImg, rowKey: activeCatalogKey });
          frag.appendChild(wrap);
        } else {
          const wrap = document.createElement("div");
          wrap.className = "nav-card polez-card polez-card--nophoto";
          wrap.dataset.btcaPolezKey = String(item.figKey);
          const inner = document.createElement("div");
          inner.className = "nav-card-inner";
          inner.style.visibility = "visible";
          const ph = document.createElement("div");
          ph.className = "polez-placeholder";
          ph.textContent = file ? `Нет файла: ${file}` : label;
          inner.appendChild(ph);
          wrap.appendChild(inner);
          objects.push({ el: wrap, img: null, rowKey: activeCatalogKey });
          frag.appendChild(wrap);
        }
      }
    }

    cards.appendChild(frag);
    for (const o of objects) {
      if (o.img) wireNavCardImageReveal(o.el, o.img);
    }
  };

  /** Перерисовать лист под `activeCatalogKey` (карточки, подсветка «рисунок → Описание», кнопки прокрутки). */
  const applyPolezView = () => {
    renderPolezCards();
    for (const o of objects) {
      const figDescHot = activeCatalogKey !== POLEZ_ALL && o.rowKey === activeCatalogKey && Boolean(o.img);
      o.el.classList.toggle("is-polez-figure-desc-hot", figDescHot);
      if (o.img) {
        if (figDescHot) {
          o.img.setAttribute("role", "button");
          o.img.tabIndex = 0;
          o.img.setAttribute("title", "Описание");
          o.img.setAttribute("aria-label", "Описание");
        } else {
          o.img.removeAttribute("role");
          o.img.removeAttribute("tabindex");
          o.img.removeAttribute("title");
          o.img.removeAttribute("aria-label");
        }
      }
    }
    syncPolezScrollBtns();
  };

  /** @param {string} key */
  const labelForPolezCatalogKey = (key) => polezCatalogLabelForKey(key);

  /** Подпись на кнопке «Каталог» (полный текст — в `title`, на кнопке длинное название обрезается). */
  const syncPolezCatalogBtnLabel = () => {
    const label = labelForPolezCatalogKey(activeCatalogKey);
    catalogBtn.textContent = label;
    if (activeCatalogKey === POLEZ_ALL) catalogBtn.removeAttribute("title");
    else catalogBtn.title = label;
  };

  /**
   * Выбрать пункт каталога (как PWA `selectPolezCatalogKey`).
   * @param {string} key
   * @param {{ autoOpen?: boolean }} [opts] — `autoOpen`: пункт без рисунка на листе сразу открывает Описание
   */
  const openPolezCatalogKey = (key, opts = {}) => {
    let k = String(key || POLEZ_ALL);
    const item = k === POLEZ_ALL ? null : polezNavItemByKey(k);
    if (k !== POLEZ_ALL && (!item || !polezItemAllowedForLevel(item))) k = POLEZ_ALL;
    activeCatalogKey = k;
    syncPolezCatalogBtnLabel();
    isPolezDescOpen = false;
    polezDescAnchorRect = null;
    applyPolezView();
    // Прокрутка к началу листа: область карточек — вверх.
    requestAnimationFrame(() => {
      if (!(cardsScroll instanceof HTMLElement)) return;
      cardsScroll.scrollTo({ top: 0, left: 0, behavior: "smooth" });
      cardsScroll.focus({ preventScroll: true });
    });
    requestAnimationFrame(() => {
      if (typeof syncPolezForwardBtnPos === "function") syncPolezForwardBtnPos();
    });
    schedulePersistUiState();
    const cur = k === POLEZ_ALL ? null : polezNavItemByKey(k);
    if (opts.autoOpen && cur && polezOpensDescImmediately(cur)) {
      window.setTimeout(() => {
        if (activeCatalogKey === k) openPolezDescription();
      }, 0);
    }
  };

  const init = async () => {
    /** @type {any} */ (globalThis).btcaSyncPolezScrollBtns = syncPolezScrollBtns;
    syncPolezScrollBtns();

    const forwardAttrSrc = forwardImg?.getAttribute("src") ?? "";
    if (forwardImg && !String(forwardAttrSrc).trim()) {
      // Файл: assets/branding/disсript.png («с» = U+0441).
      const rel = String(forwardImg.dataset.btcaRel ?? `assets/branding/dis\u0441ript.png`);
      try {
        const u = await window.bisa.getSharedAssetUrl(rel);
        if (u) forwardImg.src = u;
      } catch {
        /* ignore */
      }
      if (!forwardImg.src) forwardImg.src = rel;
    }

    const getActivePolezCardRect = () => {
      const visibleObj = objects.find((o) => o.rowKey === activeCatalogKey) ?? null;
      const target = visibleObj?.el ?? null;
      if (target instanceof HTMLElement) {
        const anchor =
          /** @type {HTMLElement|null} */ (target.querySelector(".nav-card-frame img, .nav-card-frame video")) ??
        /** @type {HTMLElement|null} */ (target.querySelector(".polez-links-panel")) ??
          target;
        const r = anchor.getBoundingClientRect();
        if (r.width > 1) return r;
      }
      // Карточки нет (пункт без рисунка на листе — сразу Описание): окно как у рисунка, 75% ширины листа.
      const sheet = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="polez"] .sheet.sheet-nav'));
      if (!(sheet instanceof HTMLElement)) return null;
      const sh = sheet.getBoundingClientRect();
      const w = Math.max(260, Math.round(0.75 * Math.max(0, sh.width - 24)));
      return new DOMRect(sh.left + (sh.width - w) / 2, sh.top, w, sh.height);
    };

    /** Остановить видео внутри Описания (оверлей лишь скрывается, воспроизведение иначе продолжится). */
    const pausePolezDescVideos = () => {
      if (!descBody) return;
      for (const v of descBody.querySelectorAll("video")) {
        try {
          /** @type {HTMLVideoElement} */ (v).pause();
        } catch {
          /* ignore */
        }
      }
    };

    /** Прокрутить Описание к первому совпадению поиска. */
    const scrollPolezDescToFirstHit = () => {
      if (!descOverlay || !descBody) return;
      const hit = descBody.querySelector(".polez-desc-hit");
      if (!(hit instanceof HTMLElement)) return;
      const ov = descOverlay.getBoundingClientRect();
      const ht = hit.getBoundingClientRect();
      const nextTop = descOverlay.scrollTop + (ht.top - ov.top) - 48;
      descOverlay.scrollTop = Math.max(0, nextTop);
    };

    openPolezDescription = () => {
      if (!polezCatalogHasDescriptionUi(activeCatalogKey)) return;
      const item = polezNavItemByKey(activeCatalogKey);
      if (!item) return;
      polezDescAnchorRect = getActivePolezCardRect();
      isPolezDescOpen = true;

      // Описание всегда из первоисточника (`polezSourceIndex.json`); `polezDescriptions.json` — запасной вариант.
      const entryKey = polezNavItemKey(item);
      const entry = polezSourceEntry(entryKey);
      const text = entry && entry.text ? String(entry.text) : "";
      const searchQ = polezSearchQuery;
      const docId = String(item.docId ?? entry?.docId ?? "");

      let headingText = String(item.title ?? "Описание");
      let bodyHtml = "";
      if (text) {
        bodyHtml = isPolezDictionaryItem(item)
          ? formatPolezDictionaryBody(text, searchQ)
          : formatPolezSourceBody(text, docId, searchQ) +
          polezInlineFiguresHtml(Array.isArray(entry?.figures) ? entry.figures : []);
      } else {
        const legacy = item.figKey ? polezData.descriptions[item.figKey] : null;
        if (legacy && legacy.body) {
          headingText = String(legacy.title || headingText);
          bodyHtml = formatPolezLegacyBody(String(legacy.body));
        } else {
          bodyHtml = "Описание пока не добавлено.";
        }
      }

      // 1-я строка — раздел каталога; 2-я — «Раздел N…» документа (пособие); 3-я — название пункта.
      const sectionTitle = String(polezSectionTitleForItem(item) ?? "").trim();
      if (descSection) {
        if (sectionTitle) {
          descSection.textContent = sectionTitle.toLocaleUpperCase("ru-RU");
          descSection.hidden = false;
        } else {
          descSection.textContent = "";
          descSection.hidden = true;
        }
      }
      // 2.1.1 / 250: «Раздел N» документа не нужен.
      let docSectionText = "";
      const hotNum = Number(item.hot);
      if (docId !== "2.1.1" && !(Number.isFinite(hotNum) && hotNum === 250)) {
        docSectionText = String(entry?.docSectionTitle ?? item.docSectionTitle ?? "").trim();
      }
      if (descDocSection) {
        if (docSectionText) {
          descDocSection.textContent = docSectionText.toLocaleUpperCase("ru-RU");
          descDocSection.hidden = false;
        } else {
          descDocSection.textContent = "";
          descDocSection.hidden = true;
        }
      }

      if (descHeading) descHeading.textContent = headingText;
      if (descBody) descBody.innerHTML = bodyHtml;
      if (descOverlay) descOverlay.scrollTop = 0;
      syncPolezDescUi();
      syncAppPickerBackdrop();
      focusOverlayForKeyboardScroll(descOverlay);
      requestAnimationFrame(() => {
        if (descOverlay) descOverlay.scrollTop = 0;
        focusOverlayForKeyboardScroll(descOverlay);
        if (searchQ.trim()) requestAnimationFrame(() => scrollPolezDescToFirstHit());
      });
    };

    closePolezDescription = (opts = {}) => {
      const wasOpen = isPolezDescOpen;
      isPolezDescOpen = false;
      polezDescAnchorRect = null;
      syncPolezDescUi();
      syncAppPickerBackdrop();
      requestAnimationFrame(() => {
        if (cardsScroll instanceof HTMLElement) cardsScroll.scrollTop = 0;
      });
      // После Описания: без рисунка на главном окне — снова открыть Каталог;
      // с рисунком на листе — Каталог не открывать (остаёмся на пособии).
      if (wasOpen && opts.reopenCatalog && catalogMenu.hidden && !polezSheetHasFigureImage()) {
        window.setTimeout(() => {
          if (activeL2Pane === "polez" && catalogMenu.hidden && !polezSheetHasFigureImage()) {
            catalogBtn.click();
          }
        }, 0);
      }
    };
    /** @type {any} */ (globalThis).btcaClosePolezDescription = closePolezDescription;

    syncPolezForwardBtnPos = () => {
      if (!(forwardBtn instanceof HTMLElement)) return;
      if (activeL2Pane !== "polez" || !polezSheetHasFigureImage()) return;
      const pane = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="polez"]'));
      if (pane && pane.hidden) return;

      const header = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="polez"] .sheet-toolbar'));
      const sheet = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="polez"] .sheet.sheet-nav'));
      if (!(header instanceof HTMLElement) || !(sheet instanceof HTMLElement)) return;
      const r = getActivePolezCardRect();
      if (!r) return;
      const hb = header.getBoundingClientRect();
      const sh = sheet.getBoundingClientRect();
      // Вертикаль — середина листа; центр кнопки = правый край пособия (снаружи, вплотную).
      const centerY = hb.bottom + (sh.bottom - hb.bottom) / 2;
      const btnW = forwardBtn.offsetWidth || 72;
      forwardBtn.style.right = "auto";
      forwardBtn.style.left = `${Math.round(r.right - btnW / 2)}px`;
      forwardBtn.style.top = `${Math.round(centerY)}px`;
    };

    syncPolezDescUi = () => {
      if (!polezCatalogHasDescriptionUi(activeCatalogKey) && isPolezDescOpen) {
        isPolezDescOpen = false;
        polezDescAnchorRect = null;
      }
      const show =
        isPolezDescOpen && activeL2Pane === "polez" && polezCatalogHasDescriptionUi(activeCatalogKey);
      if (!show) pausePolezDescVideos();
      const overlayBlocksForward = isAboutOverlayDomOpen() || isSheetInfoOverlayOpen();
      const showForwardBtn =
        !show &&
        activeL2Pane === "polez" &&
        !overlayBlocksForward &&
        polezSheetHasFigureImage();
      if (forwardBtn) forwardBtn.style.display = showForwardBtn ? "inline-flex" : "none";
      if (showForwardBtn) syncPolezForwardBtnPos();
      if (descOverlay) {
        descOverlay.style.display = show ? "block" : "none";
        descOverlay.setAttribute("aria-hidden", show ? "false" : "true");
        if (show) {
          descOverlay.setAttribute("title", "Назад");
          descOverlay.setAttribute("aria-label", "Назад");
        } else {
          descOverlay.removeAttribute("title");
          descOverlay.removeAttribute("aria-label");
        }
      }
      syncAppPickerBackdrop();
      if (!show) return;

      const pane = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="polez"]'));
      if (pane && pane.hidden) return;
      // Ширину берём как у окна рисунка карточки (актуальную на текущем размере окна),
      // но если карточку уже не измерить — используем сохранённый rect на момент открытия.
      const rNow = getActivePolezCardRect();
      const r = rNow ?? polezDescAnchorRect;
      if (!r) return;

      if (descOverlay) {
        const header = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="polez"] .sheet-toolbar'));
        const sheet = /** @type {HTMLElement|null} */ (document.querySelector('.l2-pane[data-l2-pane="polez"] .sheet.sheet-nav'));
        if (!(header instanceof HTMLElement) || !(sheet instanceof HTMLElement)) return;
        const hb = header.getBoundingClientRect();
        const sh = sheet.getBoundingClientRect();

        // Горизонталь: всегда по центру зелёного окна листа.
        // Ширина: как у рисунка карточки + 5% (как у «О проекте» / Инфо).
        const wPx = Math.round(r.width * 1.05);
        const leftPx = Math.round(sh.left + (sh.width - wPx) / 2);
        /* Как «О проекте»: верх = низ шапки, низ = низ зелёного окна листа */
        const topPx = Math.round(hb.bottom);
        const heightPx = Math.max(80, Math.round(sh.bottom - hb.bottom));

        descOverlay.style.left = `${leftPx}px`;
        descOverlay.style.top = `${topPx}px`;
        descOverlay.style.width = `${wPx}px`;
        descOverlay.style.height = `${heightPx}px`;
      }

    };

    forwardBtn?.addEventListener("click", () => {
      openPolezDescription();
    });

    descOverlay?.addEventListener("click", (ev) => {
      // Ссылки, видео и рисунки внутри Описания не закрывают окно.
      const t = ev.target instanceof Element ? ev.target : null;
      if (t?.closest("a, video, figure")) return;
      if (isPolezDescOpen) closePolezDescription({ reopenCatalog: true });
    });

    // Перекрёстные ссылки в Описании: `{125}` — пункт каталога, `[N]` — «250 # Список литературы» (как PWA `bindPolezSourceLinks`).
    descBody?.addEventListener("click", (ev) => {
      const t = ev.target instanceof Element ? ev.target : null;
      if (!t) return;
      const hotEl = t.closest("[data-btca-polez-hotref]");
      if (hotEl instanceof HTMLElement) {
        ev.preventDefault();
        ev.stopPropagation();
        const hot = hotEl.dataset.btcaPolezHotref ?? "";
        const target = hot ? polezNavItemByKey(hot) : null;
        if (!target || !polezItemAllowedForLevel(target)) return;
        closePolezDescription();
        openPolezCatalogKey(hot, { autoOpen: true });
        return;
      }
      const fnEl = t.closest("[data-btca-polez-fn]");
      if (fnEl instanceof HTMLElement) {
        ev.preventDefault();
        ev.stopPropagation();
        const lit = polezNavItemByKey("250");
        if (!lit || !polezItemAllowedForLevel(lit)) return;
        closePolezDescription();
        openPolezCatalogKey("250", { autoOpen: true });
      }
    });

    cards.addEventListener("click", (ev) => {
      const t = ev.target;
      if (!(t instanceof HTMLImageElement)) return;
      if (!t.closest(".polez-card.is-polez-figure-desc-hot")) return;
      ev.preventDefault();
      openPolezDescription();
    });

    cards.addEventListener("keydown", (ev) => {
      if (ev.key !== "Enter" && ev.key !== " ") return;
      const t = ev.target;
      if (!(t instanceof HTMLImageElement)) return;
      if (!t.closest(".polez-card.is-polez-figure-desc-hot")) return;
      ev.preventDefault();
      openPolezDescription();
    });

    cardsScroll?.addEventListener("scroll", () => syncPolezScrollBtns(), { passive: true });
    window.addEventListener("resize", () => {
      syncPolezScrollBtns();
      syncPolezForwardBtnPos();
      syncPolezDescUi();
    });

    // JSON-каталоги и список медиа (относительные пути `1.4/1.jpg`).
    await Promise.all([loadPolezData(), loadPolezMedia()]);

    activeCatalogKey = POLEZ_ALL;
    syncPolezCatalogBtnLabel();
    applyPolezView();

    wireNavExerciseLikePicker(
      catalogBtn,
      catalogMenu,
      () => buildPolezCatalogOptions(polezSearchQuery),
      () => activeCatalogKey,
      (key) => {
        // «Весь список» — единственное место сброса поиска; затем список открывается снова (как PWA).
        if (key === POLEZ_ALL) {
          polezSearchQuery = "";
          openPolezCatalogKey(POLEZ_ALL);
          window.setTimeout(() => {
            if (activeL2Pane === "polez" && catalogMenu.hidden) catalogBtn.click();
          }, 0);
          return;
        }
        openPolezCatalogKey(key, { autoOpen: true });
      },
      () => { },
      {
        catalogUi: true,
        placeholder: "Ваш запрос...",
        getOptions: (q) => buildPolezCatalogOptions(q),
        getQuery: () => polezSearchQuery,
        onQueryChange: (q) => {
          polezSearchQuery = q;
          schedulePersistUiState();
        },
        selectExactHot: (exact) => {
          const hotKey = exact === "000" ? "0" : exact;
          const item = polezNavItemByKey(hotKey);
          return item && polezItemAllowedForLevel(item) ? hotKey : null;
        },
      },
    );

    // Ширина кнопки «Каталог»: по подписи пункта 111 (длинное название), но не шире 460px.
    const refLabelForWidth =
      polezCatalogLabelForKey("111") || polezCatalogLabelForKey(polezNavSections()[0]?.items?.[0]?.hot ?? "") || "Весь список";
    const applyPolezCatalogWidths = () => {
      const m = document.createElement("button");
      m.type = "button";
      m.className = "exercise-btn polez-catalog-btn";
      m.style.cssText =
        "position:absolute;visibility:hidden;left:-9999px;top:0;width:auto;max-width:none;white-space:nowrap;box-sizing:border-box";
      m.textContent = refLabelForWidth;
      document.body.appendChild(m);
      const measured = Math.ceil(m.getBoundingClientRect().width);
      m.remove();
      const wCtrl = Math.min(460, Math.max(260, measured + 8));
      catalogFilter.style.width = `${wCtrl}px`;
      catalogFilter.style.minWidth = `${wCtrl}px`;
      catalogFilter.style.maxWidth = `${wCtrl}px`;
    };
    requestAnimationFrame(() => applyPolezCatalogWidths());

    publishBtcaNavSyncGlobals();

    /** @type {any} */ (globalThis).btcaGetPolezState = () => ({
      catalogKey: activeCatalogKey,
      searchQuery: polezSearchQuery,
      scrollTop: cardsScroll instanceof HTMLElement ? cardsScroll.scrollTop : 0,
    });
    /** @type {any} */ (globalThis).btcaApplyPolezState = (p) => {
      if (!p || typeof p !== "object") return;
      const rec = /** @type {Record<string, unknown>} */ (p);
      let ck = typeof rec.catalogKey === "string" ? rec.catalogKey : POLEZ_ALL;
      // Старые снимки: ключ карточки `fig10` → пункт каталога с тем же рисунком; `links` → «Весь список».
      if (/^fig\d+$/i.test(ck)) {
        const legacyItem = polezNavItemByFigKey(ck);
        ck = legacyItem ? String(legacyItem.hot ?? polezNavItemKey(legacyItem)) : POLEZ_ALL;
      }
      const item = ck === POLEZ_ALL ? null : polezNavItemByKey(ck);
      if (ck !== POLEZ_ALL && (!item || !polezItemAllowedForLevel(item))) ck = POLEZ_ALL;
      activeCatalogKey = ck;
      polezSearchQuery = typeof rec.searchQuery === "string" ? rec.searchQuery : "";
      syncPolezCatalogBtnLabel();
      isPolezDescOpen = false;
      polezDescAnchorRect = null;
      applyPolezView();
      const st = rec.scrollTop;
      if (cardsScroll instanceof HTMLElement && typeof st === "number" && Number.isFinite(st)) {
        requestAnimationFrame(() => {
          cardsScroll.scrollTop = st;
        });
      }
    };

    /** @type {any} */ (globalThis).btcaRefreshPolezCatalogForTrainingLevel = () => {
      const item = activeCatalogKey === POLEZ_ALL ? null : polezNavItemByKey(activeCatalogKey);
      if (activeCatalogKey !== POLEZ_ALL && (!item || !polezItemAllowedForLevel(item))) {
        activeCatalogKey = POLEZ_ALL;
        syncPolezCatalogBtnLabel();
        isPolezDescOpen = false;
        polezDescAnchorRect = null;
        applyPolezView();
      }
    };

    syncPolezCardsForTrainingLevel();
  };

  if (cardsScroll instanceof HTMLElement) {
    cardsScroll.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const dy = e.key === "ArrowDown" ? 64 : -64;
      cardsScroll.scrollBy({ top: dy, left: 0, behavior: "auto" });
    });
    cardsScroll.addEventListener("pointerdown", () => {
      cardsScroll.focus({ preventScroll: true });
    });
  }

  return init();
}

function currentExerciseLabel() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const opt = sel?.selectedOptions?.[0];
  return opt?.textContent ?? "";
}

function currentTrainingDate() {
  return /** @type {HTMLInputElement|null} */ (document.getElementById("trainingDate"))?.value ?? "";
}

const BAZA_NOTE_TEXT =
  "Максимальный размер Базы данных рассчитан на выполнение 100 задач ежедневно в течение 1 года.";

/**
 * Подсказка при наведении (title) и примечание по клику на изображение базы / %.
 * @param {HTMLElement} wrap
 * @param {HTMLElement} hostTd
 */
function wireBazaNote(wrap, hostTd) {
  const img = /** @type {HTMLElement|null} */ (wrap.querySelector(".baza-img"));
  const triggers = /** @type {HTMLElement[]} */ ([img].filter(Boolean));

  // Примечание только на картинке (не на всей объединённой области и не на %)
  for (const el of triggers) {
    el.style.cursor = "help";
  }

  /** @type {HTMLElement|null} */
  let hoverPopup = null;
  /** @type {((e: MouseEvent) => void) | null} */
  let onHoverMove = null;

  /** @param {MouseEvent} e */
  const positionHover = (e) => {
    if (!hoverPopup) return;
    const offsetX = 14;
    const offsetY = -10;
    const margin = 8;

    let x = e.clientX + offsetX;
    let y = e.clientY + offsetY;

    // после того как элемент в DOM — можно корректно ограничить по окну
    const r = hoverPopup.getBoundingClientRect();
    const maxX = window.innerWidth - r.width - margin;
    const maxY = window.innerHeight - r.height - margin;

    if (x > maxX) x = Math.max(margin, e.clientX - r.width - offsetX);
    if (y > maxY) y = maxY;
    if (y < margin) y = margin;

    hoverPopup.style.left = `${Math.round(x)}px`;
    hoverPopup.style.top = `${Math.round(y)}px`;
  };

  const closeHover = () => {
    if (hoverPopup) {
      hoverPopup.remove();
      hoverPopup = null;
    }
    if (onHoverMove) {
      for (const el of triggers) el.removeEventListener("mousemove", onHoverMove);
      onHoverMove = null;
    }
  };

  /** @param {MouseEvent} e */
  const openHover = (e) => {
    if (hoverPopup) return;
    hoverPopup = document.createElement("div");
    hoverPopup.className = "baza-hover-popup";
    hoverPopup.textContent = BAZA_NOTE_TEXT;
    hoverPopup.setAttribute("role", "tooltip");

    const tableEl = /** @type {HTMLElement|null} */ (hostTd.closest("table"));
    const tableW = tableEl?.getBoundingClientRect().width ?? 0;
    const w = tableW > 0 ? Math.round(tableW * 0.2) : 220;
    hoverPopup.style.setProperty("width", `${w}px`, "important");
    hoverPopup.style.setProperty("max-width", `${w}px`, "important");
    hoverPopup.style.setProperty("right", "auto", "important");
    hoverPopup.style.setProperty("border-radius", "10px", "important");

    document.body.appendChild(hoverPopup);
    // сразу позиционируем рядом с курсором и затем ещё раз — когда появятся размеры
    positionHover(e);
    window.requestAnimationFrame(() => positionHover(e));

    onHoverMove = (ev) => positionHover(ev);
    for (const el of triggers) el.addEventListener("mousemove", onHoverMove);
  };

  /** @type {HTMLElement|null} */
  let popup = null;

  const closePopup = () => {
    if (popup) {
      popup.remove();
      popup = null;
    }
    document.removeEventListener("click", onDocClick, true);
    document.removeEventListener("keydown", onKey, true);
  };

  /** @param {KeyboardEvent} e */
  const onKey = (e) => {
    if (e.key === "Escape") closePopup();
  };

  /** @param {MouseEvent} e */
  const onDocClick = (e) => {
    const t = /** @type {Node|null} */ (e.target);
    if (!popup || !t) return;
    if (popup.contains(t)) return;
    if (triggers.some((el) => el === t || el.contains(/** @type {Node} */(t)))) return;
    closePopup();
  };

  const onTriggerClick = (e) => {
    e.stopPropagation();
    if (popup) {
      closePopup();
      return;
    }
    popup = document.createElement("div");
    popup.className = "baza-note-popup";
    popup.textContent = BAZA_NOTE_TEXT;
    popup.setAttribute("role", "tooltip");

    // Ширина примечания = ровно 20% ширины таблицы (принудительно, с !important)
    const tableEl = /** @type {HTMLElement|null} */ (hostTd.closest("table"));
    const tableW = tableEl?.getBoundingClientRect().width ?? 0;
    const w = tableW > 0 ? Math.round(tableW * 0.2) : 220;
    popup.style.setProperty("width", `${w}px`, "important");
    popup.style.setProperty("max-width", `${w}px`, "important");
    popup.style.setProperty("right", "auto", "important");
    popup.style.setProperty("border-radius", "10px", "important");

    hostTd.appendChild(popup);
    document.addEventListener("keydown", onKey, true);
    window.setTimeout(() => {
      document.addEventListener("click", onDocClick, true);
    }, 0);
  };

  for (const el of triggers) {
    el.addEventListener("mouseenter", openHover);
    el.addEventListener("mouseleave", closeHover);
    el.addEventListener("click", onTriggerClick);
  }
}

function buildResultsTable() {
  const body = document.getElementById("resultsBody");
  if (!body) return;

  body.innerHTML = "";

  // Row 1: Дата и Упражнение — отдельные ячейки 2.1 и 2.2 (без вертикальной границы между ними)
  {
    const tr = document.createElement("tr");
    tr.className = "task-row row-ex-controls";
    tr.dataset.task = "1";

    const tdDate = document.createElement("td");
    tdDate.className = "cell-date w-date left-area cell-ex-pair-left";
    const dateStack = document.createElement("div");
    dateStack.className = "forma-date-stack";

    const dateFace = document.createElement("button");
    dateFace.type = "button";
    dateFace.id = "trainingDateFace";
    dateFace.className = "forma-date-face";
    dateFace.setAttribute("aria-label", "Дата тренировки, открыть календарь");
    dateFace.setAttribute("aria-haspopup", "dialog");

    const date = document.createElement("input");
    date.id = "trainingDate";
    date.type = "date";
    date.className = "forma-date-native";
    date.tabIndex = -1;
    date.setAttribute("aria-hidden", "true");
    // Ручной ввод блокируем; нативное поле не кликается — видимая кнопка .forma-date-face.
    date.addEventListener("keydown", (e) => {
      if (e.key === "Tab" || e.key === "Shift") return;
      if (e.key.startsWith("Arrow")) return;
      if (e.key === "Enter" || e.key === " ") return;
      if (e.altKey && (e.key === "ArrowDown" || e.key === "ArrowUp")) return;
      e.preventDefault();
    });
    date.addEventListener("paste", (e) => e.preventDefault());

    const openDatePickerFromUserGesture = () => {
      date.focus();
      try {
        if (typeof date.showPicker === "function") date.showPicker();
      } catch {
        /* ignore */
      }
    };

    dateFace.addEventListener("click", () => {
      openDatePickerFromUserGesture();
    });
    dateFace.addEventListener("keydown", (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault();
        openDatePickerFromUserGesture();
      }
    });

    dateStack.append(dateFace, date);
    tdDate.appendChild(dateStack);
    wireNativeDatePickerBackdrop(date);
    syncTrainingDateFaceText();

    const tdEx = document.createElement("td");
    tdEx.className = "cell-ex w-ex left-area cell-ex-pair-right";
    const sel = document.createElement("select");
    sel.id = "exerciseSelect";
    // Нативный select скрываем (оставляем как источник данных/значения)
    sel.className = "exercise-native-select";
    sel.tabIndex = -1;
    sel.setAttribute("aria-hidden", "true");
    sel.style.display = "none";

    const picker = document.createElement("div");
    picker.className = "exercise-picker";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = "exerciseBtn";
    btn.className = "exercise-btn";
    btn.textContent = "—";

    const menu = document.createElement("div");
    menu.id = "exerciseMenu";
    menu.className = "exercise-menu";
    menu.hidden = true;

    picker.append(btn, menu, sel);
    tdEx.appendChild(picker);

    const tdTask = document.createElement("td");
    tdTask.className = "cell-task w-task";
    tdTask.textContent = "1";

    const tdReq = document.createElement("td");
    tdReq.className = "cell-readonly w-req";
    tdReq.dataset.role = "req";

    const tdOk = document.createElement("td");
    tdOk.className = "cell-input w-ok";
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.dataset.role = "ok";
    input.addEventListener("input", () => {
      formaAutoStatusSuppressed = false;
      refreshDerivedUi();
    });
    tdOk.appendChild(input);

    const tdPct = document.createElement("td");
    tdPct.className = "cell-readonly w-pct";
    tdPct.dataset.role = "pct";

    tr.append(tdDate, tdEx, tdTask, tdReq, tdOk, tdPct);
    body.appendChild(tr);
  }

  // Row 3: "Раздел тренировок" (ячейки 3.1–3.2 объединены)
  {
    const tr = document.createElement("tr");
    tr.className = "task-row";
    tr.dataset.task = "2";

    const tdSection = document.createElement("td");
    tdSection.className = "cell-readonly left-area section-cell";
    tdSection.colSpan = 2;
    tdSection.id = "sectionCell";
    tdSection.textContent = "Тренировка чужих прямых";

    const tdTask = document.createElement("td");
    tdTask.className = "cell-task w-task";
    tdTask.textContent = "2";

    const tdReq = document.createElement("td");
    tdReq.className = "cell-readonly w-req";
    tdReq.dataset.role = "req";

    const tdOk = document.createElement("td");
    tdOk.className = "cell-input w-ok";
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.dataset.role = "ok";
    input.addEventListener("input", () => {
      formaAutoStatusSuppressed = false;
      refreshDerivedUi();
    });
    tdOk.appendChild(input);

    const tdPct = document.createElement("td");
    tdPct.className = "cell-readonly w-pct";
    tdPct.dataset.role = "pct";

    tr.append(tdSection, tdTask, tdReq, tdOk, tdPct);
    body.appendChild(tr);
  }

  // Row 4..13: tasks 3..12, with merged area (4.1–13.2 объединить)
  for (let task = 3; task <= 12; task += 1) {
    const tr = document.createElement("tr");
    tr.className = "task-row";
    tr.dataset.task = String(task);

    if (task === 3) {
      const tdMerged = document.createElement("td");
      tdMerged.className = "cell-readonly left-area";
      tdMerged.colSpan = 2;
      tdMerged.rowSpan = 10; // rows for tasks 3..12
      tdMerged.id = "mergedLeftArea";
      const stack = document.createElement("div");
      stack.className = "merged-left-stack";
      const wrap = document.createElement("div");
      wrap.className = "baza-wrap";
      const img = document.createElement("img");
      img.className = "baza-img";
      img.alt = "";
      img.decoding = "async";
      img.setAttribute("data-btca-rel", "assets/branding/baza.png");

      const cap = document.createElement("div");
      cap.className = "baza-caption";
      cap.textContent = "38 %";

      wrap.append(img, cap);
      wireBazaNote(wrap, tdMerged);

      const notePanel = document.createElement("div");
      notePanel.className = "forma-note-panel";
      notePanel.setAttribute("data-forma-note", "");
      const noteHead = document.createElement("div");
      noteHead.className = "forma-note-head";
      const clip = document.createElement("img");
      clip.className = "forma-note-clip";
      clip.alt = "";
      clip.decoding = "async";
      clip.setAttribute("data-btca-rel", "assets/branding/clip.png");
      const noteTitle = document.createElement("span");
      noteTitle.textContent = "Примечание";
      noteHead.append(clip, noteTitle);
      const noteInput = document.createElement("textarea");
      noteInput.className = "forma-note-input";
      noteInput.id = "formaNoteInput";
      noteInput.rows = 3;
      noteInput.autocomplete = "off";
      noteInput.spellcheck = false;
      notePanel.append(noteHead, noteInput);
      stack.append(wrap, notePanel);
      tdMerged.appendChild(stack);
      tr.appendChild(tdMerged);
    }

    const tdTask = document.createElement("td");
    tdTask.className = "cell-task w-task";
    tdTask.textContent = String(task);

    const tdReq = document.createElement("td");
    tdReq.className = "cell-readonly w-req";
    tdReq.dataset.role = "req";

    const tdOk = document.createElement("td");
    tdOk.className = "cell-input w-ok";
    const input = document.createElement("input");
    input.type = "text";
    input.inputMode = "numeric";
    input.autocomplete = "off";
    input.dataset.role = "ok";
    input.addEventListener("input", () => {
      formaAutoStatusSuppressed = false;
      refreshDerivedUi();
    });
    tdOk.appendChild(input);

    const tdPct = document.createElement("td");
    tdPct.className = "cell-readonly w-pct";
    tdPct.dataset.role = "pct";

    tr.append(tdTask, tdReq, tdOk, tdPct);
    body.appendChild(tr);
  }

}

/**
 * Соседняя строка с активной задачей и полем «успешные удары».
 * @param {number} fromTask 1..12
 * @param {-1|1} dir
 * @param {string|number} b5
 * @returns {number|null}
 */
function neighborActiveOkTask(fromTask, dir, b5) {
  for (let t = fromTask + dir; t >= 1 && t <= 12; t += dir) {
    if (!taskActive(b5, t)) continue;
    if (requiredStrikes(b5, t) === null) continue;
    return t;
  }
  return null;
}

/** @param {number} task 1..12 */
function focusOkInputForTask(task) {
  const inp = /** @type {HTMLInputElement|null} */ (
    document.querySelector(`#resultsBody tr[data-task="${task}"] input[data-role="ok"]`)
  );
  if (inp && !inp.disabled) {
    inp.focus();
    inp.select();
  }
}

/**
 * Корректное ненулевое значение в ячейке «успешные удары» (как в refreshDerivedUi).
 * @param {string|number} b5
 * @param {number} task 1..12
 * @param {HTMLInputElement} okInput
 */
function isFormaOkInputValid(b5, task, okInput) {
  if (!taskActive(b5, task)) return false;
  const req = requiredStrikes(b5, task);
  if (req === null) return false;
  const ok = parseNonNegativeInt(okInput.value ?? "");
  if (ok === null || Number.isNaN(ok)) return false;
  if (!Number.isFinite(ok) || ok < 1 || ok > req) return false;
  return true;
}

/** Прокрутка таблицы «Форма» к thead (хедеру). */
function scrollFormaTableToHeader() {
  const scroller = document.querySelector(".sheet-forma .sheet-scroll");
  if (scroller instanceof HTMLElement) {
    scroller.scrollTo({ top: 0, behavior: "smooth" });
  }
}

/** Текст в строке состояния — только по явным вызовам; первый — при выборе упражнения (см. wireFormInputs). */
function showStatusExerciseActive() {
  const statusEl = document.getElementById("statusLine");
  if (!statusEl) return;

  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const b5 = b5FromSelectValue(sel?.value ?? "");
  if (b5 === "" || b5 === undefined || b5 === null) {
    statusEl.replaceChildren();
    return;
  }

  const label = (sel?.selectedOptions?.[0]?.textContent ?? String(b5)).trim();
  if (!label) {
    statusEl.replaceChildren();
    return;
  }

  statusEl.replaceChildren();
  const exSpan = document.createElement("span");
  exSpan.className = "status-line-exercise-active";
  exSpan.textContent = `Упражнение ${label} - активно! `;
  statusEl.appendChild(exSpan);
}

function showFormaStatusError(text) {
  const statusEl = document.getElementById("statusLine");
  if (!statusEl) return;
  statusEl.replaceChildren();
  const sp = document.createElement("span");
  sp.textContent = text;
  sp.style.color = "#FF1143";
  statusEl.appendChild(sp);
}

function showFormaStatusInfo(text) {
  const statusEl = document.getElementById("statusLine");
  if (!statusEl) return;
  statusEl.replaceChildren();
  const sp = document.createElement("span");
  sp.className = "status-line-exercise-active";
  sp.textContent = text;
  statusEl.appendChild(sp);
}

/** @type {{ text: string, untilMs: number }|null} */
let formaStatusOverride = null;
let formaAutoStatusSuppressed = false;

/** @type {{ ok: boolean, msg: string }} */
let formaDbReady = { ok: true, msg: "" };
let formaDbReadyTimer = 0;

function scheduleFormaDbCapacityCheck() {
  if (formaDbReadyTimer) window.clearTimeout(formaDbReadyTimer);
  formaDbReadyTimer = window.setTimeout(async () => {
    formaDbReadyTimer = 0;
    const date = currentTrainingDate();
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
    const exercise = sel?.value ?? "";
    if (!date || !exercise) {
      formaDbReady = { ok: true, msg: "" };
      refreshDerivedUi();
      return;
    }
    try {
      const cap = await window.bisa.dbCapacity(getDbLevelKey(), date, exercise);
      const ok = Number(cap?.freeRows ?? 0) >= Number(cap?.neededRows ?? 12);
      formaDbReady = ok ? { ok: true, msg: "" } : { ok: false, msg: "БД будет переполнена" };
    } catch {
      formaDbReady = { ok: true, msg: "" };
    }
    refreshDerivedUi();
  }, 150);
}

async function updateFormaDbFillIndicator() {
  const capEl = /** @type {HTMLElement|null} */ (document.querySelector(".baza-caption"));
  if (!capEl) return;
  try {
    const st = await window.bisa.dbBazaCombinedStats(getDbLevelKey());
    const filled = Number(st?.filledRows ?? 0);
    const max = Number(st?.maxRows ?? 365000);
    if (!filled) {
      capEl.textContent = "пуста";
      return;
    }
    const pctFloat = (filled / max) * 100;
    const pct = Math.floor(pctFloat);
    capEl.textContent = pct <= 0 ? "< 1 %" : `${pct} %`;
  } catch {
    /* ignore */
  }
}

async function updateBazaHeaderDbIndicator() {
  const el = document.querySelector(".sheet-toolbar-baza-empty");
  let st = null;
  try {
    st = await window.bisa.dbBazaCombinedStats(getDbLevelKey());
  } catch {
    st = null;
  }
  if (el instanceof HTMLElement) {
    try {
      const filled = Number(st?.filledRows ?? 0);
      const max = Number(st?.maxRows ?? 365000);
      if (!filled) {
        el.textContent = "пуста";
      } else {
        const pct = Math.floor((filled / max) * 100);
        el.textContent = pct <= 0 ? "< 1 %" : `${pct} %`;
      }
    } catch {
      /* ignore */
    }
  }
  /** @type {any} */ (globalThis).btcaSyncBazaSheetMenu?.();
}

/** Строка состояния листа «Упражнения»: «Упражнение N - активно!» по выбору на листе «Форма». */
function showNavStatusExerciseActive() {
  const statusEls = /** @type {HTMLElement[]} */ (
    ["navStatusLine"].map((id) => document.getElementById(id)).filter(Boolean)
  );
  if (statusEls.length === 0) return;

  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const b5 = b5FromSelectValue(sel?.value ?? "");
  if (b5 === "" || b5 === undefined || b5 === null) {
    for (const el of statusEls) el.replaceChildren();
    return;
  }

  const label = (sel?.selectedOptions?.[0]?.textContent ?? String(b5)).trim();
  if (!label) {
    for (const el of statusEls) el.replaceChildren();
    return;
  }

  for (const statusEl of statusEls) {
    statusEl.replaceChildren();
    const exSpan = document.createElement("span");
    exSpan.className = "status-line-exercise-active";
    exSpan.textContent = `Упражнение ${label} - активно! `;
    statusEl.appendChild(exSpan);
  }
}

function wireStrikesColumnKeyboard() {
  const body = document.getElementById("resultsBody");
  if (!body) return;

  body.addEventListener("keydown", (e) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
    const input = e.target;
    if (!(input instanceof HTMLInputElement)) return;
    if (input.dataset.role !== "ok") return;
    if (input.disabled) return;

    const tr = input.closest("tr[data-task]");
    if (!(tr instanceof HTMLElement)) return;
    const task = Number(tr.dataset.task);
    if (!Number.isFinite(task)) return;

    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
    const b5 = b5FromSelectValue(sel?.value ?? "");
    if (!taskActive(b5, task)) return;

    const req = requiredStrikes(b5, task);
    if (req === null) return;

    if (e.key !== "ArrowUp" && e.key !== "ArrowDown" && e.key !== "Enter") return;

    e.preventDefault();

    if (e.key === "ArrowUp") {
      const prev = neighborActiveOkTask(task, -1, b5);
      if (prev !== null) focusOkInputForTask(prev);
      return;
    }

    if (e.key === "ArrowDown") {
      const next = neighborActiveOkTask(task, 1, b5);
      if (next !== null) focusOkInputForTask(next);
      return;
    }

    if (e.key === "Enter") {
      formaAutoStatusSuppressed = false;
      refreshDerivedUi();
      if (!isFormaOkInputValid(b5, task, input)) return;

      const next = neighborActiveOkTask(task, 1, b5);
      if (next !== null) {
        focusOkInputForTask(next);
        return;
      }
      input.blur();
      scrollFormaTableToHeader();
    }
  });
}

/**
 * @param {string|number} b5
 * @param {{ skipExerciseImage?: boolean }} [opts]
 */
function applyExerciseToTable(b5, opts = {}) {
  const { skipExerciseImage = false } = opts;
  const { requiredByTask } = exerciseRules(b5);

  const sectionCell = document.getElementById("sectionCell");
  if (sectionCell) {
    if (getAppTrainingLevel() === 1) {
      sectionCell.textContent = FORMA_LEVEL1_SECTION_BANNER;
    } else {
      sectionCell.textContent = exerciseSectionName(b5);
    }
  }

  if (!skipExerciseImage) void setExerciseImage(b5);

  for (let task = 1; task <= 12; task += 1) {
    const tr = document.querySelector(`#resultsBody tr[data-task="${task}"]`);
    if (!tr) continue;

    const enabled = taskActive(b5, task);
    tr.classList.toggle("is-task-unused", !enabled);

    const taskCell = /** @type {HTMLElement|null} */ (tr.querySelector(".cell-task.w-task"));
    if (taskCell) taskCell.textContent = enabled ? String(task) : "";

    const reqCell = tr.querySelector('[data-role="req"]');
    const okTd = /** @type {HTMLElement|null} */ (tr.querySelector(".cell-input.w-ok"));
    const okInput = /** @type {HTMLInputElement|null} */ (tr.querySelector('input[data-role="ok"]'));
    const pctCell = tr.querySelector('[data-role="pct"]');

    const req = requiredByTask[task - 1];
    if (reqCell) reqCell.textContent = req === null ? "" : String(req);

    if (okInput) {
      okInput.disabled = !enabled;
      okInput.value = "";
      okInput.placeholder = "";
    }
    okTd?.classList.remove("is-invalid");
    if (pctCell) pctCell.textContent = "";
  }

  refreshDerivedUi();
}

function scrollFormaTableToTop() {
  const scrollEl = document.querySelector('.l2-pane[data-l2-pane="forma"] .sheet-scroll');
  if (scrollEl instanceof HTMLElement) scrollEl.scrollTop = 0;
}

function parseNonNegativeInt(raw) {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (!/^\d+$/.test(s)) return NaN;
  const n = Number(s);
  if (!Number.isFinite(n)) return NaN;
  return n;
}

/** Сброс значений только в активных (не disabled) ячейках «Число успешных ударов» на листе «Форма». */
function clearActiveFormaOkInputs() {
  for (const inp of document.querySelectorAll('#resultsBody tr[data-task] input[data-role="ok"]')) {
    if (inp instanceof HTMLInputElement && !inp.disabled) inp.value = "";
  }
  refreshDerivedUi();
}

function refreshDerivedUi() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const b5 = b5FromSelectValue(sel?.value ?? "");
  const { requiredByTask } = exerciseRules(b5);

  /** Хотя бы одна активная ячейка «успешных» с корректным ненулевым значением. */
  let hasAnyValidOk = false;
  /** Во всех активных ячейках с полем ввода: пусто или полностью корректное значение (нет «частичного мусора» и нет вне диапазона). */
  let allActiveOkAreEmptyOrValid = true;

  for (let task = 1; task <= 12; task += 1) {
    const tr = document.querySelector(`#resultsBody tr[data-task="${task}"]`);
    if (!tr) continue;

    if (!taskActive(b5, task)) {
      const pctCell0 = tr.querySelector('[data-role="pct"]');
      const okTd0 = /** @type {HTMLElement|null} */ (tr.querySelector(".cell-input.w-ok"));
      if (pctCell0) pctCell0.textContent = "";
      okTd0?.classList.remove("is-invalid");
      continue;
    }

    const req = requiredByTask[task - 1];
    const okTd = /** @type {HTMLElement|null} */ (tr.querySelector(".cell-input.w-ok"));
    const okInput = /** @type {HTMLInputElement|null} */ (tr.querySelector('input[data-role="ok"]'));
    const pctCell = tr.querySelector('[data-role="pct"]');

    if (req === null) {
      if (pctCell) pctCell.textContent = "";
      okTd?.classList.remove("is-invalid");
      continue;
    }

    const ok = parseNonNegativeInt(okInput?.value ?? "");

    if (ok === null) {
      if (pctCell) pctCell.textContent = "";
      okTd?.classList.remove("is-invalid");
      continue;
    }

    if (Number.isNaN(ok)) {
      allActiveOkAreEmptyOrValid = false;
      if (pctCell) pctCell.textContent = "";
      okTd?.classList.add("is-invalid");
      continue;
    }

    if (ok === 0) {
      if (okInput && okInput.value === "0") okInput.value = "";
      if (pctCell) pctCell.textContent = "";
      okTd?.classList.remove("is-invalid");
      continue;
    }

    if (!Number.isFinite(ok) || ok < 0 || ok > req) {
      allActiveOkAreEmptyOrValid = false;
      if (pctCell) pctCell.textContent = "";
      okTd?.classList.add("is-invalid");
      continue;
    }

    okTd?.classList.remove("is-invalid");
    hasAnyValidOk = true;
    const pct = Math.round((ok / req) * 100);
    if (pctCell) pctCell.textContent = `${pct} %`;
  }

  scheduleFormaDbCapacityCheck();

  const noteDirty = formaNoteEdited && readFormaNoteInput() !== formaNoteStored;
  const saveAllowed =
    allActiveOkAreEmptyOrValid &&
    formaSaveDbReady() &&
    formaDbReady.ok &&
    (hasAnyValidOk || (formaHasCluster && noteDirty));
  const save = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnSave"));
  if (save) save.disabled = !saveAllowed;

  const now = Date.now();
  if (formaStatusOverride && now < formaStatusOverride.untilMs) {
    showFormaStatusInfo(formaStatusOverride.text);
  } else {
    formaStatusOverride = null;
    if (!allActiveOkAreEmptyOrValid) {
      showFormaStatusError("Некорректные данные");
    } else if (!formaDbReady.ok) {
      showFormaStatusError(formaDbReady.msg || "БД будет переполнена");
    } else if (formaAutoStatusSuppressed) {
      const statusEl = document.getElementById("statusLine");
      statusEl?.replaceChildren();
    } else {
      showStatusExerciseActive();
    }
  }

  schedulePersistUiState();
}

function wireLevel2Tabs() {
  const tabsRoot = /** @type {HTMLElement|null} */ (document.getElementById("headerTabs"));
  const tabs = Array.from(document.querySelectorAll("#headerTabs [data-l2-tab]"));
  const panes = Array.from(document.querySelectorAll("[data-l2-pane]"));
  /** Режим стрелок ←/→ по кнопкам листов (после клика по вкладке). */
  let tabsKeyboardNav = false;
  /** Индекс «курсора» в режиме стрелок (не зависит от document.activeElement). */
  let tabsKbIndex = 0;

  const syncScrollBtns = () => {
    /** @type {any} */ (globalThis).btcaSyncPolezScrollBtns?.();
    /** @type {any} */ (globalThis).btcaSyncNavScrollBtns?.();
    /** @type {any} */ (globalThis).btcaSyncBazaScrollBtns?.();
  };

  /** @param {HTMLElement|null|undefined} focusEl */
  const setTabRoving = (focusEl) => {
    for (const t of tabs) {
      /** @type {HTMLElement} */ (t).tabIndex = t === focusEl ? 0 : -1;
    }
  };

  const syncTabKbFocusClass = () => {
    for (let i = 0; i < tabs.length; i++) {
      /** @type {HTMLElement} */ (tabs[i]).classList.toggle(
      "is-tab-kb-focus",
      tabsKeyboardNav && i === tabsKbIndex
    );
    }
  };

  /** @param {HTMLElement} tabEl */
  const enterTabsKeyboardNav = (tabEl) => {
    const idx = tabs.indexOf(tabEl);
    tabsKbIndex = idx >= 0 ? idx : 0;
    tabsKeyboardNav = true;
    tabsRoot?.classList.add("is-keyboard-nav");
    const cur = /** @type {HTMLElement} */ (tabs[tabsKbIndex] || tabEl);
    setTabRoving(cur);
    syncTabKbFocusClass();
    // Фокус желателен, но визуал и стрелки работают и без него (класс + document keydown).
    try {
      cur.focus({ preventScroll: true });
    } catch {
      /* ignore */
    }
  };

  const exitTabsKeyboardNav = () => {
    if (!tabsKeyboardNav) {
      for (const t of tabs) /** @type {HTMLElement} */ (t).classList.remove("is-tab-kb-focus");
      return;
    }
    tabsKeyboardNav = false;
    tabsRoot?.classList.remove("is-keyboard-nav");
    for (const t of tabs) /** @type {HTMLElement} */ (t).classList.remove("is-tab-kb-focus");
    const activeTab =
      tabs.find((t) => /** @type {HTMLElement} */(t).classList.contains("is-active")) || tabs[0] || null;
    setTabRoving(activeTab ? /** @type {HTMLElement} */ (activeTab) : null);
    const ae = document.activeElement;
    if (ae instanceof HTMLElement && tabs.includes(ae)) ae.blur();
  };

  /** @param {string} key */
  const activate = (key) => {
    if (currentTrainingScreen === "about") {
      showScreen(/** @type {Screen} */(lastTrainingLevelKey));
    }
    closeAboutProjectOverlay();
    // У каждого листа своё Инфо — при смене вкладки закрываем открытое.
    closeSheetInfoOverlay();
    activeL2Pane = key;
    document.body.dataset.activeL2 = key;
    syncScrollBtns();
    for (const t of tabs) {
      const k = /** @type {HTMLElement} */ (t).dataset.l2Tab;
      const on = k === key;
      t.classList.toggle("is-active", on);
    }
    for (const p of panes) {
      const k = /** @type {HTMLElement} */ (p).dataset.l2Pane;
      /** @type {HTMLElement} */ (p).hidden = k !== key;
    }

    syncAboutProjectOverlayLayout();
    requestAnimationFrame(() => {
      syncAboutProjectOverlayLayout();
    });

    // После смены листа пересчитываем ширину «Упражнение» от эталонной ячейки на «Форме».
    scheduleExerciseFilterWidthSync();
    if (key === "baza") {
      requestAnimationFrame(() => {
        /** @type {any} */ (globalThis).btcaSyncBazaDiagramHeight?.();
      });
    }
    schedulePersistUiState();
  };

  // Внешние вызовы (restore UI и т.п.) — без режима стрелок.
  activateL2PaneFn = (key) => {
    exitTabsKeyboardNav();
    activate(key);
  };

  // Начальное состояние кнопки "Наверх"
  document.body.dataset.activeL2 = activeL2Pane;
  syncScrollBtns();
  {
    const initial =
      tabs.find((t) => /** @type {HTMLElement} */(t).classList.contains("is-active")) || tabs[0] || null;
    setTabRoving(initial ? /** @type {HTMLElement} */ (initial) : null);
  }

  for (const t of tabs) {
    t.addEventListener("click", () => {
      const tabEl = /** @type {HTMLElement} */ (t);
      const key = tabEl.dataset.l2Tab;
      if (!key) return;
      const wasNav = tabsKeyboardNav;
      const wasActive = tabEl.classList.contains("is-active");
      activate(key);
      // Повторный клик по уже активной вкладке в режиме стрелок — снять режим (белая 2px).
      // Клик по неактивной / первый вход — режим стрелок.
      if (wasNav && wasActive) exitTabsKeyboardNav();
      else enterTabsKeyboardNav(tabEl);
    });
  }

  // Стрелки на document: не зависят от того, остался ли focus на кнопке после клика.
  document.addEventListener(
    "keydown",
    (e) => {
      if (!tabsKeyboardNav) return;
      if (tabsRoot?.hidden) {
        exitTabsKeyboardNav();
        return;
      }
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Enter") return;
      if (tabs.length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Enter") {
        const tabEl = /** @type {HTMLElement} */ (tabs[tabsKbIndex] || tabs[0]);
        const key = tabEl?.dataset?.l2Tab;
        if (!key) return;
        // Enter = активация листа (белая рамка); режим стрелок сохраняем.
        activate(key);
        enterTabsKeyboardNav(tabEl);
        syncTabKbFocusClass();
        return;
      }
      const from = Math.min(Math.max(0, tabsKbIndex), tabs.length - 1);
      const next =
        e.key === "ArrowRight"
          ? (from + 1) % tabs.length
          : (from - 1 + tabs.length) % tabs.length;
      enterTabsKeyboardNav(/** @type {HTMLElement} */(tabs[next]));
    },
    true
  );

  // Снятие режима: любой клик вне кнопок выбора листов.
  // Неактивная вкладка — оставить режим. Активная — решает click (повтор = снять).
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (!tabsKeyboardNav) return;
      const el = e.target instanceof Element ? e.target : null;
      if (el?.closest?.("#headerTabs [data-l2-tab]")) return;
      exitTabsKeyboardNav();
    },
    true
  );
}

let formaNoteStored = "";
let formaNoteEdited = false;
let formaNoteCleared = true;
let formaHasCluster = false;
let formaNoteHydrateSeq = 0;

function formaNoteInputEl() {
  return /** @type {HTMLTextAreaElement|null} */ (document.getElementById("formaNoteInput"));
}

function readFormaNoteInput() {
  return String(formaNoteInputEl()?.value ?? "").trim();
}

function hasAnyValidOkNow() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const b5 = b5FromSelectValue(sel?.value ?? "");
  const { requiredByTask } = exerciseRules(b5);
  for (let task = 1; task <= 12; task += 1) {
    if (!taskActive(b5, task)) continue;
    const req = requiredByTask[task - 1];
    if (req === null) continue;
    const okInput = /** @type {HTMLInputElement|null} */ (
      document.querySelector(`#resultsBody tr[data-task="${task}"] input[data-role="ok"]`)
    );
    const ok = parseNonNegativeInt(okInput?.value ?? "");
    if (ok === null || Number.isNaN(ok) || ok === 0) continue;
    if (!Number.isFinite(ok) || ok < 0 || ok > req) continue;
    return true;
  }
  return false;
}

function clearFormaNoteField() {
  formaNoteCleared = true;
  formaNoteEdited = false;
  const input = formaNoteInputEl();
  if (input) input.value = "";
}

async function hydrateFormaNote() {
  const seq = ++formaNoteHydrateSeq;
  const dateIso = currentTrainingDate();
  const exSel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const exerciseUi = exSel?.value ?? "";
  formaNoteEdited = false;
  formaNoteCleared = true;
  formaNoteStored = "";
  formaHasCluster = false;
  const input = formaNoteInputEl();
  if (input) input.value = "";
  if (!dateIso || !exerciseUi) {
    refreshDerivedUi();
    return;
  }
  try {
    const [stored, has] = await Promise.all([
      window.bisa.dbGetNote(getDbLevelKey(), dateIso, exerciseUi),
      window.bisa.dbHasOwnCluster(getDbLevelKey(), dateIso, exerciseUi),
    ]);
    if (seq !== formaNoteHydrateSeq) return;
    formaNoteStored = String(stored || "");
    formaHasCluster = Boolean(has);
  } catch {
    /* ignore */
  }
  refreshDerivedUi();
}

function wireFormaNote() {
  const input = formaNoteInputEl();
  const clip = document.querySelector("img.forma-note-clip");
  if (clip instanceof HTMLImageElement) {
    void window.bisa.getSharedAssetUrl("assets/branding/clip.png").then((u) => {
      if (u) clip.src = u;
    }).catch(() => {
      clip.src = "assets/branding/clip.png";
    });
  }
  input?.addEventListener("input", () => {
    formaNoteCleared = false;
    formaNoteEdited = true;
    refreshDerivedUi();
  });
  void hydrateFormaNote();
}

function wireFormInputs() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  sel?.addEventListener("change", async () => {
    formaAutoStatusSuppressed = false;
    const b5 = b5FromSelectValue(sel.value);
    /* 1) поле «Упражнение» 2) картинка 3) таблица и строки состояния — см. ТЗ «Выбрать» с листа «Упражнения» */
    syncFormaExercisePickerFromSelect();
    await setExerciseImage(b5);
    applyExerciseToTable(b5, { skipExerciseImage: true });
    clearFormaNoteField();
    scrollFormaTableToTop();
    showStatusExerciseActive();
    showNavStatusExerciseActive();
    /** @type {any} */ (globalThis).btcaSyncNavFromFormSelect?.();
    scheduleFormaDbCapacityCheck();
    void updateFormaDbFillIndicator();
    schedulePersistUiState();
    void hydrateFormaNote();
  });

  const date = /** @type {HTMLInputElement|null} */ (document.getElementById("trainingDate"));
  date?.addEventListener("change", () => {
    formaAutoStatusSuppressed = false;
    syncTrainingDateFaceText();
    clearActiveFormaOkInputs();
    clearFormaNoteField();
    scheduleFormaDbCapacityCheck();
    schedulePersistUiState();
    void hydrateFormaNote();
  });

  const save = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnSave"));
  save?.addEventListener("click", async () => {
    if (save.disabled) return;
    save.disabled = true;
    formaStatusOverride = { text: "Идёт обработка данных...", untilMs: Date.now() + 60_000 };
    refreshDerivedUi();
    const dateIso = currentTrainingDate();
    const exSel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
    const exerciseUi = exSel?.value ?? "";
    const exercise = canonicalExerciseStorageKey(exerciseUi) || exerciseUi;
    if (!dateIso || !exercise) {
      refreshDerivedUi();
      return;
    }

    const savingResults = hasAnyValidOkNow();
    // финальная проверка вместимости прямо перед записью результатов
    if (savingResults) {
      try {
        const cap = await window.bisa.dbCapacity(getDbLevelKey(), dateIso, exerciseUi);
        const ok = Number(cap?.freeRows ?? 0) >= Number(cap?.neededRows ?? 12);
        if (!ok) {
          formaDbReady = { ok: false, msg: "БД будет переполнена" };
          refreshDerivedUi();
          return;
        }
      } catch {
        /* ignore */
      }
    }

    const { requiredByTask } = exerciseRules(b5FromSelectValue(exercise));
    /** @type {{ task: number, req: number|null, ok: number|null }[]} */
    const rows = [];
    for (let task = 1; task <= 12; task += 1) {
      const req = requiredByTask[task - 1];
      const okInput = /** @type {HTMLInputElement|null} */ (
        document.querySelector(`#resultsBody tr[data-task="${task}"] input[data-role="ok"]`)
      );
      const okParsed = parseNonNegativeInt(okInput?.value ?? "");
      const ok = okParsed === null || Number.isNaN(okParsed) ? null : Number(okParsed);
      rows.push({ task, req: req === null ? null : Number(req), ok });
    }

    const noteToSave = formaNoteEdited || !formaNoteCleared ? readFormaNoteInput() : formaNoteStored;
    if (!savingResults) {
      const noteRes = await window.bisa.dbSaveNote(getDbLevelKey(), dateIso, exerciseUi, noteToSave);
      if (!noteRes || noteRes.ok !== true) {
        formaStatusOverride = null;
        showFormaStatusError("Ошибка записи");
        refreshDerivedUi();
        return;
      }
      formaNoteStored = noteToSave;
      clearFormaNoteField();
      formaStatusOverride = { text: "Данные записаны!", untilMs: Date.now() + 2500 };
      formaAutoStatusSuppressed = true;
      refreshDerivedUi();
      window.setTimeout(() => refreshDerivedUi(), 2600);
      try {
        /** @type {any} */ (globalThis).btcaRefreshBaza?.();
      } catch {
        /* ignore */
      }
      return;
    }

    const res = await window.bisa.dbSaveCluster(getDbLevelKey(), { date: dateIso, exercise, rows });
    if (!res || res.ok !== true) {
      formaStatusOverride = null;
      showFormaStatusError("Ошибка записи");
      refreshDerivedUi();
      return;
    }
    const noteRes = await window.bisa.dbSaveNote(getDbLevelKey(), dateIso, exerciseUi, noteToSave);
    if (!noteRes || noteRes.ok !== true) {
      formaStatusOverride = null;
      showFormaStatusError("Ошибка записи");
      refreshDerivedUi();
      return;
    }
    formaNoteStored = noteToSave;
    formaHasCluster = true;
    clearFormaNoteField();

    // Очистить активные ячейки формы после записи
    clearActiveFormaOkInputs();

    formaStatusOverride = { text: "Данные записаны!", untilMs: Date.now() + 2500 };
    // После сообщения — оставляем строку состояния пустой до следующего изменения на форме
    formaAutoStatusSuppressed = true;
    refreshDerivedUi();
    window.setTimeout(() => refreshDerivedUi(), 2600);

    void updateFormaDbFillIndicator();
    void updateBazaHeaderDbIndicator();
    // «База»: после записи — показать данные по выбранному упражнению на эту дату, задачи = «Все».
    try {
      /** @type {any} */ (globalThis).btcaApplyBazaState?.({
      exerciseValue: exerciseUi,
      dataSource: "own",
      taskKey: "all",
      periodFrom: dateIso,
      periodTo: dateIso,
    });
    } catch {
      /* ignore */
    }
    /** @type {any} */ (globalThis).btcaRefreshBaza?.();
    scheduleFormaDbCapacityCheck();
  });
}

function resetTrainingUi() {
  const today = isoLocalDate(new Date());
  const date = /** @type {HTMLInputElement|null} */ (document.getElementById("trainingDate"));
  if (date) date.value = today;
  syncTrainingDateFaceText();

  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const preferred = getPreferredFormaExerciseInitial();
  if (sel && [...sel.options].some((o) => o.value === preferred)) {
    sel.value = preferred;
  }

  applyExerciseToTable(b5FromSelectValue(sel?.value ?? preferred));
  showStatusExerciseActive();
  showNavStatusExerciseActive();
  /** @type {any} */ (globalThis).btcaSyncNavFromFormSelect?.();

  const navTab = document.querySelector('#headerTabs [data-l2-tab="nav"]');
  navTab?.dispatchEvent(new Event("click"));

  if (getAppTrainingLevel() === 1) {
    /** @type {any} */ (globalThis).btcaApplyNavPickerState?.({ exerciseKey: "all" });
  } else {
    /** @type {any} */ (globalThis).btcaApplyNavPickerState?.({ sectionKey: "all", exerciseKey: "all" });
  }
  /** @type {any} */ (globalThis).btcaApplyPolezState?.({ catalogKey: "all" });

  /** @type {any} */ (globalThis).btcaApplyBazaState?.({
    exerciseValue: "",
    dataSource: "own",
    taskKey: "all",
    periodFrom: "",
    periodTo: "",
  });
  /** @type {any} */ (globalThis).btcaRefreshBaza?.();
}

function rebuildExercisePickerMenu() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
  const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById("exerciseBtn"));
  const menu = document.getElementById("exerciseMenu");
  if (!sel || !btn || !menu) return;

  btn.textContent = sel.selectedOptions?.[0]?.textContent ?? "—";
  menu.innerHTML = "";
  menu.setAttribute("role", "listbox");
  menu.tabIndex = -1;

  /** @param {string} label */
  const addGroupLabel = (label, disabled = false) => {
    const el = document.createElement("div");
    el.className = "exercise-group";
    el.classList.toggle("exercise-group--disabled", disabled);
    el.textContent = label;
    menu.appendChild(el);
  };

  /** @param {HTMLOptionElement} opt */
  const addItem = (opt) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "exercise-item";
    item.dataset.value = opt.value;
    item.dataset.optionIndex = String(opt.index);
    item.textContent = opt.textContent ?? opt.value;
    item.setAttribute("role", "option");
    item.tabIndex = -1;
    if (opt.index === sel.selectedIndex) item.classList.add("is-selected");
    item.addEventListener("click", () => {
      sel.value = opt.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      btn.textContent = opt.textContent ?? opt.value;
      /** @type {any} */ (globalThis).btcaCloseFormaExerciseMenu?.();
    });
    menu.appendChild(item);
  };

  const children = Array.from(sel.children);
  for (const ch of children) {
    if (ch instanceof HTMLOptGroupElement) {
      addGroupLabel(ch.label);
      for (const opt of Array.from(ch.children)) {
        if (opt instanceof HTMLOptionElement) addItem(opt);
      }
      continue;
    }
    if (ch instanceof HTMLOptionElement) {
      if (ch.dataset.bazaGroupHeader === "1") {
        addGroupLabel(ch.textContent ?? "", ch.dataset.bazaGroupDisabled === "1");
      } else {
        addItem(ch);
      }
    }
  }
}

function findBazaExerciseMenuSelectedIndex(menuItems, sel) {
  if (!(sel instanceof HTMLSelectElement)) return -1;
  const opt = sel.selectedOptions?.[0];
  if (!(opt instanceof HTMLOptionElement)) {
    return menuItems.findIndex((x) => x instanceof HTMLElement && x.dataset.value === sel.value);
  }
  const src = opt.dataset.bazaSource ?? "own";
  return menuItems.findIndex(
    (x) =>
      x instanceof HTMLElement &&
      x.dataset.value === opt.value &&
      (x.dataset.bazaSource ?? "own") === src,
  );
}

function rebuildBazaExercisePickerMenu() {
  const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
  const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaExerciseBtn"));
  const menu = document.getElementById("bazaExerciseMenu");
  if (!sel || !btn || !menu) return;

  const showAllPicker =
    typeof /** @type {any} */ (globalThis).BtcaBazaDesktop?.isShowAllMode === "function" &&
    /** @type {any} */ (globalThis).BtcaBazaDesktop.isShowAllMode();
  btn.textContent = showAllPicker ? "Все" : (sel.selectedOptions?.[0]?.textContent ?? "—");
  menu.innerHTML = "";
  menu.setAttribute("role", "listbox");
  menu.tabIndex = -1;

  /** @param {string} importId */
  const addImportGroupLabel = (importId) => {
    const el = document.createElement("div");
    el.className = "exercise-group exercise-group--db exercise-group--import";
    const line1 = document.createElement("div");
    line1.className = "exercise-group__import-line";
    line1.textContent = "--- ИМПОРТ ---";
    const line2 = document.createElement("div");
    line2.className = "exercise-group__import-line";
    line2.textContent = importId;
    el.appendChild(line1);
    el.appendChild(line2);
    menu.appendChild(el);
  };

  /** @param {string} label @param {{ disabled?: boolean, dbHeader?: boolean }} [opts] */
  const addGroupLabel = (label, opts = {}) => {
    const el = document.createElement("div");
    el.className = "exercise-group";
    el.classList.toggle("exercise-group--disabled", Boolean(opts.disabled));
    el.classList.toggle("exercise-group--db", Boolean(opts.dbHeader));
    el.textContent = label;
    menu.appendChild(el);
  };

  /** @param {HTMLOptionElement} opt */
  const addItem = (opt) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "exercise-item";
    item.dataset.value = opt.value;
    if (opt.dataset.bazaSource) item.dataset.bazaSource = opt.dataset.bazaSource;
    item.textContent = opt.textContent ?? opt.value;
    item.setAttribute("role", "option");
    item.tabIndex = -1;
    if (opt.disabled) {
      item.disabled = true;
      item.setAttribute("aria-disabled", "true");
      item.classList.add("exercise-item--disabled");
    }
    const showAll =
      typeof /** @type {any} */ (globalThis).BtcaBazaDesktop?.isShowAllMode === "function" &&
      /** @type {any} */ (globalThis).BtcaBazaDesktop.isShowAllMode();
    const foreignVal =
      /** @type {any} */ (globalThis).BtcaBazaDesktop?.BAZA_FOREIGN_DATA ?? "__foreign_data__";
    if (showAll && (opt.value === "all" || opt.value === foreignVal)) {
      item.classList.add("is-selected");
    } else if (opt.index === sel.selectedIndex) {
      item.classList.add("is-selected");
    }
    item.addEventListener("click", () => {
      if (opt.disabled) return;
      sel.selectedIndex = opt.index;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      btn.textContent = opt.textContent ?? opt.value;
      /** @type {any} */ (globalThis).btcaCloseBazaExerciseMenu?.();
    });
    menu.appendChild(item);
  };

  const children = Array.from(sel.children);
  for (const ch of children) {
    if (ch instanceof HTMLOptGroupElement) {
      addGroupLabel(ch.label);
      for (const opt of Array.from(ch.children)) {
        if (opt instanceof HTMLOptionElement) addItem(opt);
      }
      continue;
    }
    if (ch instanceof HTMLOptionElement) {
      if (ch.dataset.bazaGroupHeader === "1") {
        if (ch.dataset.bazaImportHeader === "1") {
          addImportGroupLabel(ch.dataset.bazaImportId ?? "");
        } else {
          addGroupLabel(ch.textContent ?? "", {
            disabled: ch.dataset.bazaGroupDisabled === "1",
            dbHeader: ch.dataset.bazaDbHeader === "1",
          });
        }
      } else {
        addItem(ch);
      }
    }
  }
}

/** @param {() => void} closeOthers */
function wireBazaExercisePicker(closeOthers) {
  const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaExerciseBtn"));
  const menu = document.getElementById("bazaExerciseMenu");
  if (!btn || !menu) return () => { };

  const pickerHost = btn.closest(".exercise-picker");
  if (!(pickerHost instanceof HTMLElement)) return () => { };

  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");

  const items = () => Array.from(menu.querySelectorAll(".exercise-item"));

  /**
   * @param {number} idx
   * @param {{ scrollIntoView?: boolean }} [opts]
   */
  const setActiveIndex = (idx, opts = {}) => {
    const scrollIntoView = opts.scrollIntoView !== false;
    const all = items();
    if (all.length === 0) return;
    const i = Math.max(0, Math.min(all.length - 1, idx));
    for (const el of all) el.classList.remove("is-active");
    const el = all[i];
    el.classList.add("is-active");
    if (scrollIntoView) el.scrollIntoView({ block: "nearest" });
  };

  let keyboardNav = false;
  /** @param {boolean} on */
  const setKeyboardNav = (on) => {
    keyboardNav = on;
    menu.classList.toggle("is-keyboard-nav", on);
  };

  let lastPointerX = 0;
  let lastPointerY = 0;

  const syncActiveUnderPointer = () => {
    if (menu.hidden) return;
    if (keyboardNav) return;
    const hit = document.elementFromPoint(lastPointerX, lastPointerY);
    const row = hit instanceof Element ? hit.closest(".exercise-item") : null;
    if (!(row instanceof HTMLButtonElement)) return;
    const all = items();
    const idx = all.indexOf(row);
    if (idx < 0) return;
    setActiveIndex(idx, { scrollIntoView: false });
  };

  /** @param {PointerEvent} e */
  const onMenuPointerMove = (e) => {
    if (menu.hidden) return;
    if (keyboardNav) setKeyboardNav(false);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    syncActiveUnderPointer();
  };

  /** @param {PointerEvent} e */
  const onMenuPointerOver = (e) => {
    if (menu.hidden) return;
    if (keyboardNav) setKeyboardNav(false);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    const t = e.target instanceof Element ? e.target : null;
    const row = t?.closest(".exercise-item");
    if (!(row instanceof HTMLButtonElement)) return;
    const all = items();
    const idx = all.indexOf(row);
    if (idx < 0) return;
    setActiveIndex(idx, { scrollIntoView: false });
  };

  const onMenuPointerLeave = () => {
    if (menu.hidden) return;
    if (keyboardNav) return;
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
    const all = items();
    const selectedIdx = findBazaExerciseMenuSelectedIndex(all, sel);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0, { scrollIntoView: false });
  };

  menu.addEventListener("pointermove", onMenuPointerMove);
  menu.addEventListener("pointerover", onMenuPointerOver);
  menu.addEventListener(
    "wheel",
    (e) => {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => syncActiveUnderPointer());
      });
    },
    { passive: true },
  );
  menu.addEventListener("pointerleave", onMenuPointerLeave);

  function onOutsidePointerDownCapture(ev) {
    if (menu.hidden) return;
    if (!(pickerHost instanceof HTMLElement)) return;
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    if (path.some((n) => n instanceof Node && pickerHost.contains(n))) return;
    close();
  }

  /** @param {WheelEvent} e */
  const onPickerWheelCapture = (e) => {
    if (menu.hidden) return;
    const t = e.target instanceof Node ? e.target : null;
    if (!t || (t !== menu && !menu.contains(t))) return;
    e.preventDefault();
    e.stopPropagation();
    menu.scrollTop += e.deltaY;
    if (!keyboardNav) {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => syncActiveUnderPointer());
      });
    }
  };
  pickerHost.addEventListener("wheel", onPickerWheelCapture, { passive: false, capture: true });

  const open = () => {
    if (btn.disabled) return;
    closeAppMainMenuFromDom();
    /** @type {any} */ (globalThis).btcaCloseBazaSheetMenu?.();
    closeOthers();
    document.removeEventListener("pointerdown", onOutsidePointerDownCapture, true);
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    rebuildBazaExercisePickerMenu();
    const all = items();
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
    const selectedIdx = findBazaExerciseMenuSelectedIndex(all, sel);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    menu.tabIndex = 0;
    menu.focus({ preventScroll: true });
    setKeyboardNav(false);
    document.addEventListener("pointerdown", onOutsidePointerDownCapture, true);
    syncAppPickerBackdrop();
  };

  const close = () => {
    document.removeEventListener("pointerdown", onOutsidePointerDownCapture, true);
    menu.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    menu.tabIndex = -1;
    syncAppPickerBackdrop();
  };

  /** @type {any} */ (globalThis).btcaCloseBazaExerciseMenu = close;

  const toggleMenu = () => {
    if (btn.disabled) return;
    if (!menu.hidden) close();
    else open();
  };

  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    /** @type {any} */ (globalThis).btcaCloseBazaSheetMenu?.();
    toggleMenu();
  });
  pickerHost.addEventListener("click", (e) => {
    if (e.target !== pickerHost) return;
    /** @type {any} */ (globalThis).btcaCloseBazaSheetMenu?.();
    toggleMenu();
  });

  menu.addEventListener("keydown", (e) => {
    if (menu.hidden) return;

    if (e.key === "Escape") {
      e.preventDefault();
      close();
      btn.focus();
      return;
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setKeyboardNav(true);
      const all = items();
      let current = all.findIndex((x) => x.classList.contains("is-active"));
      if (current < 0) {
        const s = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
        current = findBazaExerciseMenuSelectedIndex(all, s);
        if (current < 0) current = 0;
      }
      const next = e.key === "ArrowDown" ? current + 1 : current - 1;
      setActiveIndex(next < 0 ? 0 : next >= all.length ? all.length - 1 : next);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const active = menu.querySelector(".exercise-item.is-active:not(.exercise-item--disabled)");
      if (active instanceof HTMLButtonElement && !active.disabled) active.click();
    }
  });

  return close;
}

function wireExercisePicker() {
  const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById("exerciseBtn"));
  const menu = document.getElementById("exerciseMenu");
  if (!btn || !menu) return;

  const pickerHost = btn.closest(".exercise-picker");
  if (!(pickerHost instanceof HTMLElement)) return;

  btn.setAttribute("aria-haspopup", "listbox");
  btn.setAttribute("aria-expanded", "false");

  const items = () => Array.from(menu.querySelectorAll(".exercise-item"));

  /**
   * @param {number} idx
   * @param {{ scrollIntoView?: boolean }} [opts]
   */
  const setActiveIndex = (idx, opts = {}) => {
    const scrollIntoView = opts.scrollIntoView !== false;
    const all = items();
    if (all.length === 0) return;
    const i = Math.max(0, Math.min(all.length - 1, idx));
    for (const el of all) el.classList.remove("is-active");
    const el = all[i];
    el.classList.add("is-active");
    if (scrollIntoView) el.scrollIntoView({ block: "nearest" });
  };

  let keyboardNav = false;
  /** @param {boolean} on */
  const setKeyboardNav = (on) => {
    keyboardNav = on;
    menu.classList.toggle("is-keyboard-nav", on);
  };

  let lastPointerX = 0;
  let lastPointerY = 0;

  const syncActiveUnderPointer = () => {
    if (menu.hidden) return;
    const hit = document.elementFromPoint(lastPointerX, lastPointerY);
    const row = hit instanceof Element ? hit.closest(".exercise-item") : null;
    if (!(row instanceof HTMLButtonElement)) return;
    const all = items();
    const idx = all.indexOf(row);
    if (idx < 0) return;
    setActiveIndex(idx, { scrollIntoView: false });
  };

  /** @param {PointerEvent} e */
  const onMenuPointerMove = (e) => {
    if (menu.hidden) return;
    if (keyboardNav) setKeyboardNav(false);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    syncActiveUnderPointer();
  };

  /** @param {PointerEvent} e */
  const onMenuPointerOver = (e) => {
    if (menu.hidden) return;
    if (keyboardNav) setKeyboardNav(false);
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    const t = e.target instanceof Element ? e.target : null;
    const row = t?.closest(".exercise-item");
    if (!(row instanceof HTMLButtonElement)) return;
    const all = items();
    const idx = all.indexOf(row);
    if (idx < 0) return;
    setActiveIndex(idx, { scrollIntoView: false });
  };

  const onMenuPointerLeave = () => {
    if (menu.hidden) return;
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
    const all = items();
    const selectedIdx = all.findIndex((x) => x instanceof HTMLElement && x.dataset.value === sel?.value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0, { scrollIntoView: false });
  };

  menu.addEventListener("pointermove", onMenuPointerMove);
  menu.addEventListener("pointerover", onMenuPointerOver);
  menu.addEventListener(
    "wheel",
    (e) => {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => syncActiveUnderPointer());
      });
    },
    { passive: true }
  );
  menu.addEventListener("pointerleave", onMenuPointerLeave);

  /** Закрытие по клику снаружи только пока меню открыто (иначе постоянный document click ломает «Дату» и фокус). */
  function onOutsidePointerDownCapture(ev) {
    if (menu.hidden) return;
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    if (
      path.some(
        (n) =>
          n === btn ||
          n === menu ||
          (n instanceof Node && pickerHost.contains(n)) ||
          (n instanceof Node && menu.contains(n)),
      )
    ) {
      return;
    }
    close();
  }

  /** Колесо по открытому listbox (меню может быть вынесено в `body`). */
  /** @param {WheelEvent} e */
  const onMenuWheelCapture = (e) => {
    if (menu.hidden) return;
    const t = e.target instanceof Node ? e.target : null;
    if (!t || (t !== menu && !menu.contains(t))) return;
    e.preventDefault();
    e.stopPropagation();
    menu.scrollTop += e.deltaY;
    if (!keyboardNav) {
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      requestAnimationFrame(() => {
        requestAnimationFrame(() => syncActiveUnderPointer());
      });
    }
  };
  menu.addEventListener("wheel", onMenuWheelCapture, { passive: false, capture: true });

  /** @type {(() => void) | null} */
  let removeFloatReposition = null;

  const installFloatReposition = () => {
    const onReposition = () => {
      if (menu.hidden) return;
      positionFormaExerciseMenu(menu, btn);
    };
    window.addEventListener("resize", onReposition, { passive: true });
    const scrollEl = document.querySelector(".sheet-forma .sheet-scroll");
    scrollEl?.addEventListener("scroll", onReposition, { passive: true });
    removeFloatReposition = () => {
      window.removeEventListener("resize", onReposition);
      scrollEl?.removeEventListener("scroll", onReposition);
    };
  };

  const open = () => {
    document.removeEventListener("pointerdown", onOutsidePointerDownCapture, true);
    removeFloatReposition?.();
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    rebuildExercisePickerMenu();
    floatFormaExerciseMenu(menu, btn, pickerHost);
    installFloatReposition();
    const all = items();
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
    const selectedIdx = all.findIndex((x) => x instanceof HTMLElement && x.dataset.value === sel?.value);
    setActiveIndex(selectedIdx >= 0 ? selectedIdx : 0);
    menu.tabIndex = 0;
    menu.focus({ preventScroll: true });
    setKeyboardNav(false);
    document.addEventListener("pointerdown", onOutsidePointerDownCapture, true);
    syncAppPickerBackdrop();
  };

  const close = () => {
    document.removeEventListener("pointerdown", onOutsidePointerDownCapture, true);
    removeFloatReposition?.();
    removeFloatReposition = null;
    menu.hidden = true;
    btn.setAttribute("aria-expanded", "false");
    menu.tabIndex = -1;
    dockFormaExerciseMenu(menu);
    syncAppPickerBackdrop();
  };

  /** @type {any} */ (globalThis).btcaCloseFormaExerciseMenu = close;

  const toggleMenu = () => {
    if (!menu.hidden) close();
    else open();
  };

  /** Прямо на кнопке (не делегирование с td): так же надёжно срабатывает target/Text; stopPropagation — без двойного всплытия на .exercise-picker. */
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleMenu();
  });
  pickerHost.addEventListener("click", (e) => {
    if (e.target !== pickerHost) return;
    toggleMenu();
  });

  // Обработка стрелок только при активном (сфокусированном) окне списка.
  menu.addEventListener("keydown", (e) => {
    if (menu.hidden) return;

    if (e.key === "Escape") {
      e.preventDefault();
      close();
      btn.focus();
      return;
    }

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setKeyboardNav(true);
      const all = items();
      let current = all.findIndex((x) => x.classList.contains("is-active"));
      if (current < 0) {
        const s = /** @type {HTMLSelectElement|null} */ (document.getElementById("exerciseSelect"));
        current = all.findIndex((x) => x instanceof HTMLElement && x.dataset.value === s?.value);
        if (current < 0) current = 0;
      }
      const next = e.key === "ArrowDown" ? current + 1 : current - 1;
      setActiveIndex(next < 0 ? 0 : next >= all.length ? all.length - 1 : next);
      return;
    }

    if (e.key === "Enter") {
      e.preventDefault();
      const active = menu.querySelector(".exercise-item.is-active");
      if (active instanceof HTMLButtonElement) active.click();
    }
  });
}

function wireNoCopySelection() {
  const isAllowedTarget = (t) => {
    if (!(t instanceof HTMLElement)) return false;
    if (t.closest(".cell-date")) return true;
    if (t.closest(".exercise-picker")) return true;
    if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) {
      return !t.disabled && !t.readOnly;
    }
    return false;
  };

  document.addEventListener("copy", (e) => {
    const t = e.target;
    if (isAllowedTarget(t)) return;
    e.preventDefault();
  });

  // Запрет перетаскивания/копирования картинок (drag & drop)
  document.addEventListener("dragstart", (e) => {
    const t = e.target;
    if (t instanceof HTMLImageElement) e.preventDefault();
  });
}

async function wireBazaScrollBtns() {
  const upBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnBazaUp"));
  const downBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnBazaDown"));
  const upImg = /** @type {HTMLImageElement|null} */ (document.getElementById("bazaUpImg"));
  const downImg = /** @type {HTMLImageElement|null} */ (document.getElementById("bazaDownImg"));

  const getScroll = () =>
    /** @type {HTMLElement|null} */(document.querySelector('.l2-pane[data-l2-pane="baza"] .baza-body'));

  const scrollState = (sc) => {
    if (!(sc instanceof HTMLElement)) return { up: false, down: false };
    const max = Math.max(0, sc.scrollHeight - sc.clientHeight);
    if (max <= 1) return { up: false, down: false };
    // Полоска .baza-scroll-bottom-spacer под таблицей не должна держать «Вниз»
    // после того, как низ окна таблицы уже в кадре.
    const spacer = sc.querySelector(".baza-scroll-bottom-spacer");
    const spacerH = spacer instanceof HTMLElement ? Math.max(0, spacer.offsetHeight) : 0;
    const eps = 3;
    const bottomSlop = Math.max(eps, spacerH) + eps;
    const canDown = sc.scrollTop < max - bottomSlop;
    const canUp = sc.scrollTop > eps;
    return { up: canUp, down: canDown };
  };

  const sync = () => {
    const sc = getScroll();
    const infoOpen = document.body.classList.contains("is-sheet-info-open");
    const st =
      activeL2Pane === "baza" && !infoOpen ? scrollState(sc) : { up: false, down: false };
    if (upBtn) upBtn.style.display = st.up ? "inline-flex" : "none";
    if (downBtn) downBtn.style.display = st.down ? "inline-flex" : "none";
  };
  /** @type {any} */ (globalThis).btcaSyncBazaScrollBtns = sync;
  sync();

  const resolveUpImg = async (img) => {
    if (!(img instanceof HTMLImageElement)) return;
    const attr = img.getAttribute("src") ?? "";
    if (String(attr).trim()) return;
    const rel = String(img.dataset.btcaRel ?? "assets/branding/up_list.png");
    try {
      const u = await window.bisa.getSharedAssetUrl(rel);
      if (u) img.src = u;
    } catch {
      /* ignore */
    }
    if (!img.src) img.src = rel;
  };
  await Promise.all([resolveUpImg(upImg), resolveUpImg(downImg)]);

  /** Выравнивает верх `el` с верхом видимой области скролла `sc`. */
  const scrollAnchorToTop = (sc, el) => {
    if (!(sc instanceof HTMLElement) || !(el instanceof HTMLElement)) return;
    const scRect = sc.getBoundingClientRect();
    const elRect = el.getBoundingClientRect();
    const target = sc.scrollTop + (elRect.top - scRect.top);
    sc.scrollTo({ top: Math.max(0, target), left: 0, behavior: "smooth" });
    sc.focus({ preventScroll: true });
  };

  const scrollBazaUp = () => {
    const sc = getScroll();
    if (!(sc instanceof HTMLElement)) return;
    const diagram = document.getElementById("bazaDiagramPanel");
    const diagramVisible =
      diagram instanceof HTMLElement &&
      diagram.style.display !== "none" &&
      getComputedStyle(diagram).display !== "none";

    if (diagramVisible) {
      scrollAnchorToTop(sc, diagram);
      return;
    }
    // Без диаграммы — к началу таблицы (верх окна таблицы/шапки).
    const tableWrap = /** @type {HTMLElement|null} */ (document.querySelector(".baza-period-results-wrap"));
    if (tableWrap) scrollAnchorToTop(sc, tableWrap);
  };

  upBtn?.addEventListener("click", () => scrollBazaUp());
  downBtn?.addEventListener("click", () => {
    const sc = getScroll();
    if (!(sc instanceof HTMLElement)) return;
    sc.scrollTo({ top: sc.scrollHeight, left: 0, behavior: "smooth" });
    sc.focus({ preventScroll: true });
  });

  // Появление/исчезновение кнопок при изменении высоты/скролле
  const sc = getScroll();
  sc?.addEventListener("scroll", () => sync(), { passive: true });
  window.addEventListener("resize", () => sync());
}

/**
 * Ширина оверлея «О проекте» — как у окна «Описание» (ширина img в `.nav-card-frame` или `#exerciseImage`, иначе 75% контента листа).
 * @param {DOMRectReadOnly} sheetRect
 * @param {HTMLElement|null} pane
 */
function aboutOverlayWidthLikeDescriptionPx(sheetRect, pane) {
  const readW = (el) => {
    if (!(el instanceof HTMLElement)) return 0;
    const w = el.getBoundingClientRect().width;
    return Number.isFinite(w) ? w : 0;
  };

  const tryRoot = (root) => {
    if (!(root instanceof HTMLElement)) return 0;
    const ex = root.querySelector("#exerciseImage");
    const wEx = readW(ex);
    if (wEx > 1) return wEx;
    for (const img of root.querySelectorAll(".nav-cards .nav-card-frame img")) {
      const w = readW(/** @type {HTMLElement} */(img));
      if (w > 1) return w;
    }
    const links = root.querySelector(".polez-links-panel");
    return readW(links);
  };

  let w = tryRoot(pane);
  if (w > 1) return Math.round(w * 1.05);

  for (const id of ["navCards", "polezCards"]) {
    const root = document.getElementById(id);
    w = tryRoot(root);
    if (w > 1) return Math.round(w * 1.05);
  }

  const pad = 12;
  const contentW = Math.max(0, sheetRect.width - 2 * pad);
  return Math.max(260, Math.round(0.75 * contentW * 1.05));
}

function syncAboutProjectOverlayLayout() {
  if (!isAboutProjectOverlayOpen) return;
  const overlay = /** @type {HTMLElement|null} */ (document.getElementById("aboutProjectOverlay"));
  if (!overlay) return;

  const level2 = document.getElementById("screen-level2");
  const pane =
    level2 && !level2.hidden
      ? /** @type {HTMLElement|null} */ (level2.querySelector('.l2-pane[data-l2-pane]:not([hidden])'))
      : null;

  /** @type {DOMRect | null} */
  let sheetRect = null;
  /** @type {DOMRect | null} */
  let headerRect = null;

  if (pane) {
    const sheet = pane.querySelector(".sheet");
    const header = pane.querySelector(".sheet-toolbar");
    if (sheet instanceof HTMLElement && header instanceof HTMLElement) {
      sheetRect = sheet.getBoundingClientRect();
      headerRect = header.getBoundingClientRect();
    }
  }

  const apply = (sh, hb) => {
    const wPx = aboutOverlayWidthLikeDescriptionPx(sh, pane);
    const leftPx = Math.round(sh.left + (sh.width - wPx) / 2);
    const topPx = Math.round(hb.bottom);
    /* Как «Описание» на «Полезностях»: высота зоны листа от низа шапки до низа зелёного окна, без зазора снизу */
    const heightPx = Math.max(80, Math.round(sh.bottom - hb.bottom));
    overlay.style.left = `${leftPx}px`;
    overlay.style.top = `${topPx}px`;
    overlay.style.width = `${wPx}px`;
    overlay.style.height = `${heightPx}px`;
  };

  if (sheetRect && headerRect) {
    apply(sheetRect, headerRect);
    return;
  }

  const topbar = document.querySelector(".topbar");
  const main = document.querySelector("main.main");
  if (!(topbar instanceof HTMLElement) || !(main instanceof HTMLElement)) return;
  apply(main.getBoundingClientRect(), topbar.getBoundingClientRect());
}

function openAboutProjectOverlay() {
  const overlay = document.getElementById("aboutProjectOverlay");
  const heading = document.getElementById("aboutProjectHeading");
  const body = document.getElementById("aboutProjectBody");
  if (!overlay || !heading || !body) return;
  const post = document.getElementById("aboutProjectPost");

  heading.textContent = ABOUT_PROJECT_OVERLAY_HEADING;
  body.innerHTML = formatAboutProjectHtml(ABOUT_PROJECT_BODY_MAIN_TEXT);
  if (post) post.innerHTML = formatAboutProjectHtml(ABOUT_PROJECT_BODY_POST_TEXT);

  isAboutProjectOverlayOpen = true;
  overlay.style.display = "block";
  overlay.setAttribute("aria-hidden", "false");
  overlay.removeAttribute("title");
  overlay.setAttribute("aria-label", "О проекте");
  if (heading instanceof HTMLElement) {
    heading.setAttribute("title", "Закрыть");
  }
  overlay.scrollTop = 0;
  syncAppPickerBackdrop();
  /** @type {any} */ (globalThis).btcaSyncPolezScrollBtns?.();
  syncAboutProjectOverlayLayout();
  focusOverlayForKeyboardScroll(overlay);
  requestAnimationFrame(() => {
    overlay.scrollTop = 0;
    syncAboutProjectOverlayLayout();
    focusOverlayForKeyboardScroll(overlay);
  });
}

function closeAboutProjectOverlay() {
  if (!isAboutProjectOverlayOpen) return;
  const overlay = document.getElementById("aboutProjectOverlay");
  isAboutProjectOverlayOpen = false;
  if (overlay) {
    overlay.style.display = "none";
    overlay.setAttribute("aria-hidden", "true");
    overlay.removeAttribute("title");
    overlay.removeAttribute("aria-label");
  }
  const heading = document.getElementById("aboutProjectHeading");
  if (heading instanceof HTMLElement) heading.removeAttribute("title");
  syncAppPickerBackdrop();
  /** @type {any} */ (globalThis).btcaSyncPolezScrollBtns?.();
}

function wireAboutProjectOverlay() {
  const overlay = document.getElementById("aboutProjectOverlay");

  const leaveAbout = () => {
    if (currentTrainingScreen === "about") showScreen(/** @type {Screen} */(lastTrainingLevelKey));
    else closeAboutProjectOverlay();
  };

  overlay?.addEventListener("click", (e) => {
    const el = aboutProjectEventTargetEl(e);
    const link = el?.closest("a[href]");
    if (link instanceof HTMLAnchorElement) {
      e.preventDefault();
      e.stopPropagation();
      window.open(link.href, "_blank", "noopener,noreferrer");
      return;
    }
    leaveAbout();
  });

  window.addEventListener("resize", () => syncAboutProjectOverlayLayout(), { passive: true });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !isAboutProjectOverlayOpen) return;
    leaveAbout();
  });
}

/** @type {Record<string, { title?: string, body?: string }>|null} */
let sheetInfoByKey = null;

function formatSheetInfoBodyHtml(/** @type {string} */ body) {
  const parts = String(body || "").split(/\n/);
  return parts
    .filter((line) => String(line).trim().length > 0)
    .map((line) => `<p>${line}</p>`)
    .join("");
}

function syncSheetInfoOverlayLayout() {
  const root = document.getElementById("sheetInfoRoot");
  const panel = /** @type {HTMLElement|null} */ (document.querySelector("#sheetInfoRoot .sheet-info-panel"));
  if (!root || root.hidden || !(panel instanceof HTMLElement)) return;

  const level2 = document.getElementById("screen-level2");
  const pane =
    level2 && !level2.hidden
      ? /** @type {HTMLElement|null} */ (level2.querySelector('.l2-pane[data-l2-pane]:not([hidden])'))
      : null;

  /** @type {DOMRect | null} */
  let sheetRect = null;
  /** @type {DOMRect | null} */
  let headerRect = null;

  if (pane) {
    const sheet = pane.querySelector(".sheet");
    const header = pane.querySelector(".sheet-toolbar");
    if (sheet instanceof HTMLElement && header instanceof HTMLElement) {
      sheetRect = sheet.getBoundingClientRect();
      headerRect = header.getBoundingClientRect();
    }
  }

  const apply = (sh, hb) => {
    const wPx = aboutOverlayWidthLikeDescriptionPx(sh, pane);
    const leftPx = Math.round(sh.left + (sh.width - wPx) / 2);
    const topPx = Math.round(hb.bottom);
    const heightPx = Math.max(80, Math.round(sh.bottom - hb.bottom));
    panel.style.left = `${leftPx}px`;
    panel.style.top = `${topPx}px`;
    panel.style.width = `${wPx}px`;
    panel.style.height = `${heightPx}px`;
  };

  if (sheetRect && headerRect) {
    apply(sheetRect, headerRect);
    return;
  }

  const topbar = document.querySelector(".topbar");
  const main = document.querySelector("main.main");
  if (!(topbar instanceof HTMLElement) || !(main instanceof HTMLElement)) return;
  apply(main.getBoundingClientRect(), topbar.getBoundingClientRect());
}

function closeSheetInfoOverlay() {
  const root = document.getElementById("sheetInfoRoot");
  if (!root) return;
  root.hidden = true;
  root.setAttribute("aria-hidden", "true");
  document.body.classList.remove("is-sheet-info-open");
  syncAppPickerBackdrop();
  /** @type {any} */ (globalThis).btcaSyncPolezScrollBtns?.();
}

/** Фокус на прокручиваемое окно (Инфо / Описание / О проекте) — стрелки ↑↓ крутят содержимое. */
function focusOverlayForKeyboardScroll(/** @type {HTMLElement|null|undefined} */ el) {
  if (!(el instanceof HTMLElement)) return;
  if (!el.hasAttribute("tabindex")) el.tabIndex = -1;
  const ae = document.activeElement;
  if (ae instanceof HTMLElement && ae !== el && ae.closest?.(".sheet-toolbar-info")) {
    ae.blur();
  }
  try {
    el.focus({ preventScroll: true });
  } catch {
    /* ignore */
  }
}

function openSheetInfoOverlay(/** @type {string} */ key) {
  const root = document.getElementById("sheetInfoRoot");
  const titleEl = document.getElementById("sheetInfoTitle");
  const bodyEl = document.getElementById("sheetInfoBody");
  const panel = /** @type {HTMLElement|null} */ (document.querySelector("#sheetInfoRoot .sheet-info-panel"));
  if (!root || !titleEl || !bodyEl) return;
  /* Как на всех листах: Инфо закрывает открытое Меню / listbox полей. */
  closeAppMainMenuFromDom();
  closeAllFieldPickerMenusFromDom();
  closeNativeDatePickerBackdropsFromDom();
  const entry = sheetInfoByKey && sheetInfoByKey[key] ? sheetInfoByKey[key] : null;
  titleEl.textContent = String(entry?.title || "Инфо");
  bodyEl.innerHTML = formatSheetInfoBodyHtml(String(entry?.body || "В разработке..."));
  root.hidden = false;
  root.setAttribute("aria-hidden", "false");
  document.body.classList.add("is-sheet-info-open");
  if (panel) panel.scrollTop = 0;
  bodyEl.scrollTop = 0;
  syncAppPickerBackdrop();
  /** @type {any} */ (globalThis).btcaSyncPolezScrollBtns?.();
  syncSheetInfoOverlayLayout();
  focusOverlayForKeyboardScroll(panel);
  requestAnimationFrame(() => {
    if (panel) panel.scrollTop = 0;
    bodyEl.scrollTop = 0;
    syncSheetInfoOverlayLayout();
    focusOverlayForKeyboardScroll(panel);
  });
}

async function wireSheetInfo() {
  try {
    const res = await fetch("./data/sheetInfo.json");
    if (res.ok) {
      const json = await res.json();
      if (json && typeof json === "object") sheetInfoByKey = /** @type {any} */ (json);
    }
  } catch {
    sheetInfoByKey = null;
  }

  let infoUrl = null;
  try {
    infoUrl = await window.bisa.getSharedAssetUrl("assets/branding/info.png");
  } catch {
    infoUrl = null;
  }
  for (const img of document.querySelectorAll(".sheet-toolbar-info img[data-btca-rel]")) {
    if (!(img instanceof HTMLImageElement)) continue;
    if (infoUrl) img.src = infoUrl;
    else {
      try {
        img.src = new URL("./assets/branding/info.png", window.location.href).href;
      } catch {
        img.src = "assets/branding/info.png";
      }
    }
  }

  for (const btn of document.querySelectorAll("[data-sheet-info]")) {
    btn.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      const key = /** @type {HTMLElement} */ (btn).getAttribute("data-sheet-info") || "";
      if (!key) return;
      openSheetInfoOverlay(key);
    });
  }

  document.getElementById("sheetInfoBackdrop")?.addEventListener("click", () => closeSheetInfoOverlay());
  document.querySelector("#sheetInfoRoot .sheet-info-panel")?.addEventListener("click", () => {
    closeSheetInfoOverlay();
  });
  document.getElementById("sheetInfoRoot")?.addEventListener("click", (e) => {
    const t = e.target;
    if (t instanceof Element && t.closest(".sheet-info-panel")) return;
    if (t instanceof Element && t.id === "sheetInfoBackdrop") return;
    closeSheetInfoOverlay();
  });
  window.addEventListener("resize", () => syncSheetInfoOverlayLayout(), { passive: true });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const root = document.getElementById("sheetInfoRoot");
    if (root && !root.hidden) closeSheetInfoOverlay();
  });
}

const DEVICE_NOT_BOUND_MSG = "Запуск приложения на этом устройстве не возможен!";
const LICENSE_NETWORK_MSG =
  "Нет связи с сервером лицензий. Проверьте интернет и откройте приложение снова.";

function showLicenseGate(/** @type {"checking"|"blocked"} */ phase, message) {
  const root = document.getElementById("licenseGateRoot");
  const titleEl = document.getElementById("licenseGateTitle");
  const msgEl = document.getElementById("licenseGateMessage");
  if (!root) return;
  const raw = String(message || DEVICE_NOT_BOUND_MSG);
  const inactive = /подписка не активна/i.test(raw);
  const network = /нет связи|интернет|сервер лицензий/i.test(raw);
  if (titleEl) {
    titleEl.textContent =
      phase === "checking"
        ? "Проверка лицензии"
        : inactive
          ? "Подписка не активна"
          : network
            ? "Нет связи"
            : "Устройство не авторизовано";
  }
  if (msgEl) {
    if (phase === "checking") {
      msgEl.textContent = "Проверка лицензии…";
      msgEl.classList.remove("license-gate__message--danger");
    } else if (inactive || network) {
      msgEl.textContent = raw || (network ? LICENSE_NETWORK_MSG : DEVICE_NOT_BOUND_MSG);
      msgEl.classList.add("license-gate__message--danger");
    } else {
      msgEl.textContent = DEVICE_NOT_BOUND_MSG;
      msgEl.classList.add("license-gate__message--danger");
    }
  }
  root.classList.toggle("is-checking", phase === "checking");
  root.hidden = false;
  root.setAttribute("aria-hidden", "false");
  document.body.classList.toggle("is-license-blocked", phase === "blocked");
}

function hideLicenseGate() {
  const root = document.getElementById("licenseGateRoot");
  if (!root) return;
  root.hidden = true;
  root.setAttribute("aria-hidden", "true");
  root.classList.remove("is-checking");
  document.body.classList.remove("is-license-blocked");
}

/**
 * Холодный старт: сеть обязательна (как Android). Без сети / без привязки — блок.
 * Результат уже посчитан в main под splash — без вспышки «checking»/unauthorized.
 * @param {{ forceRefresh?: boolean }} [opts]
 * @returns {Promise<boolean>}
 */
async function runLicenseBootGate(opts = {}) {
  const forceRefresh = Boolean(opts && opts.forceRefresh);
  /** @type {any} */
  let result = null;
  if (!forceRefresh) {
    try {
      result = await /** @type {any} */ (window.bisa).getLicenseBootResult?.();
    } catch {
      result = null;
    }
  }
  if (!result || forceRefresh) {
    if (forceRefresh || !result) {
      showLicenseGate("checking", "Проверка лицензии…");
    }
    try {
      result = await /** @type {any} */ (window.bisa).verifyDeviceSession?.();
    } catch {
      result = null;
    }
  }
  if (result && result.skipped) {
    hideLicenseGate();
    return true;
  }
  if (
    result &&
    result.bound &&
    result.subscription_active &&
    String(result.session_token || "").trim()
  ) {
    hideLicenseGate();
    return true;
  }
  const msg =
    (result && typeof result.message === "string" && result.message.trim()) || DEVICE_NOT_BOUND_MSG;
  showLicenseGate("blocked", msg);
  return false;
}

async function signalRendererBootReady() {
  try {
    await /** @type {any} */ (window.bisa).signalRendererBootReady?.();
  } catch {
    /* ignore */
  }
}

async function init() {
  const licenseOk = await runLicenseBootGate();
  if (!licenseOk) {
    await signalRendererBootReady();
    return;
  }

  try {
    const releaseInstallFresh =
      typeof window.bisa?.takeReleaseInstallFresh === "function"
        ? await window.bisa.takeReleaseInstallFresh()
        : false;
    if (releaseInstallFresh) {
      try {
        localStorage.removeItem(UI_STATE_STORAGE_KEY);
        localStorage.removeItem(ZOOM_STORAGE_KEY);
      } catch {
        /* ignore */
      }
    }

    /** @type {unknown} */
    let parsed = null;
    try {
      const raw = localStorage.getItem(UI_STATE_STORAGE_KEY);
      parsed = raw ? JSON.parse(raw) : null;
    } catch {
      parsed = null;
    }
    const persistedV =
      parsed && typeof parsed === "object" ? /** @type {{ v?: unknown }} */ (parsed).v : null;
    const hasPersisted = !releaseInstallFresh && (persistedV === 1 || persistedV === 2);
    const releaseDefaults =
      !hasPersisted &&
        typeof window.BTCA_RELEASE_UI_DEFAULTS === "object" &&
        window.BTCA_RELEASE_UI_DEFAULTS
        ? window.BTCA_RELEASE_UI_DEFAULTS
        : null;
    const initialScreen = normalizePersistedScreen(
      hasPersisted
        ? /** @type {{ screen?: unknown }} */ (parsed).screen
        : typeof releaseDefaults?.screen === "string"
          ? releaseDefaults.screen
          : "level2",
    );
    currentTrainingScreen = initialScreen === "about" ? "about" : "level2";
    lastTrainingLevelKey = "level2";

    wireNav();
    wireExerciseAssetsReadyFromMain();
    await restoreZoomFactor();
    await restoreWindowWidthLabel();
    await wireBrandingLogo();
    await wireMeta();
    await syncMainMenuUpdateAvailableFlag(false);
    wireLevel2Tabs();
    await Promise.all([wireBazaScrollBtns()]);
    buildResultsTable();
    await wireBrandingBazaIcons();
    wireFormaNote();
    wireBazaNoteViewer();
    wireStrikesColumnKeyboard();
    wireExercisePicker();
    await buildExerciseSelect();
    wireFormInputs();
    wireBazaPeriodDates();
    wireBazaSheetMenu();
    wireNoCopySelection();

    await Promise.all([wireNavPane(NAV_PANE_IDS_DEFAULT), wireBazaPane(), wirePolezPane()]);

    wireAboutProjectOverlay();
    void wireSheetInfo();

    if (!hasPersisted) {
      if (releaseDefaults?.v === 2 && releaseDefaults.levels && typeof releaseDefaults.levels === "object") {
        await applyPersistedSession(releaseDefaults);
      } else {
        resetTrainingUi();
      }
    } else await applyPersistedSession(parsed);

    void hydrateFormaNote();

    // Индикатор наполненности БД под картинкой baza на «Форме»
    void updateFormaDbFillIndicator();
    void updateBazaHeaderDbIndicator();

    showScreen(initialScreen);
    scheduleExerciseFilterWidthSync();

    for (const id of ["navCardsScroll", "polezCardsScroll"]) {
      document.getElementById(id)?.addEventListener("scroll", schedulePersistUiState, { passive: true });
    }
    window.addEventListener("beforeunload", flushPersistUiState);
    window.addEventListener("pagehide", flushPersistUiState);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flushPersistUiState();
      else if (document.visibilityState === "visible") syncAppShellHeightAfterRestore();
    });
    syncAppShellHeightAfterRestore();
    if (typeof window.bisa?.onWindowRestored === "function") {
      window.bisa.onWindowRestored(() => syncAppShellHeightAfterRestore());
    }
  } finally {
    await signalRendererBootReady();
  }
}

/** Высота оболочки = реальный innerHeight (после minimize/restore Chromium может держать старый layout). */
function syncAppShellHeightAfterRestore() {
  const apply = () => {
    const h = Math.max(1, Math.round(window.innerHeight || 0));
    document.documentElement.style.setProperty("--app-shell-h", `${h}px`);
    window.dispatchEvent(new Event("resize"));
  };
  apply();
  requestAnimationFrame(() => {
    apply();
    requestAnimationFrame(apply);
  });
}

init();
