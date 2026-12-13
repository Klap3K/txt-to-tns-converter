import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";

export interface ElectronBridgeApi {
  platform: string;
  openFilesDialog: () => Promise<Array<{ name: string; bytes: Uint8Array }>>;
  saveTnsFile: (defaultName: string, bytes: Uint8Array) => Promise<{ saved: boolean; path?: string }>;
  saveBatchTns: (
    files: Array<{ name: string; bytes: Uint8Array }>
  ) => Promise<{ savedCount: number; folder?: string }>;
  openExternal?: (url: string) => Promise<boolean>;
  onOpenExternalFiles?: (cb: (files: Array<{ name: string; bytes: Uint8Array }>) => void) => void;
}

declare global {
  interface Window {
    electronApi?: ElectronBridgeApi;
  }
}

export type RuntimeTarget = "electron" | "android" | "browser";

export function detectRuntime(): RuntimeTarget {
  if (typeof window !== "undefined" && window.electronApi) {
    return "electron";
  }
  if (Capacitor.isNativePlatform()) {
    return "android";
  }
  return "browser";
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export interface SaveResult {
  ok: boolean;
  message: string;
}

function isCanceledError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return msg.includes("cancel") || msg.includes("abort") || msg.includes("dismiss");
}

function buildUniqueTnsName(fileName: string): string {
  const stem = fileName.replace(/\.tns$/i, "");
  const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  return `${stem}_${stamp}.tns`;
}

/**
 * Syncs Android system status/navigation bar icon contrast with the active app theme.
 */
export async function syncNativeThemeBar(theme: "light" | "dark"): Promise<void> {
  const metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.content = theme === "dark" ? "#11151c" : "#eef1f4";
  }
  if (detectRuntime() !== "android") return;
  try {
    const capAny = Capacitor as unknown as {
      Plugins?: { SystemBars?: { setStyle?: (opts: { style: string }) => Promise<void> } };
    };
    await capAny.Plugins?.SystemBars?.setStyle?.({
      style: theme === "dark" ? "DARK" : "LIGHT",
    });
  } catch {
    // Ignore on unsupported older Android WebViews
  }
}

/**
 * Saves a generated .tns file using the native platform API (Electron save dialog, Android Filesystem/Documents, or fallback download).
 */
