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

  it("searches symbols with Polish/English aliases, inserts at caret, restores focus, and persists recently used", async () => {
    await import("../src/ui/main");

    document.querySelector<HTMLButtonElement>('.mode-btn[data-mode="text"]')!.click();
    const textarea = document.getElementById("manualText") as HTMLTextAreaElement;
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
  });

  it("wraps selection with root or converts selected text to superscript/subscript", async () => {
    await import("../src/ui/main");

    document.querySelector<HTMLButtonElement>('.mode-btn[data-mode="text"]')!.click();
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
