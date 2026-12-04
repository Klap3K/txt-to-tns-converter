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
      // Fallback to app external/cache + share sheet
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
    return { ok: true, message: `Otwarto okno udostępniania dla ${fileName}` };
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

  let saved = 0;
  for (const item of items) {
    const res = await saveTnsOutput(item.name, item.bytes);
    if (res.ok) saved++;
  }
  return {
    ok: saved > 0,
    message:
      runtime === "android"
        ? `Zapisano ${saved}/${items.length} plików w Dokumenty/TXT-to-TNS/`
        : `Zapisano ${saved}/${items.length} plików .tns`,
  };
}
