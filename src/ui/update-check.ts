import type { RuntimeTarget } from "../platform/bridge";

const RELEASES_API = "https://api.github.com/repos/Klap3K/txt-to-tns-converter/releases/latest";

export const RELEASES_PAGE = "https://github.com/Klap3K/txt-to-tns-converter/releases/latest";

export interface UpdateInfo {
  version: string;
  apkUrl: string | null;
  winSetupUrl: string | null;
  releaseUrl: string;
}

// Defined only via vite `define`; in vitest/plain node it stays undefined,
// which callers use to skip the network check.
export function currentVersion(): string | null {
  return typeof __APP_VERSION__ === "undefined" ? null : __APP_VERSION__;
}

export function isNewerVersion(latest: string, current: string): boolean {
  const parts = (v: string) =>
    v
      .replace(/^v/i, "")
      .split("-")[0]
      .split(".")
      .map((n) => Number.parseInt(n, 10) || 0);
  const a = parts(latest);
  const b = parts(current);
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    if (diff !== 0) return diff > 0;
  }
  return false;
}

export async function fetchLatestUpdate(): Promise<UpdateInfo | null> {
  const current = currentVersion();
  if (!current) return null;
  const res = await fetch(RELEASES_API, { headers: { Accept: "application/vnd.github+json" } });
  if (!res.ok) return null;
  const rel = (await res.json()) as {
    tag_name?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };
  if (!rel.tag_name || !isNewerVersion(rel.tag_name, current)) return null;
  const apk = rel.assets?.find((asset) => asset.name?.endsWith(".apk"));
  const winSetup = rel.assets?.find((asset) =>
    asset.name?.toLowerCase().endsWith("-windows-setup.exe")
  );
  return {
    version: rel.tag_name.replace(/^v/i, ""),
    apkUrl: apk?.browser_download_url ?? null,
    winSetupUrl: winSetup?.browser_download_url ?? null,
    releaseUrl: RELEASES_PAGE,
  };
}

export function resolveUpdateDownloadUrl(
  update: UpdateInfo,
  runtime: RuntimeTarget,
  electronPlatform?: string
): string {
  if (runtime === "android") {
    return update.apkUrl ?? update.releaseUrl;
  }
  if (runtime === "electron" && electronPlatform === "win32") {
    return update.winSetupUrl ?? update.releaseUrl;
  }
  return update.releaseUrl;
}
