// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

describe("UI Smoke, Symbol Panel & End-to-End Flow", () => {
  beforeEach(() => {
    const html = fs.readFileSync(path.resolve(__dirname, "../src/index.html"), "utf8");
    document.documentElement.innerHTML = html;
    localStorage.clear();
    vi.resetModules();
  });

  it("mounts UI, converts pasted sample notes, and renders TI-Nspire preview screen with subscripts", async () => {
    await import("../src/ui/main");

    const textTab = document.querySelector<HTMLButtonElement>('.mode-btn[data-mode="text"]')!;
    textTab.click();

    const sampleBtn = document.getElementById("insertSampleBtn") as HTMLButtonElement;
    sampleBtn.click();

    const convertBtn = document.getElementById("convertTextBtn") as HTMLButtonElement;
    convertBtn.click();

    await new Promise((r) => setTimeout(r, 40));

    expect(document.getElementById("previewTitle")!.textContent).toBe("kinematyka_wzory.tns");
    expect(document.getElementById("calcDocLabel")!.textContent).toBe("kinematyka_wzory");
    expect(document.getElementById("calcScreen")!.textContent).toContain("Kinematyka i Dynamika");
    expect(document.querySelector(".calc-run-heading")?.textContent).toContain("Kinematyka");
    expect(document.querySelector(".calc-run-math")).not.toBeNull();
    expect(document.querySelector(".calc-run-sub")).not.toBeNull();
    expect(document.getElementById("exportActions")!.classList.contains("hidden")).toBe(false);
  });

  it("renders calculator 2D fractions with editable top/bottom fields and prioritizes 'uł' -> ułamek", async () => {
    await import("../src/ui/main");

    document.querySelector<HTMLButtonElement>('.mode-btn[data-mode="text"]')!.click();

    // Type "C=" into the visual calculator editor
    const lineInput = document.querySelector<HTMLTextAreaElement>("#manualVisualHost .ve-line-input")!;
    expect(lineInput).not.toBeNull();
    lineInput.value = "C=";
    lineInput.focus();
    lineInput.setSelectionRange(2, 2);
    lineInput.dispatchEvent(new Event("input"));

    // Search "Uł" — fraction must rank #1 above omega/pulsacja
    const searchInput = document.getElementById("symbolSearchInput") as HTMLInputElement;
    searchInput.value = "Uł";
    searchInput.dispatchEvent(new Event("input"));
    const firstMatch = document.querySelector<HTMLButtonElement>("#symbolGrid .symbol-item")!;
    expect(firstMatch.dataset.symbolId).toBe("op-frac");

    // Click ułamek -> creates visual stacked .ve-frac with top (numerator) focused
    firstMatch.click();
    const fracEl = document.querySelector("#manualVisualHost .ve-frac")!;
    expect(fracEl).not.toBeNull();

    const numInput = fracEl.querySelector<HTMLInputElement>(".ve-frac-num input")!;
    const denInput = fracEl.querySelector<HTMLInputElement>(".ve-frac-den input")!;
    expect(document.activeElement).toBe(numInput);

    // Type numerator "2", jump down to denominator via ↓ Dół toolbar/key, type "3"
    numInput.value = "2";
    numInput.dispatchEvent(new Event("input"));
    numInput.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement).toBe(denInput);

    denInput.value = "3";
    denInput.dispatchEvent(new Event("input"));

    const rawTextarea = document.getElementById("manualText") as HTMLTextAreaElement;
    expect(rawTextarea.value).toBe("C=\\frac{2}{3}");

    // Convert and verify preview renders stacked 2D fraction
    document.getElementById("convertTextBtn")!.click();
    await new Promise((r) => setTimeout(r, 40));

    const calcFrac = document.querySelector("#calcScreen .ti2d-frac")!;
    expect(calcFrac).not.toBeNull();
    expect(calcFrac.querySelector(".ti2d-frac-num")!.textContent).toBe("2");
    expect(calcFrac.querySelector(".ti2d-frac-den")!.textContent).toBe("3");
  });

  it("supports raw LaTeX mode, searches aliases, inserts at caret, restores focus, and docks panel into edit drawer", async () => {
    await import("../src/ui/main");

    document.querySelector<HTMLButtonElement>('.mode-btn[data-mode="text"]')!.click();
    const modeToggle = document.getElementById("manualModeToggleBtn") as HTMLButtonElement;
    modeToggle.click(); // Switch to raw LaTeX mode

    const textarea = document.getElementById("manualText") as HTMLTextAreaElement;
    expect(textarea.classList.contains("hidden")).toBe(false);
    textarea.value = "Wzór: C = 10 F";
    textarea.focus();
    textarea.setSelectionRange(13, 13);
    textarea.dispatchEvent(new Event("keyup"));

    // Search for "mikro"
    const searchInput = document.getElementById("symbolSearchInput") as HTMLInputElement;
    searchInput.value = "mikro";
    searchInput.dispatchEvent(new Event("input"));

    const muBtn = document.querySelector<HTMLButtonElement>('.symbol-item[data-symbol-id="gr-mu"]')!;
    expect(muBtn).not.toBeNull();
    muBtn.click();

    // Inserted exactly at position 13 (before 'F') and focus restored to textarea
    expect(textarea.value).toBe("Wzór: C = 10 μF");
    expect(document.activeElement).toBe(textarea);
    expect(textarea.selectionStart).toBe(14);

    // Recent symbols section became visible and persisted in localStorage
    const recentWrap = document.getElementById("recentSymbolsWrap")!;
    expect(recentWrap.classList.contains("hidden")).toBe(false);
    expect(recentWrap.textContent).toContain("μ");
    expect(JSON.parse(localStorage.getItem("txt-to-tns-recent-symbols") || "[]")).toContain("gr-mu");

    // Convert and open editDrawer -> symbolPanel docks inside editDrawer for mobile editing
    document.getElementById("convertTextBtn")!.click();
    await new Promise((r) => setTimeout(r, 40));

    document.getElementById("editExtractedBtn")!.click();
    expect(document.getElementById("editSymbolMount")!.contains(document.getElementById("symbolPanel")!)).toBe(true);
    document.getElementById("cancelEditBtn")!.click();
    expect(document.getElementById("textSymbolMount")!.contains(document.getElementById("symbolPanel")!)).toBe(true);
  });

  it("wraps selection with root or converts selected text to superscript/subscript", async () => {
    await import("../src/ui/main");

    document.querySelector<HTMLButtonElement>('.mode-btn[data-mode="text"]')!.click();
    document.getElementById("manualModeToggleBtn")!.click();

    const textarea = document.getElementById("manualText") as HTMLTextAreaElement;
    textarea.value = "x+1 oraz 2";
    textarea.focus();
    textarea.setSelectionRange(0, 3);
    textarea.dispatchEvent(new Event("select"));

    document.querySelector<HTMLButtonElement>('.symbol-item[data-symbol-id="op-sqrt"]')!.click();
    expect(textarea.value).toBe("√(x+1) oraz 2");

    // Select "2" at the end and convert to superscript
    const len = textarea.value.length;
    textarea.setSelectionRange(len - 1, len);
    textarea.dispatchEvent(new Event("select"));
    document.querySelector<HTMLButtonElement>('.symbol-item[data-symbol-id="scr-action-sup"]')!.click();
    expect(textarea.value).toBe("√(x+1) oraz ²");
  });

  it("toggles superscript/subscript like Word and keeps a degree slot on roots", async () => {
    await import("../src/ui/main");

    document.querySelector<HTMLButtonElement>('.mode-btn[data-mode="text"]')!.click();
    const lineInput = document.querySelector<HTMLTextAreaElement>("#manualVisualHost .ve-line-input")!;
    lineInput.value = "x";
    lineInput.focus();
    lineInput.setSelectionRange(1, 1);
    lineInput.dispatchEvent(new Event("input"));

    const toolbar = document.getElementById("manualVisualToolbar")!;
    const supBtn = toolbar.querySelector<HTMLButtonElement>('.ve-tool-btn[data-action="sup"]')!;
    const subBtn = toolbar.querySelector<HTMLButtonElement>('.ve-tool-btn[data-action="sub"]')!;
    const rootBtn = toolbar.querySelector<HTMLButtonElement>('.ve-tool-btn[data-action="root"]')!;
    const raw = document.getElementById("manualText") as HTMLTextAreaElement;

    supBtn.click();
    const supInput = document.querySelector<HTMLInputElement>("#manualVisualHost .ve-sup input")!;
    expect(supInput).not.toBeNull();
    expect(document.activeElement).toBe(supInput);
    expect(supBtn.getAttribute("aria-pressed")).toBe("true");

    supInput.value = "2";
    supInput.dispatchEvent(new Event("input"));
    expect(raw.value).toBe("x²");

    // Pressing the active toggle again returns to normal text (Word-style off).
    supBtn.click();
    expect(document.querySelector("#manualVisualHost .ve-sup")).toBeNull();
    expect(raw.value).toBe("x2");

    // Switching to the other toggle on the same box is done in place when inside a script.
    subBtn.click();
    const subInput = document.querySelector<HTMLInputElement>("#manualVisualHost .ve-sub input")!;
    expect(subInput).not.toBeNull();
    expect(subBtn.getAttribute("aria-pressed")).toBe("true");
    supBtn.click();
    expect(document.querySelector("#manualVisualHost .ve-sub")).toBeNull();
    expect(document.querySelector("#manualVisualHost .ve-sup input")).not.toBeNull();
    supBtn.click();
    expect(raw.value).toBe("x2");

    // Roots carry an editable degree field next to the radical.
    rootBtn.click();
    const degInput = document.querySelector<HTMLInputElement>("#manualVisualHost .ve-root-deg input")!;
    const bodyInput = document.querySelector<HTMLInputElement>("#manualVisualHost .ve-root-body input")!;
    expect(degInput).not.toBeNull();
    expect(bodyInput).not.toBeNull();
    degInput.value = "3";
    degInput.dispatchEvent(new Event("input"));
    bodyInput.value = "27";
    bodyInput.dispatchEvent(new Event("input"));
    expect(raw.value).toContain("\\sqrt[3]{27}");
  });

  it("switches theme and toggles math mode on queued entries", async () => {
    await import("../src/ui/main");

    const themeBtn = document.getElementById("themeToggleBtn") as HTMLButtonElement;
    const beforeTheme = document.documentElement.dataset.theme;
    themeBtn.click();
    expect(document.documentElement.dataset.theme).not.toBe(beforeTheme);

    document.querySelector<HTMLButtonElement>('.mode-btn[data-mode="text"]')!.click();
    document.getElementById("insertSampleBtn")!.click();
    document.getElementById("convertTextBtn")!.click();
    await new Promise((r) => setTimeout(r, 40));

    expect(document.querySelector(".calc-run-math")).not.toBeNull();

    const mathSelect = document.getElementById("optMathMode") as HTMLSelectElement;
    mathSelect.value = "plain";
    mathSelect.dispatchEvent(new Event("change"));
    await new Promise((r) => setTimeout(r, 40));

    expect(document.querySelector(".calc-run-math")).toBeNull();
  });
});
