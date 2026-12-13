import { convertFileToTns, convertTextToTns, type ConversionResult, type ConvertOptions } from "../core/converter";
import {
  TI_SYMBOLS,
  searchTiSymbols,
  type SymbolCategoryId,
  type TiSymbolItem,
} from "../core/symbols";
import {
  detectRuntime,
  openExternalUrl,
  saveBatchTnsOutput,
  saveTnsOutput,
  shareTnsOutput,
  syncNativeThemeBar,
} from "../platform/bridge";
import { VisualMathEditor, renderMathFormulaToContainer } from "./visual-editor";
import { currentVersion, fetchLatestUpdate, resolveUpdateDownloadUrl } from "./update-check";

interface QueueEntry {
  id: string;
  sourceName: string;
  sourceBytes?: Uint8Array;
  customText?: string;
  isManualDraft?: boolean;
  runSeq: number;
  status: "converting" | "ready" | "error";
  error?: string;
  result?: ConversionResult;
}

const STORAGE_KEYS = {
  theme: "txt-to-tns-theme",
  recentSymbols: "txt-to-tns-recent-symbols",
  draftTitle: "txt-to-tns-draft-title",
  draftText: "txt-to-tns-draft-text",
  settings: "txt-to-tns-settings",
  symbolPanelOpen: "txt-to-tns-symbol-panel-open",
} as const;

const MAX_RECENT_SYMBOLS = 12;

const SAMPLE_POLISH_NOTE = `# Kinematyka i Dynamika

1. Prędkość w ruchu jednostajnym:
v = \\frac{\\Delta s}{\\Delta t}

2. Droga w ruchu jednostajnie przyspieszonym:
s = v₀ · t + \\frac{a · t²}{2}

3. Przenikalność i równania:
ε₀ = 8.854·10⁻¹² F/m, μ₀ = 4π·10⁻⁷ H/m
a = \\frac{F}{m}

# Oznaczenia
s – droga [m]
t – czas [s]
v₀ – prędkość początkowa [m/s]
a – przyspieszenie [m/s²]
F – siła wypadkowa [N]
m – masa ciała [kg]`;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

const state = {
  mode: "files" as "files" | "text",
  activeTab: "input" as "input" | "preview",
  queue: [] as QueueEntry[],
  selectedId: null as string | null,
  manualEntryId: null as string | null,
  currentPageIdx: 0,
  toastTimer: 0 as number | undefined,
  livePreviewTimer: 0 as number | undefined,
  globalSeq: 0,
  symbolCategory: "all" as SymbolCategoryId | "all",
  symbolQuery: "",
  symbolPanelExpanded: true,
  recentSymbolIds: [] as string[],
  activeEditor: "manual" as "manual" | "editDrawer",
};

