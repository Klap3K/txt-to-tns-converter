import { describe, expect, it } from "vitest";
import {
  currentVersion,
  isNewerVersion,
  RELEASES_PAGE,
  resolveUpdateDownloadUrl,
  type UpdateInfo,
} from "../src/ui/update-check";

describe("update-check", () => {
  it("detects strictly newer versions and ignores equal/older/prerelease tags", () => {
    expect(isNewerVersion("1.4.0", "1.3.0")).toBe(true);
    expect(isNewerVersion("v1.4.1", "1.4.0")).toBe(true);
    expect(isNewerVersion("2.0", "1.9.9")).toBe(true);
    expect(isNewerVersion("1.3.0", "1.3.0")).toBe(false);
    expect(isNewerVersion("1.2.9", "1.3.0")).toBe(false);
    expect(isNewerVersion("v1.3.0-beta.1", "1.3.0")).toBe(false);
  });

  it("has no app version outside a vite build, so the update check stays disabled in tests", () => {
    expect(currentVersion()).toBeNull();
  });

  it("resolves direct installer URL for Android and Windows Electron, falling back to releases page", () => {
    const update: UpdateInfo = {
      version: "1.3.1",
      apkUrl: "https://example.com/app.apk",
      winSetupUrl: "https://example.com/setup.exe",
      releaseUrl: RELEASES_PAGE,
    };
    expect(resolveUpdateDownloadUrl(update, "android")).toBe("https://example.com/app.apk");
    expect(resolveUpdateDownloadUrl(update, "electron", "win32")).toBe("https://example.com/setup.exe");
    expect(resolveUpdateDownloadUrl(update, "electron", "linux")).toBe(RELEASES_PAGE);
    expect(resolveUpdateDownloadUrl(update, "browser")).toBe(RELEASES_PAGE);

    const noAssets: UpdateInfo = {
      version: "1.3.1",
      apkUrl: null,
      winSetupUrl: null,
      releaseUrl: RELEASES_PAGE,
    };
    expect(resolveUpdateDownloadUrl(noAssets, "android")).toBe(RELEASES_PAGE);
    expect(resolveUpdateDownloadUrl(noAssets, "electron", "win32")).toBe(RELEASES_PAGE);
  });
});
