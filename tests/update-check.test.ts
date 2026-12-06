import { describe, expect, it } from "vitest";
import { currentVersion, isNewerVersion } from "../src/ui/update-check";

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
});