const els = {
  runtimeBadge: byId<HTMLSpanElement>("runtimeBadge"),
  themeToggleBtn: byId<HTMLButtonElement>("themeToggleBtn"),
  mobileTabs: Array.from(document.querySelectorAll<HTMLButtonElement>(".mobile-tab")),
  mobilePageBadge: byId<HTMLSpanElement>("mobilePageBadge"),
  panelInput: byId<HTMLElement>("panelInput"),
  panelPreview: byId<HTMLElement>("panelPreview"),
  modeBtns: Array.from(document.querySelectorAll<HTMLButtonElement>(".mode-btn")),
  filesModePane: byId<HTMLDivElement>("filesModePane"),
  textModePane: byId<HTMLDivElement>("textModePane"),
  dropzone: byId<HTMLDivElement>("dropzone"),
  fileInput: byId<HTMLInputElement>("fileInput"),
  pickFilesBtn: byId<HTMLButtonElement>("pickFilesBtn"),
  queueWrap: byId<HTMLDivElement>("queueWrap"),
  queueCount: byId<HTMLSpanElement>("queueCount"),
  queueList: byId<HTMLUListElement>("queueList"),
  clearQueueBtn: byId<HTMLButtonElement>("clearQueueBtn"),
  saveAllBtn: byId<HTMLButtonElement>("saveAllBtn"),
  manualTitle: byId<HTMLInputElement>("manualTitle"),
  manualModeToggleBtn: byId<HTMLButtonElement>("manualModeToggleBtn"),
  manualVisualHost: byId<HTMLDivElement>("manualVisualHost"),
  manualVisualToolbar: byId<HTMLDivElement>("manualVisualToolbar"),
  manualText: byId<HTMLTextAreaElement>("manualText"),
  insertSampleBtn: byId<HTMLButtonElement>("insertSampleBtn"),
  convertTextBtn: byId<HTMLButtonElement>("convertTextBtn"),
  toggleSymbolPanelBtn: byId<HTMLButtonElement>("toggleSymbolPanelBtn"),
  textSymbolMount: byId<HTMLDivElement>("textSymbolMount"),
  editSymbolMount: byId<HTMLDivElement>("editSymbolMount"),
  symbolPanel: byId<HTMLElement>("symbolPanel"),
  collapseSymbolPanelBtn: byId<HTMLButtonElement>("collapseSymbolPanelBtn"),
  symbolPanelBody: byId<HTMLDivElement>("symbolPanelBody"),
  symbolSearchInput: byId<HTMLInputElement>("symbolSearchInput"),
  clearSymbolSearchBtn: byId<HTMLButtonElement>("clearSymbolSearchBtn"),
  recentSymbolsWrap: byId<HTMLDivElement>("recentSymbolsWrap"),
  recentSymbolsList: byId<HTMLDivElement>("recentSymbolsList"),
  symbolCategoryTabs: Array.from(document.querySelectorAll<HTMLButtonElement>("#symbolCategoryTabs .cat-chip")),
  symbolGrid: byId<HTMLDivElement>("symbolGrid"),
  symbolEmptyState: byId<HTMLParagraphElement>("symbolEmptyState"),
  optFontSize: byId<HTMLSelectElement>("optFontSize"),
  optWrapWidth: byId<HTMLSelectElement>("optWrapWidth"),
  optMathMode: byId<HTMLSelectElement>("optMathMode"),
  optMaxChars: byId<HTMLSelectElement>("optMaxChars"),
  optStyleHeadings: byId<HTMLInputElement>("optStyleHeadings"),
  previewTitle: byId<HTMLHeadingElement>("previewTitle"),
  previewMeta: byId<HTMLParagraphElement>("previewMeta"),
  exportActions: byId<HTMLDivElement>("exportActions"),
  editExtractedBtn: byId<HTMLButtonElement>("editExtractedBtn"),
  shareTnsBtn: byId<HTMLButtonElement>("shareTnsBtn"),
  saveTnsBtn: byId<HTMLButtonElement>("saveTnsBtn"),
  warningsBox: byId<HTMLDivElement>("warningsBox"),
  editDrawer: byId<HTMLDivElement>("editDrawer"),
  editModeToggleBtn: byId<HTMLButtonElement>("editModeToggleBtn"),
  editVisualHost: byId<HTMLDivElement>("editVisualHost"),
  editVisualToolbar: byId<HTMLDivElement>("editVisualToolbar"),
  editExtractedArea: byId<HTMLTextAreaElement>("editExtractedArea"),
  applyEditBtn: byId<HTMLButtonElement>("applyEditBtn"),
  cancelEditBtn: byId<HTMLButtonElement>("cancelEditBtn"),
  calcTabIndicator: byId<HTMLSpanElement>("calcTabIndicator"),
  calcDocLabel: byId<HTMLSpanElement>("calcDocLabel"),
  calcByteLabel: byId<HTMLSpanElement>("calcByteLabel"),
  calcScreen: byId<HTMLDivElement>("calcScreen"),
  pagePager: byId<HTMLDivElement>("pagePager"),
  prevPageBtn: byId<HTMLButtonElement>("prevPageBtn"),
  pageLabel: byId<HTMLSpanElement>("pageLabel"),
  nextPageBtn: byId<HTMLButtonElement>("nextPageBtn"),
  toast: byId<HTMLDivElement>("toast"),
};

