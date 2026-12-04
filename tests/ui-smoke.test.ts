// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

describe("UI Smoke & End-to-End Flow", () => {
  beforeEach(() => {
    const html = fs.readFileSync(path.resolve(__dirname, "../src/index.html"), "utf8");
    document.documentElement.innerHTML = html;
    localStorage.clear();
    vi.resetModules();
  });

  it("mounts UI, converts pasted sample notes, and renders TI-Nspire preview screen", async () => {
    await import("../src/ui/main");

    // Switch to manual text tab
    const textTab = document.querySelector<HTMLButtonElement>('.mode-btn[data-mode="text"]')!;
    textTab.click();

    // Insert sample and convert
    const sampleBtn = document.getElementById("insertSampleBtn") as HTMLButtonElement;
    sampleBtn.click();

    const convertBtn = document.getElementById("convertTextBtn") as HTMLButtonElement;
    convertBtn.click();

    // Allow async conversion microtasks to settle
    await new Promise((r) => setTimeout(r, 30));

    expect(document.getElementById("previewTitle")!.textContent).toBe("kinematyka_wzory.tns");
    expect(document.getElementById("calcDocLabel")!.textContent).toBe("kinematyka_wzory");
    expect(document.getElementById("calcScreen")!.textContent).toContain("Kinematyka i Dynamika");
    expect(document.querySelector(".calc-run-heading")?.textContent).toContain("Kinematyka");
    expect(document.querySelector(".calc-run-math")).not.toBeNull();
    expect(document.getElementById("exportActions")!.classList.contains("hidden")).toBe(false);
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
    await new Promise((r) => setTimeout(r, 30));

    expect(document.querySelector(".calc-run-math")).not.toBeNull();

    const mathSelect = document.getElementById("optMathMode") as HTMLSelectElement;
    mathSelect.value = "plain";
    mathSelect.dispatchEvent(new Event("change"));
    await new Promise((r) => setTimeout(r, 30));

    expect(document.querySelector(".calc-run-math")).toBeNull();
  });
});
