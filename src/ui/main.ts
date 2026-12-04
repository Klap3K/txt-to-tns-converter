import { convertFileToTns, convertTextToTns, type ConversionResult, type ConvertOptions } from "../core/converter";
import {
  detectRuntime,
  saveBatchTnsOutput,
  saveTnsOutput,
  shareTnsOutput,
} from "../platform/bridge";

interface QueueEntry {
  id: string;
  sourceName: string;
  sourceBytes?: Uint8Array;
  customText?: string;
  status: "converting" | "ready" | "error";
  error?: string;
  result?: ConversionResult;
}

const SAMPLE_POLISH_NOTE = `# Kinematyka i Dynamika

1. Prędkość w ruchu jednostajnym:
v = \\frac{\\Delta s}{\\Delta t}

2. Droga w ruchu jednostajnie przyspieszonym:
s = v_0 \\cdot t + \\frac{a \\cdot t^2}{2}

3. Druga zasada dynamiki Newtona:
a = \\frac{F}{m}

# Oznaczenia
s – droga [m]
t – czas [s]
v_0 – prędkość początkowa [m/s]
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
  currentPageIdx: 0,
  toastTimer: 0 as number | undefined,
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
  manualText: byId<HTMLTextAreaElement>("manualText"),
  insertSampleBtn: byId<HTMLButtonElement>("insertSampleBtn"),
  convertTextBtn: byId<HTMLButtonElement>("convertTextBtn"),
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
}

function getSelectedEntry(): QueueEntry | undefined {
  return state.queue.find((q) => q.id === state.selectedId);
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
      els.editDrawer.classList.add("hidden");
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
        const res = await saveTnsOutput(item.result!.outputFileName, item.result!.tnsBytes);
        showToast(res.message);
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
      if (state.selectedId === item.id) {
        state.selectedId = state.queue[0]?.id ?? null;
        state.currentPageIdx = 0;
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
        const span = document.createElement("span");
        if (run.kind === "heading") span.className = "calc-run-heading";
        else if (run.kind === "math") span.className = "calc-run-math";
        span.textContent = run.text;
        row.append(span);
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
      entry.result = {
        ...textRes,
        detectedFormat: entry.result?.detectedFormat ?? "txt",
        encoding: entry.result?.encoding,
        warnings: textRes.warnings,
      };
    } else if (entry.sourceBytes) {
      entry.result = await convertFileToTns(entry.sourceName, entry.sourceBytes, options);
    }
    entry.status = "ready";
  } catch (err) {
    entry.status = "error";
    entry.error = err instanceof Error ? err.message : String(err);
  }
  renderQueue();
  renderPreview();
}

async function addFilesToQueue(files: Array<{ name: string; bytes: Uint8Array }>): Promise<void> {
  if (files.length === 0) return;
  const entries: QueueEntry[] = files.map((f, i) => ({
    id: `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`,
    sourceName: f.name,
    sourceBytes: f.bytes,
    status: "converting",
  }));

  state.queue.push(...entries);
  state.selectedId = entries[0].id;
  state.currentPageIdx = 0;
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
  for (const entry of state.queue) {
    await processQueueEntry(entry);
  }
}

function initTheme(): void {
  const saved = localStorage.getItem("txt-to-tns-theme");
  const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  document.documentElement.dataset.theme = theme;
  els.themeToggleBtn.textContent = theme === "dark" ? "Jasny" : "Ciemny";
}

function bindEvents(): void {
  const runtime = detectRuntime();
  els.runtimeBadge.textContent =
    runtime === "electron" ? "Desktop PC" : runtime === "android" ? "Android" : "Offline";

  els.themeToggleBtn.onclick = () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("txt-to-tns-theme", next);
    els.themeToggleBtn.textContent = next === "dark" ? "Jasny" : "Ciemny";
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
    const loaded: Array<{ name: string; bytes: Uint8Array }> = [];
    for (const f of Array.from(fileList)) {
      const buf = new Uint8Array(await f.arrayBuffer());
      loaded.push({ name: f.name, bytes: buf });
    }
    els.fileInput.value = "";
    await addFilesToQueue(loaded);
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
    const loaded: Array<{ name: string; bytes: Uint8Array }> = [];
    for (const f of Array.from(fileList)) {
      loaded.push({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) });
    }
    await addFilesToQueue(loaded);
  };

  if (runtime === "electron" && window.electronApi?.onOpenExternalFiles) {
    window.electronApi.onOpenExternalFiles((files) => {
      void addFilesToQueue(files);
    });
  }

  els.clearQueueBtn.onclick = () => {
    state.queue = [];
    state.selectedId = null;
    state.currentPageIdx = 0;
    els.editDrawer.classList.add("hidden");
    renderQueue();
    renderPreview();
  };

  els.saveAllBtn.onclick = async () => {
    const items = state.queue
      .filter((q) => q.status === "ready" && q.result)
      .map((q) => ({ name: q.result!.outputFileName, bytes: q.result!.tnsBytes }));
    const res = await saveBatchTnsOutput(items);
    showToast(res.message);
  };

  els.insertSampleBtn.onclick = () => {
    els.manualTitle.value = "kinematyka_wzory";
    els.manualText.value = SAMPLE_POLISH_NOTE;
  };

  els.convertTextBtn.onclick = async () => {
    const title = els.manualTitle.value.trim() || "moje_notatki";
    const entry: QueueEntry = {
      id: `${Date.now()}-manual`,
      sourceName: title,
      customText: els.manualText.value,
      status: "converting",
    };
    state.queue.push(entry);
    state.selectedId = entry.id;
    state.currentPageIdx = 0;
    await processQueueEntry(entry);
    if (window.innerWidth < 920) {
      setMobileTab("preview");
    }
    showToast("Gotowe — sprawdź podgląd i zapisz plik .tns");
  };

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
    const res = await saveTnsOutput(entry.result.outputFileName, entry.result.tnsBytes);
    showToast(res.message);
  };

  els.shareTnsBtn.onclick = async () => {
    const entry = getSelectedEntry();
    if (!entry?.result) return;
    const res = await shareTnsOutput(entry.result.outputFileName, entry.result.tnsBytes);
    showToast(res.message);
  };

  els.editExtractedBtn.onclick = () => {
    const entry = getSelectedEntry();
    if (!entry?.result) return;
    els.editExtractedArea.value = entry.result.extractedText;
    els.editDrawer.classList.remove("hidden");
  };

  els.cancelEditBtn.onclick = () => els.editDrawer.classList.add("hidden");

  els.applyEditBtn.onclick = async () => {
    const entry = getSelectedEntry();
    if (!entry) return;
    entry.customText = els.editExtractedArea.value;
    els.editDrawer.classList.add("hidden");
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

initTheme();
bindEvents();
renderQueue();
renderPreview();