function showToast(msg: string): void {
  els.toast.textContent = msg;
  els.toast.classList.remove("hidden");
  if (state.toastTimer) window.clearTimeout(state.toastTimer);
  state.toastTimer = window.setTimeout(() => {
    els.toast.classList.add("hidden");
  }, 3600);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getOptions(): ConvertOptions {
  const fs = Number.parseInt(els.optFontSize.value, 10);
  return {
    fontSize: fs === 9 || fs === 10 || fs === 11 ? fs : 11,
    wrapWidth: Number.parseInt(els.optWrapWidth.value, 10),
    mathMode: els.optMathMode.value === "plain" ? "plain" : "smart",
    maxCharsPerPage: Number.parseInt(els.optMaxChars.value, 10),
    styleHeadings: els.optStyleHeadings.checked,
  };
}

function saveSettingsToStorage(): void {
  try {
    localStorage.setItem(
      STORAGE_KEYS.settings,
      JSON.stringify({
        fontSize: els.optFontSize.value,
        wrapWidth: els.optWrapWidth.value,
        mathMode: els.optMathMode.value,
        maxChars: els.optMaxChars.value,
        styleHeadings: els.optStyleHeadings.checked,
      })
    );
  } catch {
    // Ignore storage quota errors
  }
}

function loadSavedState(): void {
  try {
    const rawSettings = localStorage.getItem(STORAGE_KEYS.settings);
    if (rawSettings) {
      const s = JSON.parse(rawSettings) as Record<string, unknown>;
      if (typeof s.fontSize === "string") els.optFontSize.value = s.fontSize;
      if (typeof s.wrapWidth === "string") els.optWrapWidth.value = s.wrapWidth;
      if (typeof s.mathMode === "string") els.optMathMode.value = s.mathMode;
      if (typeof s.maxChars === "string") els.optMaxChars.value = s.maxChars;
      if (typeof s.styleHeadings === "boolean") els.optStyleHeadings.checked = s.styleHeadings;
    }

    const draftTitle = localStorage.getItem(STORAGE_KEYS.draftTitle);
    const draftText = localStorage.getItem(STORAGE_KEYS.draftText);
    if (draftTitle !== null) els.manualTitle.value = draftTitle;
    if (draftText !== null) els.manualText.value = draftText;

    const recentRaw = localStorage.getItem(STORAGE_KEYS.recentSymbols);
    if (recentRaw) {
      const parsed = JSON.parse(recentRaw);
      if (Array.isArray(parsed)) {
        const validIds = new Set(TI_SYMBOLS.map((sym) => sym.id));
        state.recentSymbolIds = parsed
          .filter((id): id is string => typeof id === "string" && validIds.has(id))
          .slice(0, MAX_RECENT_SYMBOLS);
      }
    }

    const panelOpenRaw = localStorage.getItem(STORAGE_KEYS.symbolPanelOpen);
    if (panelOpenRaw === "false") {
      state.symbolPanelExpanded = false;
    }
  } catch {
    // Ignore malformed localStorage state
  }
}

function persistDraft(): void {
  try {
    localStorage.setItem(STORAGE_KEYS.draftTitle, els.manualTitle.value);
    localStorage.setItem(STORAGE_KEYS.draftText, els.manualText.value);
  } catch {
    // Ignore storage errors
  }
}

function setSymbolPanelExpanded(expanded: boolean): void {
  state.symbolPanelExpanded = expanded;
  els.symbolPanelBody.classList.toggle("hidden", !expanded);
  els.collapseSymbolPanelBtn.textContent = expanded ? "Zwiń" : "Rozwiń";
  els.toggleSymbolPanelBtn.setAttribute("aria-expanded", String(expanded));
  try {
    localStorage.setItem(STORAGE_KEYS.symbolPanelOpen, String(expanded));
  } catch {
    // Ignore storage errors
  }
}

function setMobileTab(tab: "input" | "preview"): void {
  state.activeTab = tab;
  els.panelInput.classList.toggle("is-visible", tab === "input");
  els.panelPreview.classList.toggle("is-visible", tab === "preview");
  for (const btn of els.mobileTabs) {
    btn.classList.toggle("is-active", btn.dataset.tab === tab);
  }
}

function setMode(mode: "files" | "text"): void {
  state.mode = mode;
  els.filesModePane.classList.toggle("hidden", mode !== "files");
  els.textModePane.classList.toggle("hidden", mode !== "text");
  for (const btn of els.modeBtns) {
    const active = btn.dataset.mode === mode;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-selected", String(active));
  }
  if (mode === "text" && els.editDrawer.classList.contains("hidden")) {
    state.activeEditor = "manual";
  }
}

function getSelectedEntry(): QueueEntry | undefined {
  return state.queue.find((q) => q.id === state.selectedId);
}

function dockSymbolPanel(target: "manual" | "edit"): void {
  const mount = target === "edit" ? els.editSymbolMount : els.textSymbolMount;
  if (els.symbolPanel.parentElement !== mount) {
    mount.append(els.symbolPanel);
  }
}

function closeEditDrawer(): void {
  els.editDrawer.classList.add("hidden");
  dockSymbolPanel("manual");
  if (state.activeEditor === "editDrawer") {
    state.activeEditor = "manual";
  }
}

function getActiveVisualEditor(): VisualMathEditor {
  const editVisible = !els.editDrawer.classList.contains("hidden");
  if (state.activeEditor === "editDrawer" && editVisible) {
    return editEditor;
  }
  return manualEditor;
}

function recordRecentSymbol(symbolId: string): void {
  state.recentSymbolIds = [
    symbolId,
    ...state.recentSymbolIds.filter((id) => id !== symbolId),
  ].slice(0, MAX_RECENT_SYMBOLS);
  try {
    localStorage.setItem(STORAGE_KEYS.recentSymbols, JSON.stringify(state.recentSymbolIds));
  } catch {
    // Ignore storage errors
  }
  renderRecentSymbols();
}

function insertSymbolIntoActiveEditor(item: TiSymbolItem): void {
  const editVisible = !els.editDrawer.classList.contains("hidden");
  if (!editVisible && state.mode !== "text") {
    setMode("text");
  }

  const editor = getActiveVisualEditor();
  editor.applySymbol(item);
  recordRecentSymbol(item.id);

  if (editor === manualEditor) {
    persistDraft();
    scheduleLiveManualPreview();
  }
}

function renderRecentSymbols(): void {
  const items = state.recentSymbolIds
    .map((id) => TI_SYMBOLS.find((s) => s.id === id))
    .filter((s): s is TiSymbolItem => Boolean(s));

  els.recentSymbolsWrap.classList.toggle("hidden", items.length === 0);
  els.recentSymbolsList.innerHTML = "";
  for (const item of items) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "recent-chip";
    btn.textContent = item.symbol;
    btn.title = item.description;
    btn.setAttribute("aria-label", item.description);
    btn.onmousedown = (ev) => ev.preventDefault();
    btn.onclick = () => insertSymbolIntoActiveEditor(item);
    els.recentSymbolsList.append(btn);
  }
}