export async function saveTnsOutput(fileName: string, bytes: Uint8Array): Promise<SaveResult> {
  const runtime = detectRuntime();

  if (runtime === "electron" && window.electronApi) {
    const res = await window.electronApi.saveTnsFile(fileName, bytes);
    if (!res.saved) {
      return { ok: false, message: "Anulowano zapis pliku." };
    }
    return {
      ok: true,
      message: res.path ? `Zapisano: ${res.path}` : `Zapisano plik ${fileName}`,
    };
  }

  if (runtime === "android") {
    const base64 = uint8ToBase64(bytes);
    const targetPath = `TXT-to-TNS/${fileName}`;
    try {
      await Filesystem.writeFile({
        path: targetPath,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      return {
        ok: true,
        message: `Zapisano w Dokumenty/${targetPath}`,
      };
    } catch {
      // On Android 11+ scoped storage, a stale file with the same name from a previous install can block overwrite
      const uniquePath = `TXT-to-TNS/${buildUniqueTnsName(fileName)}`;
      try {
        await Filesystem.writeFile({
          path: uniquePath,
          data: base64,
          directory: Directory.Documents,
          recursive: true,
        });
        return {
          ok: true,
          message: `Zapisano w Dokumenty/${uniquePath}`,
        };
      } catch {
        // Fallback to app cache + native Share Sheet so the user can save anywhere
        try {
          const cacheRes = await Filesystem.writeFile({
            path: fileName,
            data: base64,
            directory: Directory.Cache,
          });
          await Share.share({
            title: fileName,
            text: "Plik .tns gotowy na kalkulator TI-Nspire",
            url: cacheRes.uri,
            dialogTitle: "Zapisz lub wyślij plik .tns",
          });
          return {
            ok: true,
            message: `Udostępniono plik ${fileName}`,
          };
        } catch (shareErr) {
          if (isCanceledError(shareErr)) {
            return { ok: false, message: "Anulowano zapis / udostępnianie pliku." };
          }
          const reason = shareErr instanceof Error ? shareErr.message : String(shareErr);
          return { ok: false, message: `Nie udało się zapisać pliku: ${reason}` };
        }
      }
    }
  }

  // Fallback for local preview / DevTools testing
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { ok: true, message: `Pobrano ${fileName}` };
}

/**
 * Shares a generated .tns file via Android native Share Sheet (or saves on desktop).
 */
export async function shareTnsOutput(fileName: string, bytes: Uint8Array): Promise<SaveResult> {
  const runtime = detectRuntime();
  if (runtime === "android") {
    try {
      const base64 = uint8ToBase64(bytes);
      const written = await Filesystem.writeFile({
        path: fileName,
        data: base64,
        directory: Directory.Cache,
      });
      await Share.share({
        title: fileName,
        text: "Przekonwertowany dokument .tns dla TI-Nspire",
        url: written.uri,
        dialogTitle: "Wyślij plik .tns",
      });
      return { ok: true, message: `Udostępniono plik ${fileName}` };
    } catch (err) {
      if (isCanceledError(err)) {
        return { ok: false, message: "Anulowano udostępnianie." };
      }
      const reason = err instanceof Error ? err.message : String(err);
      return { ok: false, message: `Błąd udostępniania: ${reason}` };
    }
  }
  return saveTnsOutput(fileName, bytes);
}

/**
 * Saves multiple converted .tns files at once.
 */
export async function saveBatchTnsOutput(
  items: Array<{ name: string; bytes: Uint8Array }>
): Promise<SaveResult> {
  if (items.length === 0) {
    return { ok: false, message: "Brak plików do zapisania." };
  }
  const runtime = detectRuntime();
  if (runtime === "electron" && window.electronApi) {
    const res = await window.electronApi.saveBatchTns(items);
    if (res.savedCount === 0) {
      return { ok: false, message: "Anulowano zapis zbiorczy." };
    }
    return {
      ok: true,
      message: res.folder
        ? `Zapisano ${res.savedCount} plików .tns w folderze ${res.folder}`
        : `Zapisano ${res.savedCount} plików .tns`,
    };
  }

  if (runtime === "android") {
    let saved = 0;
    for (const item of items) {
      const base64 = uint8ToBase64(item.bytes);
      const targetPath = `TXT-to-TNS/${item.name}`;
      try {
        await Filesystem.writeFile({
          path: targetPath,
          data: base64,
          directory: Directory.Documents,
          recursive: true,
        });
        saved++;
      } catch {
        try {
          await Filesystem.writeFile({
            path: `TXT-to-TNS/${buildUniqueTnsName(item.name)}`,
            data: base64,
            directory: Directory.Documents,
            recursive: true,
          });
          saved++;
        } catch {
          // Stop batch without spamming multiple Share dialogs
          break;
        }
      }
    }
    if (saved === 0) {
      return {
        ok: false,
        message: "Brak dostępu do folderu Dokumenty — zapisz lub wyślij pojedyncze pliki.",
      };
    }
    return {
      ok: true,
      message: `Zapisano ${saved}/${items.length} plików w Dokumenty/TXT-to-TNS/`,
    };
  }

  let saved = 0;
  for (const item of items) {
    const res = await saveTnsOutput(item.name, item.bytes);
    if (res.ok) saved++;
  }
  return {
    ok: saved > 0,
    message: `Zapisano ${saved}/${items.length} plików .tns`,
  };
}

/**
 * Opens an HTTPS URL in the system browser (using Electron IPC when available,
 * so the desktop app window never navigates away or opens an Electron popup).
 */
export async function openExternalUrl(url: string): Promise<void> {
  if (detectRuntime() === "electron" && window.electronApi?.openExternal) {
    await window.electronApi.openExternal(url);
    return;
  }
  const win = window.open(url, "_blank");
  if (!win) {
    window.location.href = url;
  }
}
