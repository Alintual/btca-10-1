/**
 * Меню «База» десктопа: экспорт/импорт/удаление/скриншот — как в мобильном приложении.
 * Файлы — папка «BTCA 10.1» на Рабочем столе.
 */
(function bazaDesktopModule(global) {
  const BAZA_FOREIGN_DATA = "__foreign_data__";
  const BAZA_EXERCISE_ALL = "all";

  /** @type {import("./app.js")} */
  const deps = {
    getDbLevelKey: () => "level2",
    getAppTrainingLevel: () => 2,
    onAfterDbChange: () => { },
    runBazaScreenshotExport: async () => ({ ok: false }),
    schedulePersistUiState: () => { },
    syncAppPickerBackdrop: () => { },
    closeAppMainMenu: () => { },
    closeExercisePickerMenus: () => { },
  };

  /** @type {"own"|"foreign"} */
  let dataSource = "own";
  let importLabelId = "";
  let foreignDbAvailable = false;
  let fileIdentifier = "";
  /** @type {{ empty?: boolean, filledRows?: number, maxRows?: number, ownTotalRows?: number, foreignTotalRows?: number }|null} */
  let combinedStats = null;

  let deleteSubOpen = false;
  let importSubOpen = false;
  let bazaShowAllMode = false;
  let resultTimer = null;
  /** Блокирует повторное подтверждение (Enter / Ctrl+Enter) и закрытие во время операции. */
  let bazaDialogBusy = false;

  const BAZA_FOLDER_DEST_ACC = "папку BTCA 10.1 на Рабочем столе";
  const BAZA_FOLDER_DEST_GEN = "папки BTCA 10.1 на Рабочем столе";
  const TEXT_SCREENSHOT_FIRST =
    `Придумайте свой персональный идентификатор для файлов и далее Подтвердите запись скриншота в ${BAZA_FOLDER_DEST_ACC}`;
  const TEXT_SCREENSHOT_CONFIRM = `Подтвердите запись скриншота в ${BAZA_FOLDER_DEST_ACC}.`;
  const TEXT_DELETE_FOREIGN = "Подтвердите удаление всех импортированных данных";
  const TEXT_OVERWRITE_CONFIRM =
    "Подтвердите загрузку резервной копии Вашей Базы данных. Все текущие данные будут удалены!";
  const TEXT_OVERWRITE_FIRST =
    "Введите свой персональный идентификатор для файлов и далее Подтвердите загрузку резервной копии Вашей Базы данных. Все текущие данные будут удалены!";
  const IDENTIFIER_INPUT_PLACEHOLDER = "Идентификатор анг...";
  const IDENTIFIER_MAX_LEN = 32;
  const IDENTIFIER_ALLOWED_RE = /^[A-Za-z0-9_-]+$/;
  const IDENTIFIER_ERROR_ALLOWED =
    "Разрешены только латинские буквы A–Z, цифры 0–9, дефис (-) и подчёркивание (_).";
  /** Очистка идентификаторов при запуске (только для отладки). */
  const BAZA_DEV_CLEAR_IDENTIFIERS_ON_START = false;

  /**
   * @param {string} raw
   * @returns {{ ok: true, value: string } | { ok: false, error: string }}
   */
  function validateIdentifierInput(raw) {
    const trimmed = String(raw ?? "").trim();
    if (!trimmed) {
      return { ok: false, error: "Введите идентификатор." };
    }
    if (trimmed.length > IDENTIFIER_MAX_LEN) {
      return { ok: false, error: `Не более ${IDENTIFIER_MAX_LEN} символов.` };
    }
    if (!IDENTIFIER_ALLOWED_RE.test(trimmed)) {
      return { ok: false, error: IDENTIFIER_ERROR_ALLOWED };
    }
    return { ok: true, value: trimmed };
  }

  function normalizeStoredId(raw) {
    const v = validateIdentifierInput(raw);
    return v.ok ? v.value : "";
  }

  function sanitizeId(raw) {
    return normalizeStoredId(raw);
  }

  function buildSystemId(userId, levelNum) {
    const u = normalizeStoredId(userId);
    if (!u) return "";
    return `${u}${levelNum}8.1`;
  }

  function isLevel2() {
    return deps.getAppTrainingLevel() === 2;
  }

  function getDataSource() {
    return dataSource;
  }

  function getImportLabelId() {
    return importLabelId;
  }

  /**
   * @param {string} selValue
   */
  function resolveQuery(selValue) {
    const ex = String(selValue ?? "");
    if (ex === BAZA_FOREIGN_DATA) {
      return { source: "foreign", exerciseForQuery: BAZA_EXERCISE_ALL, isForeignPicker: true };
    }
    let src = dataSource;
    if (!isLevel2()) src = "own";
    if (ex === BAZA_EXERCISE_ALL && src === "foreign") {
      return { source: "foreign", exerciseForQuery: BAZA_EXERCISE_ALL, isForeignPicker: false };
    }
    if (src === "foreign" && ex !== BAZA_EXERCISE_ALL) {
      return { source: "foreign", exerciseForQuery: ex, isForeignPicker: false };
    }
    return { source: "own", exerciseForQuery: ex, isForeignPicker: false };
  }

  async function refreshForeignState() {
    if (!isLevel2()) {
      foreignDbAvailable = false;
      importLabelId = "";
      dataSource = "own";
      return;
    }
    try {
      foreignDbAvailable = Boolean(await window.bisa.dbHasForeignDatabase(deps.getDbLevelKey()));
    } catch {
      foreignDbAvailable = false;
    }
    if (!foreignDbAvailable) {
      importLabelId = "";
      if (dataSource === "foreign") dataSource = "own";
      return;
    }
    try {
      const r = await window.bisa.dbLoadBazaImportIdentifier(deps.getDbLevelKey());
      importLabelId = sanitizeId(r?.value ?? "");
    } catch {
      importLabelId = "";
    }
  }

  async function loadFileIdentifier() {
    try {
      const r = await window.bisa.dbLoadBazaFileIdentifier(deps.getDbLevelKey());
      fileIdentifier = sanitizeId(r?.value ?? "");
    } catch {
      fileIdentifier = "";
    }
  }

  /**
   * @param {string} id
   * @returns {Promise<{ ok: boolean }>}
   */
  async function persistFileIdentifier(id) {
    const saved = await window.bisa.dbSaveBazaFileIdentifier(deps.getDbLevelKey(), id);
    if (!saved?.ok) return { ok: false };
    fileIdentifier = id;
    return { ok: true };
  }

  function screenshotExportErrorMessage(/** @type {string|undefined} */ code) {
    if (code === "need_exercise") {
      return "Выберите упражнение (не «Все») и повторите.";
    }
    if (code === "missing_capture") {
      return "Не удалось сформировать изображение.";
    }
    return `Не удалось сохранить скриншот в ${BAZA_FOLDER_DEST_ACC}.`;
  }

  async function refreshCombinedStats() {
    try {
      combinedStats = await window.bisa.dbBazaCombinedStats(deps.getDbLevelKey());
    } catch {
      combinedStats = null;
    }
    return combinedStats;
  }

  function importOptionLabel() {
    return importLabelId ? `Импорт - ${importLabelId}` : "Импорт";
  }

  /**
   * @param {HTMLSelectElement} sel
   * @param {{
   *   ownKeys: string[],
   *   foreignKeys: string[],
   *   selectedKey?: string,
   *   selectedSource?: "own"|"foreign",
   *   appendForeignOptions?: (label: string, keys: string[]) => void,
   *   buildStandard: () => Promise<void>
   * }} opts
   */
  async function enhanceExerciseSelect(sel, opts) {
    if (!isLevel2()) {
      await opts.buildStandard();
      return;
    }

    const ownKeys = opts.ownKeys ?? [];
    const foreignKeys = opts.foreignKeys ?? [];
    const ownEmpty = ownKeys.length === 0;
    const prefer = String(opts.selectedKey ?? "");
    const preferSource = opts.selectedSource === "foreign" ? "foreign" : "own";

    await opts.buildStandard();

    if (foreignDbAvailable && typeof opts.appendForeignOptions === "function") {
      opts.appendForeignOptions(importOptionLabel(), foreignKeys);
    }

    let next = prefer;
    let nextSource = preferSource;
    if (next === BAZA_FOREIGN_DATA || (next === BAZA_EXERCISE_ALL && nextSource === "foreign")) {
      next = BAZA_FOREIGN_DATA;
      nextSource = "foreign";
    }
    if (nextSource === "foreign" && !foreignDbAvailable) {
      nextSource = "own";
      next = ownEmpty ? "" : BAZA_EXERCISE_ALL;
    }
    if (ownEmpty && foreignDbAvailable && (!next || (next === BAZA_EXERCISE_ALL && nextSource !== "foreign"))) {
      next = BAZA_FOREIGN_DATA;
      nextSource = "foreign";
      dataSource = "foreign";
    }
    const candidates = [...sel.options].filter((o) => o.value === next && !o.disabled);
    const preferredOpt =
      candidates.find((o) => (o.dataset.bazaSource ?? "own") === nextSource) ?? candidates[0] ?? null;
    if (preferredOpt) {
      sel.selectedIndex = preferredOpt.index;
    } else {
      const first = [...sel.options].find((o) => !o.disabled);
      if (first) sel.selectedIndex = first.index;
    }

    const selectedSource = sel.selectedOptions?.[0]?.dataset?.bazaSource;
    if (selectedSource === "foreign") dataSource = "foreign";
    else if (sel.value !== BAZA_FOREIGN_DATA) dataSource = "own";
  }

  /**
   * @param {string} selValue
   * @param {{ preserveShowAll?: boolean }} [opts]
   */
  function onExerciseSelectChange(selValue, opts) {
    if (!opts?.preserveShowAll) setShowAllMode(false);
    const v = String(selValue ?? "");
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
    const opt = sel?.selectedOptions?.[0];
    if (opt?.dataset?.bazaSource === "foreign" || opt?.dataset?.bazaForeign === "1") {
      dataSource = "foreign";
      return;
    }
    if (v === BAZA_FOREIGN_DATA) {
      dataSource = "foreign";
      return;
    }
    if (v === BAZA_EXERCISE_ALL) {
      dataSource = opt?.dataset?.bazaSource === "foreign" ? "foreign" : "own";
      return;
    }
    dataSource = "own";
  }

  function showBazaResult(message, /** @type {"ok"|"err"} */ kind) {
    const dlg = document.getElementById("bazaResultDialog");
    const msg = document.getElementById("bazaResultMessage");
    if (!dlg || !msg) return;
    msg.textContent = message;
    msg.classList.toggle("baza-confirm-message--err", kind === "err");
    openOverlay("bazaResultDialog");
    if (resultTimer) clearTimeout(resultTimer);
    resultTimer = setTimeout(() => closeOverlay("bazaResultDialog"), 3000);
  }

  function openOverlay(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add("is-open");
    el.setAttribute("aria-hidden", "false");
    document.body.classList.add("is-baza-dialog-open");
  }

  const BAZA_OVERLAY_IDS = [
    "bazaIdentifierDialog",
    "bazaConfirmDialog",
    "bazaResultDialog",
    "bazaExportChoiceDialog",
    "bazaExportFilterDialog",
    "bazaNoteViewer",
  ];
  let exportUserId = "";

  function isAnyBazaOverlayOpen() {
    return BAZA_OVERLAY_IDS.some((id) => document.getElementById(id)?.classList.contains("is-open"));
  }

  function hideIdentifierError(/** @type {HTMLElement|null} */ el) {
    if (!el) return;
    el.textContent = "";
    el.hidden = true;
  }

  function showIdentifierError(/** @type {HTMLElement|null} */ el, /** @type {string} */ message) {
    if (!el) return;
    el.textContent = message;
    el.hidden = false;
  }

  function clearIdentifierFieldErrors() {
    hideIdentifierError(document.getElementById("bazaIdentifierInputError"));
    hideIdentifierError(document.getElementById("bazaConfirmInputError"));
  }

  function closeAllBazaOverlays() {
    if (resultTimer) {
      clearTimeout(resultTimer);
      resultTimer = null;
    }
    clearIdentifierFieldErrors();
    for (const id of BAZA_OVERLAY_IDS) closeOverlay(id);
  }

  function closeOverlay(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove("is-open");
    el.setAttribute("aria-hidden", "true");
    if (!document.querySelector(".baza-confirm-overlay.is-open")) {
      document.body.classList.remove("is-baza-dialog-open");
    }
  }

  /** @param {PointerEvent} ev */
  function onBazaOverlayOutsidePointerDown(ev) {
    if (bazaDialogBusy) return;
    if (!isAnyBazaOverlayOpen()) return;
    const t = ev.target;
    if (t instanceof Element && (t.closest(".baza-confirm-panel") || t.closest(".baza-note-viewer-panel"))) return;
    closeAllBazaOverlays();
  }

  async function resolveBtcaImg(/** @type {HTMLImageElement} */ img) {
    const rel = String(img.dataset.btcaRel ?? "").trim();
    if (!rel) return;
    try {
      const u = await window.bisa.getSharedAssetUrl(rel);
      if (u) img.src = u;
    } catch {
      /* ignore */
    }
    if (!img.src) img.src = rel;
  }

  async function resolveConfirmDialogAssets() {
    const imgs = document.querySelectorAll(
      "#bazaConfirmDialog img[data-btca-rel], #bazaIdentifierDialog img[data-btca-rel], #bazaExportChoiceDialog img[data-btca-rel], #bazaExportFilterDialog img[data-btca-rel]",
    );
    await Promise.all([...imgs].map((n) => (n instanceof HTMLImageElement ? resolveBtcaImg(n) : null)));
  }

  function setConfirmOkIcon(/** @type {"gal"|"del"} */ kind) {
    const okBtn = document.getElementById("bazaConfirmOk");
    const okImg = /** @type {HTMLImageElement|null} */ (document.getElementById("bazaConfirmOkImg"));
    if (!okImg) return;
    okBtn?.classList.toggle("baza-confirm-icon-btn--del", kind === "del");
    const rel = kind === "del" ? "assets/branding/del.png" : "assets/branding/gal.png";
    okImg.dataset.btcaRel = rel;
    void resolveBtcaImg(okImg);
  }

  /**
   * @param {{ input?: HTMLInputElement|null, inputRow?: HTMLElement|null, okBtn?: HTMLButtonElement|null, forceEnabled?: boolean }} opts
   */
  function syncConfirmOkState(opts = {}) {
    const input = opts.input ?? null;
    const inputRow = opts.inputRow ?? null;
    const okBtn = opts.okBtn ?? null;
    if (!(okBtn instanceof HTMLButtonElement)) return;
    if (opts.forceEnabled) {
      okBtn.disabled = false;
      return;
    }
    const rowVisible = inputRow instanceof HTMLElement && !inputRow.hidden;
    if (!rowVisible) {
      okBtn.disabled = false;
      return;
    }
    okBtn.disabled = String(input?.value ?? "").length === 0;
  }

  function setIdentifierDialogControlsEnabled(enabled) {
    const dlg = document.getElementById("bazaIdentifierDialog");
    const mode = String(dlg?.dataset.mode ?? "");
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaIdentifierInput"));
    const row = document.getElementById("bazaIdentifierInputRow");
    const okBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaIdentifierConfirm"));
    const cancelBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaIdentifierCancel"));
    if (!enabled) {
      if (input && mode !== "import") input.disabled = true;
      if (okBtn) okBtn.disabled = true;
      if (cancelBtn) cancelBtn.disabled = true;
      return;
    }
    if (input) input.disabled = mode === "import";
    if (cancelBtn) cancelBtn.disabled = false;
    syncConfirmOkState({
      input,
      inputRow: row,
      okBtn,
      forceEnabled: mode === "import" || Boolean(fileIdentifier),
    });
  }

  function currentBazaExportFilters() {
    const from = String(/** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodFrom"))?.value ?? "").trim();
    const to = String(/** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodTo"))?.value ?? "").trim();
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
    const exerciseRaw = String(sel?.value ?? "all").trim() || "all";
    const exercise = exerciseRaw === BAZA_FOREIGN_DATA ? "all" : exerciseRaw;
    const taskText = String(document.getElementById("bazaTaskBtn")?.textContent ?? "Все").trim();
    const task = !taskText || taskText === "Все" || taskText === "---" ? "all" : taskText;
    const exerciseFace = String(document.getElementById("bazaExerciseBtn")?.textContent ?? "").trim();
    const exerciseLabel = exercise === "all" ? "Все" : exerciseFace || exercise;
    return {
      periodFrom: from,
      periodTo: to,
      exercise,
      task,
      exerciseLabel,
      taskLabel: task === "all" ? "Все" : task,
    };
  }

  function buildExportFilterConfirmMessage(opts) {
    const fromLabel = formatBazaIsoAsDdMmYyyy(opts.periodFrom) || String(opts.periodFrom || "").trim() || "—";
    const toLabel = formatBazaIsoAsDdMmYyyy(opts.periodTo) || String(opts.periodTo || "").trim() || "—";
    const exerciseLabel = String(opts.exerciseLabel || opts.exercise || "Все").trim() || "Все";
    const taskLabel = String(opts.taskLabel || opts.task || "Все").trim() || "Все";
    return (
      "Подтвердите экспорт данных по фильтрам:\n" +
      "Период - от " +
      fromLabel +
      " и до " +
      toLabel +
      ",\n" +
      "Упражнение - " +
      exerciseLabel +
      ",\n" +
      "Задача - " +
      taskLabel +
      "."
    );
  }

  function openExportChoice(id) {
    exportUserId = String(id || "").trim();
    void resolveConfirmDialogAssets();
    openOverlay("bazaExportChoiceDialog");
  }

  function openExportFilterConfirm() {
    const msg = document.getElementById("bazaExportFilterMessage");
    if (msg) msg.textContent = buildExportFilterConfirmMessage(currentBazaExportFilters());
    closeOverlay("bazaExportChoiceDialog");
    void resolveConfirmDialogAssets();
    openOverlay("bazaExportFilterDialog");
  }

  async function runBazaExport(/** @type {"all"|"limit"} */ scope) {
    if (bazaDialogBusy) return;
    const id = exportUserId || fileIdentifier;
    const v = validateIdentifierInput(id);
    if (!v.ok) {
      showBazaResult(v.error, "err");
      return;
    }
    bazaDialogBusy = true;
    closeOverlay("bazaExportChoiceDialog");
    closeOverlay("bazaExportFilterDialog");
    try {
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const filters = scope === "limit" ? currentBazaExportFilters() : undefined;
      const r = await window.bisa.dbBazaExport(deps.getDbLevelKey(), v.value, { scope, filters });
      if (!r?.ok) {
        if (r?.error !== "cancelled") showBazaResult("Сбой экспорта. Повторите позже.", "err");
        return;
      }
      await refreshCombinedStats();
      deps.onAfterDbChange();
      applyMenuVisibility();
      showBazaResult("Успех!", "ok");
    } finally {
      bazaDialogBusy = false;
    }
  }

  function openIdentifierDialog(/** @type {"export"|"import"|"overwrite"} */ mode) {
    if (mode === "export" && fileIdentifier) {
      openExportChoice(fileIdentifier);
      return;
    }
    const title = document.getElementById("bazaIdentifierDialogTitle");
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaIdentifierInput"));
    const row = document.getElementById("bazaIdentifierInputRow");
    const hasId = Boolean(fileIdentifier);
    if (title) {
      if (mode === "export") {
        title.textContent = hasId
          ? `Подтвердите экспорт копии Базы данных в ${BAZA_FOLDER_DEST_ACC}`
          : `Придумайте свой персональный идентификатор для файлов и далее Подтвердите экспорт копии Базы данных в ${BAZA_FOLDER_DEST_ACC}`;
      } else if (mode === "overwrite") {
        title.textContent = hasId ? TEXT_OVERWRITE_CONFIRM : TEXT_OVERWRITE_FIRST;
      } else {
        title.textContent = `Подтвердите импорт копии Базы данных из ${BAZA_FOLDER_DEST_GEN}`;
      }
    }
    if (row) row.hidden = mode === "import" || hasId;
    clearIdentifierFieldErrors();
    if (input) {
      input.value = fileIdentifier || "";
      input.disabled = mode === "import";
      input.placeholder = IDENTIFIER_INPUT_PLACEHOLDER;
    }
    const dlg = document.getElementById("bazaIdentifierDialog");
    const okBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaIdentifierConfirm"));
    if (dlg) dlg.dataset.mode = mode;
    syncConfirmOkState({
      input,
      inputRow: row,
      okBtn,
      forceEnabled: mode === "import" || hasId,
    });
    openOverlay("bazaIdentifierDialog");
    if (mode !== "import" && !hasId && input) input.focus({ preventScroll: true });
  }

  function openScreenshotConfirm() {
    const dlg = document.getElementById("bazaConfirmDialog");
    const msg = document.getElementById("bazaConfirmMessage");
    const row = document.getElementById("bazaConfirmInputRow");
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaConfirmInput"));
    const hasId = Boolean(fileIdentifier);
    if (dlg) {
      dlg.dataset.mode = "screenshot";
      dlg.dataset.target = "";
    }
    if (msg) msg.textContent = hasId ? TEXT_SCREENSHOT_CONFIRM : TEXT_SCREENSHOT_FIRST;
    if (row) row.hidden = hasId;
    clearIdentifierFieldErrors();
    if (input) {
      input.value = fileIdentifier || "";
      input.disabled = false;
      input.placeholder = IDENTIFIER_INPUT_PLACEHOLDER;
    }
    setConfirmOkIcon("gal");
    const okBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaConfirmOk"));
    syncConfirmOkState({
      input,
      inputRow: row,
      okBtn,
      forceEnabled: hasId,
    });
    openOverlay("bazaConfirmDialog");
    if (!hasId && input) input.focus({ preventScroll: true });
  }

  function openOverwriteConfirm() {
    openIdentifierDialog("overwrite");
  }

  function formatBazaIsoAsDdMmYyyy(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? "").trim());
    if (!m) return String(iso ?? "").trim();
    return `${m[3]}-${m[2]}-${m[1]}`;
  }

  function parseBazaYmd(s) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s ?? "").trim());
    if (!m) return null;
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function countInclusivePeriodDays(fromIso, toIso) {
    let from = String(fromIso ?? "").trim();
    let to = String(toIso ?? "").trim();
    const today = localDateIso();
    if (!from && !to) return 1;
    if (!from) from = to || today;
    if (!to) to = from || today;
    if (from > to) [from, to] = [to, from];
    const d0 = parseBazaYmd(from);
    const d1 = parseBazaYmd(to);
    if (!d0 || !d1) return 1;
    return Math.max(1, Math.floor((d1.getTime() - d0.getTime()) / 86400000) + 1);
  }

  function readDeleteConfirmFilters() {
    const fromInp = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodFrom"));
    const toInp = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodTo"));
    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
    const bazaState = /** @type {any} */ (global).btcaGetBazaState?.();
    let task = "all";
    if (isLevel2() && bazaState && String(bazaState.taskKey ?? "all") !== "all") {
      task = String(bazaState.taskKey);
    }
    const exRaw = String(sel?.value ?? "all");
    const exercise =
      exRaw === BAZA_FOREIGN_DATA || exRaw === BAZA_EXERCISE_ALL ? "all" : exRaw;
    let exerciseLabel = "Все";
    if (exercise !== "all" && sel instanceof HTMLSelectElement) {
      exerciseLabel = String(sel.selectedOptions?.[0]?.textContent ?? "").trim() || exercise;
    }
    return {
      from: String(fromInp?.value ?? "").trim(),
      to: String(toInp?.value ?? "").trim(),
      exercise,
      exerciseLabel,
      task: isLevel2() ? task : "all",
    };
  }

  function buildDeleteConfirmMessage(/** @type {"own"|"foreign"} */ target) {
    if (target === "foreign") return TEXT_DELETE_FOREIGN;
    const f = readDeleteConfirmFilters();
    const fromLabel = formatBazaIsoAsDdMmYyyy(f.from) || f.from;
    const toLabel = formatBazaIsoAsDdMmYyyy(f.to) || f.to;
    const days = countInclusivePeriodDays(f.from, f.to);
    const level = isLevel2();
    const exercisePart = f.exercise === "all" ? "Все" : f.exerciseLabel;
    if (level) {
      const taskLabel = !f.task || f.task === "all" ? "Все" : f.task;
      return (
        "Подтвердите удаление Текущих данных по фильтрам:\n" +
        `Период - от ${fromLabel} и до ${toLabel},\n` +
        `Упражнение - ${exercisePart},\n` +
        `Задача - ${taskLabel}.`
      );
    }
    return `Подтвердите удаление данных: Период - от ${fromLabel} до ${toLabel} [${days}], Упражнение - ${exercisePart}`;
  }

  function openDeleteConfirm(/** @type {"own"|"foreign"} */ target) {
    const dlg = document.getElementById("bazaConfirmDialog");
    const msg = document.getElementById("bazaConfirmMessage");
    const row = document.getElementById("bazaConfirmInputRow");
    if (dlg) {
      dlg.dataset.mode = "delete";
      dlg.dataset.target = target;
    }
    if (msg) {
      msg.textContent = buildDeleteConfirmMessage(target);
      msg.classList.toggle("baza-confirm-message--pre", target === "own" && isLevel2());
    }
    if (row) row.hidden = true;
    setConfirmOkIcon("del");
    syncConfirmOkState({
      inputRow: row,
      okBtn: /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaConfirmOk")),
      forceEnabled: true,
    });
    openOverlay("bazaConfirmDialog");
  }

  async function confirmOverwrite(/** @type {string} */ ownId) {
    const r = await window.bisa.dbBazaOverwriteOwn(deps.getDbLevelKey(), ownId);
    if (!r?.ok) {
      if (r?.error !== "cancelled") {
        if (r?.error === "not_own_backup") {
          showBazaResult("Файл не является вашей резервной копией", "err");
        } else if (r?.error === "wrong_version") {
          showBazaResult("Импорт БД другой версии НЕ ВОЗМОЖЕН.", "err");
        } else if (r?.error === "wrong_level") {
          showBazaResult("Файл не подходит к этому уровню.", "err");
        } else {
          showBazaResult("Ошибка импорта", "err");
        }
      }
      return;
    }
    dataSource = "own";
    setShowAllMode(false);
    const today = localDateIso();
    const from = String(r.minDate ?? today).trim() || today;
    const to = String(r.maxDate ?? today).trim() || today;
    await refreshCombinedStats();
    deps.onAfterDbChange();
    await /** @type {any} */ (global).btcaRefreshBaza?.();
    /** @type {any} */ (global).btcaApplyBazaState?.({
      exerciseValue: BAZA_EXERCISE_ALL,
      dataSource: "own",
      taskKey: "all",
      periodFrom: from,
      periodTo: to,
      showAll: false,
    });
    await /** @type {any} */ (global).btcaRefreshBaza?.();
    deps.schedulePersistUiState();
    showBazaResult("Успех!", "ok");
  }

  function isShowAllMode() {
    return bazaShowAllMode;
  }

  function setShowAllMode(on) {
    bazaShowAllMode = Boolean(on);
  }

  async function combinedDbDateRange() {
    const levelKey = deps.getDbLevelKey();
    const today = localDateIso();
    let minDate = "";
    let maxDate = "";
    const mergeRow = (/** @type {any} */ row) => {
      const d = String(row?.date ?? "").trim();
      if (!d) return;
      if (!minDate || d < minDate) minDate = d;
      if (!maxDate || d > maxDate) maxDate = d;
    };
    try {
      const ownRes = await window.bisa.dbBazaQuery(levelKey, { from: "", to: "", exercise: "all", task: "all" });
      for (const row of ownRes?.rows ?? []) mergeRow(row);
    } catch {
      /* ignore */
    }
    if (isLevel2()) {
      try {
        const hasForeign = await window.bisa.dbHasForeignDatabase(levelKey);
        if (hasForeign) {
          const fRes = await window.bisa.dbBazaQueryWithSource(levelKey, {
            from: "",
            to: "",
            exercise: "all",
            task: "all",
            source: "foreign",
          });
          for (const row of fRes?.rows ?? []) mergeRow(row);
        }
      } catch {
        /* ignore */
      }
    }
    if (!minDate || !maxDate) return { from: today, to: today };
    return { from: minDate, to: maxDate };
  }

  async function applyShowAll() {
    if (!combinedStats || combinedStats.empty) return;
    const range = await combinedDbDateRange();
    setShowAllMode(true);
    dataSource = "own";
    /** @type {any} */ (global).btcaApplyBazaState?.({
      periodFrom: range.from,
      periodTo: range.to,
      exerciseValue: BAZA_EXERCISE_ALL,
      dataSource: "own",
      taskKey: "all",
      showAll: true,
    });
    await /** @type {any} */ (global).btcaRefreshBaza?.();
    deps.schedulePersistUiState();
  }

  function localDateIso() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    return `${yyyy}-${mm}-${dd}`;
  }

  async function confirmIdentifierDialog() {
    if (bazaDialogBusy) return;
    const dlg = document.getElementById("bazaIdentifierDialog");
    const mode = String(dlg?.dataset.mode ?? "");
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaIdentifierInput"));
    const row = document.getElementById("bazaIdentifierInputRow");
    const errEl = document.getElementById("bazaIdentifierInputError");

    if (mode === "import") {
      bazaDialogBusy = true;
      setIdentifierDialogControlsEnabled(false);
      input?.blur();
      closeOverlay("bazaIdentifierDialog");
      clearIdentifierFieldErrors();
      try {
        const r = await window.bisa.dbBazaImport(deps.getDbLevelKey());
        if (!r?.ok) {
          if (r?.error !== "cancelled") {
            if (r?.error === "wrong_version") {
              showBazaResult("Импорт БД другой версии НЕ ВОЗМОЖЕН.", "err");
            } else if (r?.error === "wrong_level") {
              showBazaResult("Файл не подходит к этому уровню.", "err");
            } else showBazaResult("Ошибка импорта", "err");
          }
          return;
        }
        importLabelId = sanitizeId(r.importId ?? "");
        foreignDbAvailable = true;
        dataSource = "foreign";
        const today = localDateIso();
        const from = String(r.minDate ?? today).trim() || today;
        const to = String(r.maxDate ?? today).trim() || today;
        setShowAllMode(false);
        await refreshCombinedStats();
        deps.onAfterDbChange();
        await /** @type {any} */ (global).btcaRefreshBaza?.();
        /** @type {any} */ (global).btcaApplyBazaState?.({
          exerciseValue: BAZA_FOREIGN_DATA,
          dataSource: "foreign",
          taskKey: "all",
          periodFrom: from,
          periodTo: to,
          showAll: false,
        });
        /** @type {any} */ (global).BtcaBazaDesktop?.onExerciseSelectChange?.(BAZA_FOREIGN_DATA);
        await /** @type {any} */ (global).btcaRefreshBaza?.();
        deps.schedulePersistUiState();
        showBazaResult("Успех!", "ok");
      } finally {
        bazaDialogBusy = false;
        setIdentifierDialogControlsEnabled(true);
      }
      return;
    }

    const needInput = row instanceof HTMLElement && !row.hidden;
    let id = fileIdentifier;
    if (needInput) {
      const v = validateIdentifierInput(input?.value ?? "");
      if (!v.ok) {
        showIdentifierError(errEl, v.error);
        return;
      }
      hideIdentifierError(errEl);
      id = v.value;
    } else {
      const v = validateIdentifierInput(fileIdentifier);
      if (!v.ok) {
        showIdentifierError(errEl, v.error);
        return;
      }
      id = v.value;
    }

    bazaDialogBusy = true;
    setIdentifierDialogControlsEnabled(false);
    input?.blur();
    closeOverlay("bazaIdentifierDialog");
    clearIdentifierFieldErrors();

    try {
      if (mode === "overwrite" || !fileIdentifier) {
        const saved = await persistFileIdentifier(id);
        if (!saved.ok) {
          showBazaResult(IDENTIFIER_ERROR_ALLOWED, "err");
          return;
        }
        applyMenuVisibility();
      }

      if (mode === "export") {
        openExportChoice(id);
        return;
      }

      if (mode === "overwrite") {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        await confirmOverwrite(id);
      }
    } finally {
      bazaDialogBusy = false;
      setIdentifierDialogControlsEnabled(true);
    }
  }

  async function confirmScreenshot() {
    if (bazaDialogBusy) return;
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaConfirmInput"));
    const row = document.getElementById("bazaConfirmInputRow");
    const errEl = document.getElementById("bazaConfirmInputError");
    let id = fileIdentifier;
    if (row instanceof HTMLElement && !row.hidden) {
      const v = validateIdentifierInput(input?.value ?? "");
      if (!v.ok) {
        showIdentifierError(errEl, v.error);
        return;
      }
      hideIdentifierError(errEl);
      id = v.value;
    } else {
      const v = validateIdentifierInput(fileIdentifier);
      if (!v.ok) {
        showIdentifierError(errEl, v.error);
        return;
      }
      id = v.value;
    }

    bazaDialogBusy = true;
    input?.blur();
    closeOverlay("bazaConfirmDialog");
    clearIdentifierFieldErrors();

    try {
      if (!fileIdentifier) {
        const saved = await persistFileIdentifier(id);
        if (!saved.ok) {
          showBazaResult(IDENTIFIER_ERROR_ALLOWED, "err");
          return;
        }
        applyMenuVisibility();
      }
      const levelNum = deps.getAppTrainingLevel();
      const systemId = buildSystemId(id, levelNum) || `user${levelNum}8.1`;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const shot = await deps.runBazaScreenshotExport(systemId);
      if (!shot?.ok) {
        showBazaResult(screenshotExportErrorMessage(shot?.error), "err");
        return;
      }
      showBazaResult("Успех!", "ok");
    } finally {
      bazaDialogBusy = false;
    }
  }

  async function confirmDelete() {
    if (bazaDialogBusy) return;
    bazaDialogBusy = true;
    try {
      const dlg = document.getElementById("bazaConfirmDialog");
      const target = String(dlg?.dataset.target ?? "own");

      if (target === "foreign") {
        await window.bisa.dbClearForeignDatabase(deps.getDbLevelKey());
        foreignDbAvailable = false;
        importLabelId = "";
        if (dataSource === "foreign") dataSource = "own";
        await refreshCombinedStats();
        deps.onAfterDbChange();
      /** @type {any} */ (global).btcaRefreshBaza?.();
        deps.schedulePersistUiState();
        showBazaResult("Успех!", "ok");
        return;
      }

      const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
      const exRaw = String(sel?.value ?? "all");
      const ex =
        exRaw === BAZA_FOREIGN_DATA || exRaw === BAZA_EXERCISE_ALL ? "all" : exRaw;
      const fromInp = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodFrom"));
      const toInp = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaPeriodTo"));
      const bazaState = /** @type {any} */ (global).btcaGetBazaState?.();
      let task = "all";
      if (isLevel2() && bazaState && String(bazaState.taskKey ?? "all") !== "all") {
        task = String(bazaState.taskKey);
      }

      const r = await window.bisa.dbBazaDeleteCurrentByFilters(deps.getDbLevelKey(), {
        from: String(fromInp?.value ?? "").trim(),
        to: String(toInp?.value ?? "").trim(),
        exercise: ex,
        task,
      });
      if (!r?.ok) return;

      const from = String(fromInp?.value ?? "").trim();
      const to = String(toInp?.value ?? "").trim();
      await refreshCombinedStats();
      deps.onAfterDbChange();
    /** @type {any} */ (global).btcaApplyBazaState?.({
        exerciseValue: BAZA_EXERCISE_ALL,
        dataSource: "own",
        taskKey: "all",
        periodFrom: from,
        periodTo: to,
      });
    /** @type {any} */ (global).btcaRefreshBaza?.();
      deps.schedulePersistUiState();
      showBazaResult("Успех!", "ok");
    } finally {
      bazaDialogBusy = false;
    }
  }

  async function onConfirmDialogOk() {
    if (bazaDialogBusy) return;
    const okBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaConfirmOk"));
    if (okBtn?.disabled) return;
    const dlg = document.getElementById("bazaConfirmDialog");
    const mode = String(dlg?.dataset.mode ?? "");
    if (mode === "screenshot") {
      await confirmScreenshot();
      return;
    }
    closeOverlay("bazaConfirmDialog");
    clearIdentifierFieldErrors();
    if (mode === "delete") await confirmDelete();
  }

  function getActiveBazaMenuPanel() {
    const l2 = isLevel2();
    const el = document.getElementById(l2 ? "bazaSheetMenuPanelL2" : "bazaSheetMenuPanelL1");
    return el instanceof HTMLElement ? el : null;
  }

  function applyMenuVisibility() {
    const menu = document.getElementById("bazaSheetMenu");
    if (!menu) return;
    const l2 = isLevel2();
    const panelL1 = document.getElementById("bazaSheetMenuPanelL1");
    const panelL2 = document.getElementById("bazaSheetMenuPanelL2");
    if (panelL1 instanceof HTMLElement) panelL1.hidden = l2;
    if (panelL2 instanceof HTMLElement) panelL2.hidden = !l2;

    const st = combinedStats;
    const hasAny = st ? !st.empty : false;
    const hasOwn = st ? Number(st.ownTotalRows ?? 0) > 0 : false;
    const hasForeign = st ? Number(st.foreignTotalRows ?? 0) > 0 : false;

    const setDisIn = (/** @type {ParentNode|null} */ root, action, dis) => {
      if (!root) return;
      const item = root.querySelector(`[data-baza-menu-action="${action}"]`);
      if (!(item instanceof HTMLButtonElement)) return;
      item.setAttribute("aria-disabled", dis ? "true" : "false");
      item.classList.toggle("baza-sheet-menu__item--disabled", dis);
    };

    const sel = /** @type {HTMLSelectElement|null} */ (document.getElementById("bazaExerciseSelect"));
    const ex = String(sel?.value ?? "");

    const deleteSubmenu = document.getElementById("bazaDeleteSubmenu");
    const importSubmenu = document.getElementById("bazaImportSubmenu");

    if (l2 && panelL2) {
      setDisIn(panelL2, "export", !hasOwn);
      setDisIn(importSubmenu, "importView", hasForeign);
      setDisIn(importSubmenu, "importOverwrite", false);
      /** Пустая база «Текущие»: пункт подменю «Текущие» неактивен (как на мобиле). */
      setDisIn(deleteSubmenu, "deleteOwn", !hasOwn);
      setDisIn(deleteSubmenu, "deleteForeign", !hasForeign);
      const shotDisL2 =
        !hasAny || !sel || ex === "" || ex === "all" || ex === BAZA_FOREIGN_DATA;
      setDisIn(panelL2, "screenshot", shotDisL2);
      setDisIn(panelL2, "showAll", !hasAny);
      const deleteToggle = panelL2.querySelector('[data-baza-menu-action="deleteToggle"]');
      if (deleteToggle instanceof HTMLButtonElement) {
        const delDis = !hasOwn && !hasForeign;
        deleteToggle.setAttribute("aria-disabled", delDis ? "true" : "false");
        deleteToggle.classList.toggle("baza-sheet-menu__item--disabled", delDis);
      }
    } else if (panelL1) {
      setDisIn(panelL1, "deleteOwn", !hasOwn);
      const shotDisL1 = !hasOwn || !sel || ex === "" || ex === "all";
      setDisIn(panelL1, "screenshot", shotDisL1);
    }
  }

  function wireMenu() {
    const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById("btnBazaMenu"));
    const menu = document.getElementById("bazaSheetMenu");
    const host = document.querySelector(".baza-toolbar-menu-host");
    if (!btn || !menu || !host) return;
    if (menu.dataset.btcaMenuWired === "1") return;
    menu.dataset.btcaMenuWired = "1";

    const deleteSubAnchor = document.getElementById("bazaDeleteSubmenu");
    const deleteSubPanel = deleteSubAnchor?.querySelector(".baza-sheet-menu__subpanel");
    const deleteToggleBtn = /** @type {HTMLButtonElement|null} */ (
      document.querySelector('#bazaSheetMenuPanelL2 [data-baza-menu-action="deleteToggle"]')
    );
    const deleteBranch = deleteToggleBtn?.closest(".baza-sheet-menu__delete-host");

    const importSubAnchor = document.getElementById("bazaImportSubmenu");
    const importSubPanel = importSubAnchor?.querySelector(".baza-sheet-menu__subpanel");
    const importToggleBtn = /** @type {HTMLButtonElement|null} */ (
      document.querySelector('#bazaSheetMenuPanelL2 [data-baza-menu-action="importToggle"]')
    );
    const importBranch = importToggleBtn?.closest(".baza-sheet-menu__import-host");

    const DELETE_SUBMENU_GAP_PX = 4;

    const positionDeleteSubmenu = () => {
      if (!(deleteSubAnchor instanceof HTMLElement)) return;
      const panel = document.getElementById("bazaSheetMenuPanelL2");
      const branch =
        deleteBranch instanceof HTMLElement ? deleteBranch : deleteToggleBtn;
      if (
        !(panel instanceof HTMLElement) ||
        !(branch instanceof HTMLElement) ||
        !menu.classList.contains("is-open") ||
        !isLevel2()
      ) {
        return;
      }
      const menuRect = menu.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const branchRect = branch.getBoundingClientRect();
      void deleteSubAnchor.offsetWidth;
      const subW = deleteSubAnchor.getBoundingClientRect().width;
      deleteSubAnchor.style.top = `${branchRect.bottom - menuRect.top + DELETE_SUBMENU_GAP_PX}px`;
      deleteSubAnchor.style.left = `${panelRect.left - menuRect.left + (panelRect.width - subW) / 2}px`;
    };

    const positionImportSubmenu = () => {
      if (!(importSubAnchor instanceof HTMLElement)) return;
      const panel = document.getElementById("bazaSheetMenuPanelL2");
      const branch =
        importBranch instanceof HTMLElement ? importBranch : importToggleBtn;
      if (
        !(panel instanceof HTMLElement) ||
        !(branch instanceof HTMLElement) ||
        !menu.classList.contains("is-open") ||
        !isLevel2()
      ) {
        return;
      }
      const menuRect = menu.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const branchRect = branch.getBoundingClientRect();
      importSubAnchor.classList.add("is-visible");
      void importSubAnchor.offsetWidth;
      const subW = importSubAnchor.getBoundingClientRect().width;
      importSubAnchor.style.top = `${branchRect.bottom - menuRect.top + DELETE_SUBMENU_GAP_PX}px`;
      importSubAnchor.style.left = `${panelRect.left - menuRect.left + (panelRect.width - subW) / 2}px`;
    };

    const setDeleteSubmenuOpen = (open) => {
      const wantOpen = !!open && isLevel2() && menu.classList.contains("is-open");
      deleteSubOpen = wantOpen;
      if (deleteToggleBtn) {
        deleteToggleBtn.setAttribute("aria-expanded", wantOpen ? "true" : "false");
        deleteToggleBtn.classList.toggle("is-submenu-open", wantOpen);
      }
      if (!(deleteSubAnchor instanceof HTMLElement) || !(deleteSubPanel instanceof HTMLElement)) {
        return;
      }
      if (!wantOpen) {
        deleteSubAnchor.classList.remove("is-visible");
        deleteSubPanel.classList.remove("is-open");
        return;
      }
      deleteSubAnchor.classList.add("is-visible");
      positionDeleteSubmenu();
      deleteSubPanel.classList.remove("is-open");
      void deleteSubPanel.offsetWidth;
      requestAnimationFrame(() => {
        deleteSubPanel.classList.add("is-open");
      });
    };

    const setImportSubmenuOpen = (open) => {
      const wantOpen = !!open && isLevel2() && menu.classList.contains("is-open");
      importSubOpen = wantOpen;
      if (importToggleBtn) {
        importToggleBtn.setAttribute("aria-expanded", wantOpen ? "true" : "false");
        importToggleBtn.classList.toggle("is-submenu-open", wantOpen);
      }
      if (!(importSubAnchor instanceof HTMLElement) || !(importSubPanel instanceof HTMLElement)) {
        return;
      }
      if (!wantOpen) {
        importSubAnchor.classList.remove("is-visible");
        importSubPanel.classList.remove("is-open");
        return;
      }
      importSubAnchor.classList.add("is-visible");
      positionImportSubmenu();
      importSubPanel.classList.remove("is-open");
      void importSubPanel.offsetWidth;
      requestAnimationFrame(() => {
        importSubPanel.classList.add("is-open");
      });
    };

    const closeSubmenus = () => {
      setDeleteSubmenuOpen(false);
      setImportSubmenuOpen(false);
    };

    const close = () => {
      closeSubmenus();
      menu.classList.remove("is-open");
      btn.setAttribute("aria-expanded", "false");
      menu.setAttribute("aria-hidden", "true");
      deps.syncAppPickerBackdrop();
    };

    /** Основные пункты панели (без подменю). */
    const getBazaMainFocusables = () => {
      const panel = menu.querySelector(".baza-sheet-menu__panel:not([hidden])");
      if (!(panel instanceof HTMLElement)) return /** @type {HTMLElement[]} */ ([]);
      return Array.from(
        panel.querySelectorAll("button.baza-sheet-menu__item:not([aria-disabled='true'])")
      ).filter((el) => {
        if (!(el instanceof HTMLElement) || el.hidden) return false;
        if (el.closest(".baza-sheet-menu__subpanel")) return false;
        return true;
      });
    };

    /** @deprecated имя для стартового фокуса — только основные пункты */
    const getBazaMenuFocusables = () => getBazaMainFocusables();

    /** @param {Element|null|undefined} sub */
    const getBazaSubFocusables = (sub) => {
      if (!(sub instanceof HTMLElement)) return /** @type {HTMLElement[]} */ ([]);
      return Array.from(
        sub.querySelectorAll("button.baza-sheet-menu__item:not([aria-disabled='true'])")
      ).filter((el) => el instanceof HTMLElement && !el.hidden);
    };

    const open = () => {
      deps.closeAppMainMenu();
      deps.closeExercisePickerMenus();
      closeSubmenus();
      applyMenuVisibility();
      /** @type {any} */ (globalThis).btcaSyncBazaSheetMenuWidth?.();
      menu.classList.add("is-open");
      btn.setAttribute("aria-expanded", "true");
      menu.setAttribute("aria-hidden", "false");
      deps.syncAppPickerBackdrop();
      btn.blur();
      requestAnimationFrame(() => {
        const items = getBazaMenuFocusables();
        items[0]?.focus({ preventScroll: true });
      });
    };

    /** @type {any} */ (global).btcaCloseBazaSheetMenu = close;
    /** @type {any} */ (global).btcaSyncBazaSheetMenu = applyMenuVisibility;

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (menu.classList.contains("is-open")) close();
      else open();
    });

    document.addEventListener("click", (e) => {
      if (!menu.classList.contains("is-open")) return;
      const t = e.target;
      if (t instanceof Node && host.contains(t)) return;
      if (deleteSubOpen) {
        setDeleteSubmenuOpen(false);
        return;
      }
      if (importSubOpen) {
        setImportSubmenuOpen(false);
        return;
      }
      close();
    });

    if (deleteSubAnchor instanceof HTMLElement) {
      deleteSubAnchor.addEventListener("mousedown", (e) => e.stopPropagation());
      deleteSubAnchor.addEventListener("click", (e) => e.stopPropagation());
    }
    if (importSubAnchor instanceof HTMLElement) {
      importSubAnchor.addEventListener("mousedown", (e) => e.stopPropagation());
      importSubAnchor.addEventListener("click", (e) => e.stopPropagation());
    }
    if (deleteToggleBtn instanceof HTMLButtonElement) {
      deleteToggleBtn.addEventListener("mousedown", (e) => e.stopPropagation());
    }
    if (importToggleBtn instanceof HTMLButtonElement) {
      importToggleBtn.addEventListener("mousedown", (e) => e.stopPropagation());
    }

    document.addEventListener("keydown", (e) => {
      if (!menu.classList.contains("is-open")) return;
      if (e.key === "Escape") {
        if (deleteSubOpen) {
          setDeleteSubmenuOpen(false);
          deleteToggleBtn?.focus({ preventScroll: true });
          return;
        }
        if (importSubOpen) {
          setImportSubmenuOpen(false);
          importToggleBtn?.focus({ preventScroll: true });
          return;
        }
        close();
        btn.blur();
        return;
      }
      // ← не используется (ни основная лента, ни подменю).
      if (e.key === "ArrowLeft") return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "ArrowRight") return;

      const ae = document.activeElement instanceof HTMLElement ? document.activeElement : null;

      // → — открыть подменю у пункта с has-submenu (фокус на первый пункт подменю).
      if (e.key === "ArrowRight") {
        if (deleteSubOpen || importSubOpen) return;
        if (!(ae instanceof HTMLButtonElement)) return;
        const action = String(ae.dataset.bazaMenuAction ?? "");
        if (ae.getAttribute("aria-disabled") === "true") return;
        if (action === "deleteToggle") {
          e.preventDefault();
          setImportSubmenuOpen(false);
          setDeleteSubmenuOpen(true);
          /** @type {any} */ (globalThis).btcaSyncBazaSheetMenuWidth?.();
          requestAnimationFrame(() => {
            getBazaSubFocusables(deleteSubPanel)[0]?.focus({ preventScroll: true });
          });
          return;
        }
        if (action === "importToggle") {
          e.preventDefault();
          setDeleteSubmenuOpen(false);
          setImportSubmenuOpen(true);
          /** @type {any} */ (globalThis).btcaSyncBazaSheetMenuWidth?.();
          requestAnimationFrame(() => {
            getBazaSubFocusables(importSubPanel)[0]?.focus({ preventScroll: true });
          });
        }
        return;
      }

      // ↑/↓ в подменю: без круга; за краем — закрыть подменю и фокус на Импорт/Удалить.
      if (deleteSubOpen || importSubOpen) {
        const sub = deleteSubOpen ? deleteSubPanel : importSubPanel;
        const parentBtn = deleteSubOpen ? deleteToggleBtn : importToggleBtn;
        const closeCurrentSub = () => {
          if (deleteSubOpen) setDeleteSubmenuOpen(false);
          else setImportSubmenuOpen(false);
          /** @type {any} */ (globalThis).btcaSyncBazaSheetMenuWidth?.();
        };
        const subItems = getBazaSubFocusables(sub);
        const inSub = ae instanceof HTMLElement && subItems.includes(ae);
        if (inSub && subItems.length > 0) {
          e.preventDefault();
          const from = subItems.indexOf(ae);
          if (e.key === "ArrowDown") {
            if (from >= subItems.length - 1) {
              closeCurrentSub();
              parentBtn?.focus({ preventScroll: true });
              return;
            }
            subItems[from + 1]?.focus({ preventScroll: true });
            return;
          }
          if (from <= 0) {
            closeCurrentSub();
            parentBtn?.focus({ preventScroll: true });
            return;
          }
          subItems[from - 1]?.focus({ preventScroll: true });
          return;
        }
        // Фокус на родителе при открытом подменю — ↑/↓ по основной ленте (подменю закроем).
      }

      const items = getBazaMainFocusables();
      if (items.length === 0) return;
      e.preventDefault();
      const i = ae instanceof HTMLElement ? items.indexOf(ae) : -1;
      const from = i >= 0 ? i : 0;
      const next =
        e.key === "ArrowDown"
          ? (from + 1) % items.length
          : (from - 1 + items.length) % items.length;
      closeSubmenus();
      items[next]?.focus({ preventScroll: true });
    });

    for (const item of menu.querySelectorAll("[data-baza-menu-action]")) {
      item.addEventListener("click", async (e) => {
        if (item instanceof HTMLElement && item.getAttribute("aria-disabled") === "true") return;
        const action = item instanceof HTMLElement ? String(item.dataset.bazaMenuAction ?? "") : "";
        if (action === "deleteToggle") {
          e.preventDefault();
          e.stopPropagation();
          setImportSubmenuOpen(false);
          setDeleteSubmenuOpen(!deleteSubOpen);
          /** @type {any} */ (globalThis).btcaSyncBazaSheetMenuWidth?.();
          return;
        }
        if (action === "importToggle") {
          e.preventDefault();
          e.stopPropagation();
          setDeleteSubmenuOpen(false);
          setImportSubmenuOpen(!importSubOpen);
          /** @type {any} */ (globalThis).btcaSyncBazaSheetMenuWidth?.();
          return;
        }
        if (action === "deleteOwn" || action === "deleteForeign") {
          e.stopPropagation();
        }
        if (action === "importView" || action === "importOverwrite") {
          e.stopPropagation();
        }
        close();
        if (action === "export") {
          if (fileIdentifier) openExportChoice(fileIdentifier);
          else openIdentifierDialog("export");
          return;
        }
        if (action === "importView") {
          openIdentifierDialog("import");
          return;
        }
        if (action === "importOverwrite") {
          openOverwriteConfirm();
          return;
        }
        if (action === "screenshot") {
          openScreenshotConfirm();
          return;
        }
        if (action === "showAll") {
          const hasAnyData = combinedStats ? !combinedStats.empty : false;
          if (!hasAnyData) return;
          await applyShowAll();
          return;
        }
        if (action === "deleteOwn") {
          const hasOwn = combinedStats ? Number(combinedStats.ownTotalRows ?? 0) > 0 : false;
          if (!hasOwn) return;
          openDeleteConfirm("own");
          return;
        }
        if (action === "deleteForeign") openDeleteConfirm("foreign");
      });
    }

    const bindConfirmInput = (
      /** @type {HTMLInputElement|null} */ input,
      /** @type {HTMLElement|null} */ inputRow,
      /** @type {HTMLButtonElement|null} */ okBtn,
      /** @type {HTMLElement|null} */ errorEl,
    ) => {
      if (!input || !okBtn) return;
      const sync = () => {
        hideIdentifierError(errorEl);
        syncConfirmOkState({ input, inputRow, okBtn });
      };
      input.addEventListener("input", sync);
      input.addEventListener("change", sync);
      input.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        if (e.repeat) return;
        if (bazaDialogBusy) return;
        e.preventDefault();
        if (okBtn.disabled) return;
        okBtn.click();
      });
    };
    bindConfirmInput(
      /** @type {HTMLInputElement|null} */(document.getElementById("bazaConfirmInput")),
      document.getElementById("bazaConfirmInputRow"),
      /** @type {HTMLButtonElement|null} */(document.getElementById("bazaConfirmOk")),
      document.getElementById("bazaConfirmInputError"),
    );
    bindConfirmInput(
      /** @type {HTMLInputElement|null} */(document.getElementById("bazaIdentifierInput")),
      document.getElementById("bazaIdentifierInputRow"),
      /** @type {HTMLButtonElement|null} */(document.getElementById("bazaIdentifierConfirm")),
      document.getElementById("bazaIdentifierInputError"),
    );

    const identifierDialog = document.getElementById("bazaIdentifierDialog");
    identifierDialog?.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.repeat || bazaDialogBusy) return;
      if (!identifierDialog.classList.contains("is-open")) return;
      const input = /** @type {HTMLInputElement|null} */ (document.getElementById("bazaIdentifierInput"));
      if (document.activeElement === input) return;
      const okBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaIdentifierConfirm"));
      if (!(okBtn instanceof HTMLButtonElement) || okBtn.disabled) return;
      e.preventDefault();
      okBtn.click();
    });

    const measureMenuRow = (
        /** @type {string} */ label,
        /** @type {string} */ iconExtraClass,
        /** @type {string} */ iconChar,
        /** @type {boolean} */ hasSubmenuCaret = false,
    ) => {
      const m = document.createElement("button");
      m.type = "button";
      m.className = "baza-sheet-menu__item";
      if (hasSubmenuCaret) m.classList.add("baza-sheet-menu__item--has-submenu");
      m.style.cssText =
        "position:absolute;left:-99999px;top:0;visibility:hidden;white-space:nowrap;width:max-content;margin:0";
      const icon = document.createElement("span");
      icon.className = `baza-sheet-menu__icon ${iconExtraClass}`.trim();
      if (iconChar) icon.textContent = iconChar;
      const text = document.createElement("span");
      text.className = "baza-sheet-menu__label";
      text.textContent = label;
      m.append(icon, text);
      document.body.appendChild(m);
      const w = Math.ceil(m.getBoundingClientRect().width);
      m.remove();
      return w;
    };

    const syncWidth = () => {
      const panel = getActiveBazaMenuPanel();
      if (!panel) return;
      const rows = isLevel2()
        ? [
          ["Экспорт", "baza-sheet-menu__icon--triangle baza-sheet-menu__icon--export", "", false],
          ["Импорт", "baza-sheet-menu__icon--triangle baza-sheet-menu__icon--menu-import", "", true],
          ["Удалить данные", "", "🔴", true],
          ["Скриншот", "baza-sheet-menu__icon--camera", "📷", false],
        ]
        : [
          ["Удалить данные", "", "🔴", false],
          ["Скриншот", "baza-sheet-menu__icon--camera", "📷", false],
        ];
      let maxInner = 0;
      for (const row of rows) {
        maxInner = Math.max(maxInner, measureMenuRow(row[0], row[1], row[2], row[3]));
      }
      if (isLevel2()) {
        const subRows = [
          ["Текущие", "baza-sheet-menu__icon--dot baza-sheet-menu__icon--own", ""],
          ["По импорту", "baza-sheet-menu__icon--dot baza-sheet-menu__icon--import", ""],
          ["Просмотр", "baza-sheet-menu__icon--triangle baza-sheet-menu__icon--import-view", ""],
          ["Перезапись", "baza-sheet-menu__icon--triangle baza-sheet-menu__icon--import-overwrite", ""],
        ];
        let subMax = 0;
        for (const row of subRows) {
          subMax = Math.max(subMax, measureMenuRow(row[0], row[1], row[2]));
        }
        const subPanelPad = 20;
        maxInner = Math.max(maxInner, subMax + subPanelPad);
      }
      const panelPad = 20;
      const maxPx = Math.min(window.innerWidth * 0.92, 520);
      const w = `${Math.min(maxInner + panelPad, maxPx)}px`;
      panel.style.width = w;
      const other = isLevel2()
        ? document.getElementById("bazaSheetMenuPanelL1")
        : document.getElementById("bazaSheetMenuPanelL2");
      if (other instanceof HTMLElement) other.style.width = w;
      if (deleteSubOpen) positionDeleteSubmenu();
      if (importSubOpen) positionImportSubmenu();
    };
    syncWidth();
    /** @type {any} */ (globalThis).btcaSyncBazaSheetMenuWidth = syncWidth;
    window.addEventListener("resize", () => {
      syncWidth();
      if (deleteSubOpen) positionDeleteSubmenu();
      if (importSubOpen) positionImportSubmenu();
    }, { passive: true });

    document.getElementById("bazaIdentifierConfirm")?.addEventListener("click", () => {
      if (bazaDialogBusy) return;
      const btn = /** @type {HTMLButtonElement|null} */ (document.getElementById("bazaIdentifierConfirm"));
      if (btn?.disabled) return;
      void confirmIdentifierDialog();
    });

    document.getElementById("bazaIdentifierCancel")?.addEventListener("click", () => {
      if (bazaDialogBusy) return;
      clearIdentifierFieldErrors();
      closeOverlay("bazaIdentifierDialog");
    });
    document.getElementById("bazaConfirmOk")?.addEventListener("click", () => void onConfirmDialogOk());
    document.getElementById("bazaConfirmClose")?.addEventListener("click", () => {
      if (bazaDialogBusy) return;
      clearIdentifierFieldErrors();
      closeOverlay("bazaConfirmDialog");
    });

    document.getElementById("bazaExportChoiceClose")?.addEventListener("click", () => {
      if (bazaDialogBusy) return;
      closeOverlay("bazaExportChoiceDialog");
    });
    document.getElementById("bazaExportChoiceOne")?.addEventListener("click", () => {
      if (bazaDialogBusy) return;
      openExportFilterConfirm();
    });
    document.getElementById("bazaExportChoiceTwo")?.addEventListener("click", () => {
      if (bazaDialogBusy) return;
      void runBazaExport("all");
    });
    document.getElementById("bazaExportFilterClose")?.addEventListener("click", () => {
      if (bazaDialogBusy) return;
      closeOverlay("bazaExportFilterDialog");
    });
    document.getElementById("bazaExportFilterOk")?.addEventListener("click", () => {
      if (bazaDialogBusy) return;
      void runBazaExport("limit");
    });

    for (const id of BAZA_OVERLAY_IDS) {
      document.getElementById(id)?.addEventListener("click", (e) => {
        if (bazaDialogBusy) return;
        if (e.target === e.currentTarget) closeOverlay(id);
      });
    }

    document.addEventListener("pointerdown", onBazaOverlayOutsidePointerDown, true);

    void resolveConfirmDialogAssets();
  }

  async function clearAllFileIdentifiers() {
    try {
      await window.bisa.dbClearBazaFileIdentifier("level1");
      await window.bisa.dbClearBazaFileIdentifier("level2");
    } catch {
      /* ignore */
    }
    fileIdentifier = "";
  }

  async function reloadFileIdentifierForCurrentLevel() {
    await loadFileIdentifier();
    if (isLevel2()) await refreshForeignState();
    applyMenuVisibility();
  }

  function init(/** @type {Partial<typeof deps>} */ options) {
    Object.assign(deps, options);
    void (async () => {
      if (BAZA_DEV_CLEAR_IDENTIFIERS_ON_START) await clearAllFileIdentifiers();
      await loadFileIdentifier();
      await refreshForeignState();
    })();
    wireMenu();
    applyMenuVisibility();
  }

  global.BtcaBazaDesktop = {
    init,
    reloadFileIdentifierForCurrentLevel,
    clearAllFileIdentifiers,
    getDataSource,
    getImportLabelId,
    resolveQuery,
    enhanceExerciseSelect,
    onExerciseSelectChange,
    refreshForeignState,
    refreshCombinedStats,
    applyMenuVisibility,
    applyShowAll,
    isShowAllMode,
    setShowAllMode,
    BAZA_FOREIGN_DATA,
    BAZA_EXERCISE_ALL,
  };
})(typeof globalThis !== "undefined" ? globalThis : window);