function renderSymbolGrid(): void {
  const matches = searchTiSymbols(state.symbolQuery, state.symbolCategory);
  els.symbolGrid.innerHTML = "";
  els.symbolEmptyState.classList.toggle("hidden", matches.length > 0);

  const frag = document.createDocumentFragment();
  for (const item of matches) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "symbol-item";
    btn.setAttribute("role", "listitem");
    btn.dataset.symbolId = item.id;
    btn.title = item.compatNote ? `${item.description} (${item.compatNote})` : item.description;

    const glyph = document.createElement("span");
    glyph.className = "symbol-glyph";
    glyph.textContent = item.symbol;

    const meta = document.createElement("div");
    meta.className = "symbol-meta";
    const desc = document.createElement("div");
    desc.className = "symbol-desc";
    desc.textContent = item.description;
    meta.append(desc);

    if (item.compat === "mathbox") {
      const badge = document.createElement("span");
      badge.className = "symbol-compat-tag";
      badge.textContent = "Math Box TI";
      meta.append(badge);
    } else if (item.compat === "ti-sub-sup") {
      const badge = document.createElement("span");
      badge.className = "symbol-compat-tag";
      badge.textContent = "Indeks TI";
      meta.append(badge);
    }

    btn.append(glyph, meta);
    // Prevent stealing focus/selection from textarea on pointer click
    btn.onmousedown = (ev) => ev.preventDefault();
    btn.onclick = () => insertSymbolIntoActiveEditor(item);
    frag.append(btn);
  }
  els.symbolGrid.append(frag);
}

function renderQueue(): void {
  els.queueWrap.classList.toggle("hidden", state.queue.length === 0);
  els.queueCount.textContent = String(state.queue.length);

  const readyItems = state.queue.filter((q) => q.status === "ready" && q.result);
  els.saveAllBtn.classList.toggle("hidden", readyItems.length < 2);

  if (readyItems.length > 0) {
    els.mobilePageBadge.textContent = String(readyItems.length);
    els.mobilePageBadge.classList.remove("hidden");
  } else {
    els.mobilePageBadge.classList.add("hidden");
  }

  els.queueList.innerHTML = "";
  for (const item of state.queue) {
    const li = document.createElement("li");
    li.className = `queue-item${item.id === state.selectedId ? " is-selected" : ""}`;
    li.onclick = () => {
      state.selectedId = item.id;
      state.currentPageIdx = 0;
      closeEditDrawer();
      renderQueue();
      renderPreview();
      if (window.innerWidth < 920 && item.status === "ready") {
        setMobileTab("preview");
      }
    };

    const main = document.createElement("div");
    main.className = "queue-item-main";
    const nameEl = document.createElement("div");
    nameEl.className = "queue-item-name";
    nameEl.textContent = item.result ? item.result.outputFileName : item.sourceName;

    const subEl = document.createElement("div");
    subEl.className = `queue-item-sub${item.status === "error" ? " is-error" : ""}`;
    if (item.status === "converting") {
      subEl.textContent = "Przetwarzanie…";
    } else if (item.status === "error") {
      subEl.textContent = item.error || "Błąd konwersji";
    } else if (item.result) {
      const fmt = item.result.detectedFormat.toUpperCase();
      subEl.textContent = `${fmt} • ${item.result.problemCount} str. • ${formatBytes(item.result.tnsBytes.length)}`;
    }
    main.append(nameEl, subEl);

    const actions = document.createElement("div");
    actions.className = "queue-item-actions";
    if (item.status === "ready" && item.result) {
      const quickSave = document.createElement("button");
      quickSave.type = "button";
      quickSave.className = "btn btn-accent btn-sm";
      quickSave.textContent = "Zapisz";
      quickSave.onclick = async (ev) => {
        ev.stopPropagation();
        try {
          const res = await saveTnsOutput(item.result!.outputFileName, item.result!.tnsBytes);
          showToast(res.message);
        } catch (err) {
          showToast(`Błąd zapisu: ${err instanceof Error ? err.message : String(err)}`);
        }
      };
      actions.append(quickSave);
    }
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-ghost btn-sm";
    delBtn.textContent = "×";
    delBtn.title = "Usuń z kolejki";
    delBtn.onclick = (ev) => {
      ev.stopPropagation();
      state.queue = state.queue.filter((q) => q.id !== item.id);
      if (state.manualEntryId === item.id) state.manualEntryId = null;
      if (state.selectedId === item.id) {
        state.selectedId = state.queue[0]?.id ?? null;
        state.currentPageIdx = 0;
        closeEditDrawer();
      }
      renderQueue();
      renderPreview();
    };
    actions.append(delBtn);

    li.append(main, actions);
    els.queueList.append(li);
  }
}

function renderPreview(): void {
  const entry = getSelectedEntry();
  if (!entry || entry.status !== "ready" || !entry.result) {
    els.previewTitle.textContent = "Podgląd TI-Nspire CX";
    els.previewMeta.textContent =
      entry?.status === "error"
        ? `Błąd: ${entry.error}`
        : "Dodaj plik albo wklej tekst, aby zobaczyć strony kalkulatora.";
    els.exportActions.classList.add("hidden");
    els.warningsBox.classList.add("hidden");
    els.pagePager.classList.add("hidden");
    els.calcTabIndicator.textContent = "1.1";
    els.calcDocLabel.textContent = "TI.Notepad";
    els.calcByteLabel.textContent = "0 B";
    els.calcScreen.innerHTML =
      '<div class="empty-screen"><p>Brak wybranego dokumentu</p><small>Gotowy plik .tns prześlesz na kalkulator przez TI-Nspire Student Software, N-Link lub kabel USB.</small></div>';
    return;
  }

  const res = entry.result;
  const pageIdx = Math.max(0, Math.min(state.currentPageIdx, res.pages.length - 1));
  state.currentPageIdx = pageIdx;
  const page = res.pages[pageIdx];

  els.previewTitle.textContent = res.outputFileName;
  const encInfo = res.encoding ? ` (${res.encoding.toUpperCase()})` : "";
  els.previewMeta.textContent = `${res.detectedFormat.toUpperCase()}${encInfo} • ${res.totalChars.toLocaleString("pl-PL")} znaków • ${res.problemCount} ${res.problemCount === 1 ? "karta" : "kart"} • ${formatBytes(res.tnsBytes.length)}`;

  els.exportActions.classList.remove("hidden");
  els.shareTnsBtn.classList.toggle("hidden", detectRuntime() !== "android");

  if (res.warnings.length > 0) {
    els.warningsBox.textContent = res.warnings.join(" ");
    els.warningsBox.classList.remove("hidden");
  } else {
    els.warningsBox.classList.add("hidden");
  }

  els.calcTabIndicator.textContent = `${page.index}.1`;
  els.calcDocLabel.textContent = page.title;
  els.calcByteLabel.textContent = `${page.charCount} zn.`;

  els.calcScreen.innerHTML = "";
  const frag = document.createDocumentFragment();
  for (const lineRuns of page.lines) {
    const row = document.createElement("div");
    row.className = "calc-line";
    if (lineRuns.length === 1 && lineRuns[0].text === "") {
      row.innerHTML = "&nbsp;";
    } else {
      for (const run of lineRuns) {
        if (run.kind === "sub") {
          const sub = document.createElement("sub");
          sub.className = "calc-run-sub";
          sub.textContent = run.text;
          row.append(sub);
        } else if (run.kind === "sup") {
          const sup = document.createElement("sup");
          sup.className = "calc-run-sup";
          sup.textContent = run.text;
          row.append(sup);
        } else if (run.kind === "math") {
          const span = document.createElement("span");
          span.className = "calc-run-math";
          if (run.rawFormula) {
            renderMathFormulaToContainer(run.rawFormula, span);
          } else {
            span.textContent = run.text;
          }
          row.append(span);
        } else {
          const span = document.createElement("span");
          if (run.kind === "heading") span.className = "calc-run-heading";
          span.textContent = run.text;
          row.append(span);
        }
      }
    }
    frag.append(row);
  }
  els.calcScreen.append(frag);
  els.calcScreen.scrollTop = 0;

  if (res.pages.length > 1) {
    els.pagePager.classList.remove("hidden");
    els.pageLabel.textContent = `Karta ${page.index} z ${res.pages.length}`;
    els.prevPageBtn.disabled = pageIdx === 0;
    els.nextPageBtn.disabled = pageIdx >= res.pages.length - 1;
  } else {
    els.pagePager.classList.add("hidden");
  }
}

async function processQueueEntry(entry: QueueEntry): Promise<void> {
  const mySeq = ++state.globalSeq;
  entry.runSeq = mySeq;
  entry.status = "converting";
  entry.error = undefined;
  renderQueue();

  try {
    const options = getOptions();
    if (entry.customText !== undefined) {
      const textRes = convertTextToTns(entry.customText, {
        ...options,
        documentName: entry.sourceName,
      });
      if (entry.runSeq !== mySeq) return;
      entry.result = {
        ...textRes,
        detectedFormat: entry.result?.detectedFormat ?? "txt",
        encoding: entry.result?.encoding,
        warnings: textRes.warnings,
      };
    } else if (entry.sourceBytes) {
      const fileRes = await convertFileToTns(entry.sourceName, entry.sourceBytes, options);
      if (entry.runSeq !== mySeq) return;
      entry.result = fileRes;
    }
    entry.status = "ready";
  } catch (err) {
    if (entry.runSeq !== mySeq) return;
    entry.status = "error";
    entry.error = err instanceof Error ? err.message : String(err);
  }
  renderQueue();
  renderPreview();
}

async function upsertManualEntry(switchToPreviewOnMobile: boolean): Promise<void> {
  const title = els.manualTitle.value.trim() || "moje_notatki";
  const text = els.manualText.value;
  let entry = state.manualEntryId
    ? state.queue.find((q) => q.id === state.manualEntryId)
    : undefined;

  if (!entry) {
    entry = {
      id: `${Date.now()}-manual`,
      sourceName: title,
      customText: text,
      isManualDraft: true,
      runSeq: 0,
      status: "converting",
    };
    state.queue.push(entry);
    state.manualEntryId = entry.id;
  } else {
    entry.sourceName = title;
    entry.customText = text;
  }

  state.selectedId = entry.id;
  await processQueueEntry(entry);

  if (switchToPreviewOnMobile && window.innerWidth < 920) {
    setMobileTab("preview");
  }
}

function scheduleLiveManualPreview(): void {
  if (state.livePreviewTimer) window.clearTimeout(state.livePreviewTimer);
  if (!state.manualEntryId && !els.manualText.value.trim()) return;
  state.livePreviewTimer = window.setTimeout(() => {
    void upsertManualEntry(false);
  }, 240);
}

async function addFilesToQueue(files: Array<{ name: string; bytes: Uint8Array }>): Promise<void> {
  if (files.length === 0) return;
  const entries: QueueEntry[] = files.map((f, i) => ({
    id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
    sourceName: f.name,
    sourceBytes: f.bytes,
    runSeq: 0,
    status: "converting",
  }));

  state.queue.push(...entries);
  state.selectedId = entries[0].id;
  state.currentPageIdx = 0;
  closeEditDrawer();
  setMode("files");
  renderQueue();

  for (const entry of entries) {
    await processQueueEntry(entry);
  }

  if (window.innerWidth < 920 && entries[0].status === "ready") {
    setMobileTab("preview");
  }
}

async function reprocessAllWithCurrentOptions(): Promise<void> {
  saveSettingsToStorage();
  for (const entry of state.queue) {
    await processQueueEntry(entry);
  }
}

function initTheme(): void {
  const saved = localStorage.getItem(STORAGE_KEYS.theme);
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const theme = saved === "dark" || (!saved && prefersDark) ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
  els.themeToggleBtn.textContent = theme === "dark" ? "Jasny" : "Ciemny";
  void syncNativeThemeBar(theme);
}

const handleQuickSymbolRequest = (symbolId: string) => {
  const sym = TI_SYMBOLS.find((s) => s.id === symbolId);
  if (sym) insertSymbolIntoActiveEditor(sym);
};

const manualEditor = new VisualMathEditor({
  host: els.manualVisualHost,
  toolbarHost: els.manualVisualToolbar,
  rawTextarea: els.manualText,
  placeholder: "Wpisz tekst lub wstaw ułamek a/b",
  onChange: () => {
    state.activeEditor = "manual";
    persistDraft();
    scheduleLiveManualPreview();
  },
  onRequestSymbol: handleQuickSymbolRequest,
});

const editEditor = new VisualMathEditor({
  host: els.editVisualHost,
  toolbarHost: els.editVisualToolbar,
  rawTextarea: els.editExtractedArea,
  placeholder: "Edytuj treść dokumentu",
  onChange: () => {
    state.activeEditor = "editDrawer";
  },
  onRequestSymbol: handleQuickSymbolRequest,
});

function syncModeButtonLabel(editor: VisualMathEditor, btn: HTMLButtonElement): void {
  const isRaw = editor.getMode() === "raw";
  btn.textContent = isRaw ? "Kalkulator 2D" : "Kod LaTeX";
}

function bindEvents(): void {
  const runtime = detectRuntime();
  els.runtimeBadge.textContent =
    runtime === "electron" ? "Desktop PC" : runtime === "android" ? "Android" : "Offline";

  // Android document pickers grey out custom extensions (.tdp/.tns/.md) if accept lists unknown suffixes
  if (runtime === "android") {
    els.fileInput.removeAttribute("accept");
  }

  els.themeToggleBtn.onclick = () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem(STORAGE_KEYS.theme, next);
    els.themeToggleBtn.textContent = next === "dark" ? "Jasny" : "Ciemny";
    void syncNativeThemeBar(next);
  };

  for (const tabBtn of els.mobileTabs) {
    tabBtn.onclick = () => setMobileTab(tabBtn.dataset.tab === "preview" ? "preview" : "input");
  }
  for (const modeBtn of els.modeBtns) {
    modeBtn.onclick = () => setMode(modeBtn.dataset.mode === "text" ? "text" : "files");
  }

  const openFilePicker = async () => {
    if (runtime === "electron" && window.electronApi) {
      const files = await window.electronApi.openFilesDialog();
      await addFilesToQueue(files);
    } else {
      els.fileInput.click();
    }
  };

  els.pickFilesBtn.onclick = (ev) => {
    ev.stopPropagation();
    void openFilePicker();
  };
  els.dropzone.onclick = () => void openFilePicker();
  els.dropzone.onkeydown = (ev) => {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault();
      void openFilePicker();
    }
  };

  els.fileInput.onchange = async () => {
    const fileList = els.fileInput.files;
    if (!fileList || fileList.length === 0) return;
    try {
      const loaded: Array<{ name: string; bytes: Uint8Array }> = [];
      for (const f of Array.from(fileList)) {
        const buf = new Uint8Array(await f.arrayBuffer());
        loaded.push({ name: f.name, bytes: buf });
      }
      els.fileInput.value = "";
      await addFilesToQueue(loaded);
    } catch (err) {
      els.fileInput.value = "";
      showToast(`Nie udało się wczytać pliku: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  els.dropzone.ondragover = (ev) => {
    ev.preventDefault();
    els.dropzone.classList.add("is-dragover");
  };
  els.dropzone.ondragleave = () => els.dropzone.classList.remove("is-dragover");
  els.dropzone.ondrop = async (ev) => {
    ev.preventDefault();
    els.dropzone.classList.remove("is-dragover");
    const fileList = ev.dataTransfer?.files;
    if (!fileList || fileList.length === 0) return;
    try {
      const loaded: Array<{ name: string; bytes: Uint8Array }> = [];
      for (const f of Array.from(fileList)) {
        loaded.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
      }
      await addFilesToQueue(loaded);
    } catch (err) {
      showToast(`Błąd odczytu upuszczonego pliku: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  if (runtime === "electron" && window.electronApi?.onOpenExternalFiles) {
    window.electronApi.onOpenExternalFiles((files) => {
      void addFilesToQueue(files);
    });
  }

  els.clearQueueBtn.onclick = () => {
    state.queue = [];
    state.selectedId = null;
    state.manualEntryId = null;
    state.currentPageIdx = 0;
    closeEditDrawer();
    renderQueue();
    renderPreview();
  };

  els.saveAllBtn.onclick = async () => {
    try {
      const items = state.queue
        .filter((q) => q.status === "ready" && q.result)
        .map((q) => ({ name: q.result!.outputFileName, bytes: q.result!.tnsBytes }));
      const res = await saveBatchTnsOutput(items);
      showToast(res.message);
    } catch (err) {
      showToast(`Błąd zapisu: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  els.manualModeToggleBtn.onclick = () => {
    manualEditor.setMode(manualEditor.getMode() === "visual" ? "raw" : "visual");
    syncModeButtonLabel(manualEditor, els.manualModeToggleBtn);
    manualEditor.focus();
  };

  els.editModeToggleBtn.onclick = () => {
    editEditor.setMode(editEditor.getMode() === "visual" ? "raw" : "visual");
    syncModeButtonLabel(editEditor, els.editModeToggleBtn);
    editEditor.focus();
  };

  els.manualTitle.addEventListener("input", () => {
    persistDraft();
    scheduleLiveManualPreview();
  });

  els.insertSampleBtn.onclick = () => {
    els.manualTitle.value = "kinematyka_wzory";
    manualEditor.setValue(SAMPLE_POLISH_NOTE);
    syncModeButtonLabel(manualEditor, els.manualModeToggleBtn);
    persistDraft();
    void upsertManualEntry(false);
  };

  els.convertTextBtn.onclick = async () => {
    els.manualText.value = manualEditor.getValue();
    state.currentPageIdx = 0;
    await upsertManualEntry(true);
    showToast("Gotowe — sprawdź podgląd i zapisz plik .tns");
  };

  els.toggleSymbolPanelBtn.onclick = () => {
    setSymbolPanelExpanded(!state.symbolPanelExpanded);
  };
  els.collapseSymbolPanelBtn.onclick = () => {
    setSymbolPanelExpanded(!state.symbolPanelExpanded);
  };

  els.symbolSearchInput.addEventListener("input", () => {
    state.symbolQuery = els.symbolSearchInput.value;
    els.clearSymbolSearchBtn.classList.toggle("hidden", state.symbolQuery.length === 0);
    renderSymbolGrid();
  });
  els.clearSymbolSearchBtn.onclick = () => {
    state.symbolQuery = "";
    els.symbolSearchInput.value = "";
    els.clearSymbolSearchBtn.classList.add("hidden");
    renderSymbolGrid();
    els.symbolSearchInput.focus();
  };

  for (const catBtn of els.symbolCategoryTabs) {
    catBtn.onclick = () => {
      state.symbolCategory = (catBtn.dataset.cat as SymbolCategoryId | "all") || "all";
      for (const b of els.symbolCategoryTabs) {
        b.classList.toggle("is-active", b === catBtn);
      }
      renderSymbolGrid();
    };
  }

  for (const ctrl of [
    els.optFontSize,
    els.optWrapWidth,
    els.optMathMode,
    els.optMaxChars,
    els.optStyleHeadings,
  ]) {
    ctrl.onchange = () => void reprocessAllWithCurrentOptions();
  }

  els.saveTnsBtn.onclick = async () => {
    const entry = getSelectedEntry();
    if (!entry?.result) return;
    try {
      const res = await saveTnsOutput(entry.result.outputFileName, entry.result.tnsBytes);
      showToast(res.message);
    } catch (err) {
      showToast(`Błąd zapisu: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  els.shareTnsBtn.onclick = async () => {
    const entry = getSelectedEntry();
    if (!entry?.result) return;
    try {
      const res = await shareTnsOutput(entry.result.outputFileName, entry.result.tnsBytes);
      showToast(res.message);
    } catch (err) {
      showToast(`Błąd udostępniania: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  els.editExtractedBtn.onclick = () => {
    const entry = getSelectedEntry();
    if (!entry?.result) return;
    editEditor.setValue(entry.result.extractedText);
    syncModeButtonLabel(editEditor, els.editModeToggleBtn);
    els.editDrawer.classList.remove("hidden");
    dockSymbolPanel("edit");
    state.activeEditor = "editDrawer";
    editEditor.focus();
  };

  els.cancelEditBtn.onclick = () => {
    closeEditDrawer();
    state.activeEditor = "manual";
  };

  els.applyEditBtn.onclick = async () => {
    const entry = getSelectedEntry();
    if (!entry) return;
    entry.customText = editEditor.getValue();
    if (entry.isManualDraft) {
      manualEditor.setValue(entry.customText);
      syncModeButtonLabel(manualEditor, els.manualModeToggleBtn);
      persistDraft();
    }
    closeEditDrawer();
    state.activeEditor = "manual";
    await processQueueEntry(entry);
    showToast("Zaktualizowano plik .tns");
  };

  els.prevPageBtn.onclick = () => {
    if (state.currentPageIdx > 0) {
      state.currentPageIdx--;
      renderPreview();
    }
  };
  els.nextPageBtn.onclick = () => {
    const entry = getSelectedEntry();
    if (entry?.result && state.currentPageIdx < entry.result.pages.length - 1) {
      state.currentPageIdx++;
      renderPreview();
    }
  };
}

function initUpdateCheck(): void {
  // __APP_VERSION__ comes from vite `define`; it is absent under vitest/node,
  // so the check (and its network fetch) only runs in the real built app.
  if (currentVersion() === null) return;
  const banner = byId<HTMLDivElement>("updateBanner");
  const text = byId<HTMLSpanElement>("updateBannerText");
  const installBtn = byId<HTMLButtonElement>("updateInstallBtn");
  const dismissBtn = byId<HTMLButtonElement>("updateDismissBtn");
  void fetchLatestUpdate()
    .then((update) => {
      if (!update) return;
      text.textContent = `Dostępna nowa wersja ${update.version}`;
      installBtn.onclick = () => {
        const url = resolveUpdateDownloadUrl(
          update,
          detectRuntime(),
          window.electronApi?.platform
        );
        void openExternalUrl(url);
      };
      dismissBtn.onclick = () => banner.classList.add("hidden");
      banner.classList.remove("hidden");
    })
    .catch(() => undefined); // brak sieci — aplikacja działa offline bez komunikatu
}

initTheme();
loadSavedState();
manualEditor.setValue(els.manualText.value);
syncModeButtonLabel(manualEditor, els.manualModeToggleBtn);
setSymbolPanelExpanded(state.symbolPanelExpanded);
bindEvents();
renderRecentSymbols();
renderSymbolGrid();
renderQueue();
renderPreview();
initUpdateCheck();

if (els.manualText.value.trim().length > 0) {
  void upsertManualEntry(false);
}
