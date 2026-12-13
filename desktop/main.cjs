const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, shell } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const RENDERER_DIR = path.join(__dirname, "renderer");
const ICON_PATH = path.join(
  __dirname,
  "assets",
  process.platform === "win32" ? "icon.ico" : "icon.png"
);

protocol.registerSchemesAsPrivileged([
  {
    scheme: "app",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

let mainWindow = null;
const pendingOpenPaths = [];

function isAllowedExternalUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl));
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function collectCliFilePaths(argv) {
  const result = [];
  for (const arg of argv.slice(1)) {
    if (!arg || arg.startsWith("-")) continue;
    try {
      if (fs.existsSync(arg) && fs.statSync(arg).isFile()) {
        result.push(arg);
      }
    } catch {
      // Ignore invalid paths
    }
  }
  return result;
}

function readFilesForRenderer(filePaths) {
  return filePaths.map((p) => ({
    name: path.basename(p),
    bytes: new Uint8Array(fs.readFileSync(p)),
  }));
}

function flushPendingFiles() {
  if (!mainWindow || mainWindow.isDestroyed() || pendingOpenPaths.length === 0) return;
  const batch = pendingOpenPaths.splice(0, pendingOpenPaths.length);
  mainWindow.webContents.send("app:open-files", readFilesForRenderer(batch));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 760,
    minWidth: 420,
    minHeight: 560,
    title: "TXT to TNS Converter",
    icon: fs.existsSync(ICON_PATH) ? ICON_PATH : undefined,
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const menu = Menu.buildFromTemplate([
    {
      label: "Plik",
      submenu: [
        {
          label: "Otwórz pliki…",
          accelerator: "CmdOrCtrl+O",
          click: async () => {
            if (!mainWindow) return;
            const res = await dialog.showOpenDialog(mainWindow, {
              title: "Wybierz pliki do konwersji na .tns",
              properties: ["openFile", "multiSelections"],
              filters: [
                {
                  name: "Dokumenty i tekst",
                  extensions: [
                    "txt", "md", "pdf", "docx", "odt", "rtf",
                    "xlsx", "ods", "csv", "tsv", "html", "htm", "tdp", "tns",
                  ],
                },
                { name: "Wszystkie pliki", extensions: ["*"] },
              ],
            });
            if (!res.canceled && res.filePaths.length > 0) {
              mainWindow.webContents.send("app:open-files", readFilesForRenderer(res.filePaths));
            }
          },
        },
        { type: "separator" },
        { role: "quit", label: "Zakończ" },
      ],
    },
    {
      label: "Edycja",
      submenu: [
        { role: "undo", label: "Cofnij" },
        { role: "redo", label: "Ponów" },
        { type: "separator" },
        { role: "cut", label: "Wytnij" },
        { role: "copy", label: "Kopiuj" },
        { role: "paste", label: "Wklej" },
        { role: "selectAll", label: "Zaznacz wszystko" },
      ],
    },
    {
      label: "Widok",
      submenu: [
        { role: "reload", label: "Odśwież" },
        { role: "toggleDevTools", label: "Narzędzia deweloperskie" },
      ],
    },
  ]);
  Menu.setApplicationMenu(menu);

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  mainWindow.loadURL("app://renderer/index.html");
  mainWindow.webContents.on("did-finish-load", () => {
    flushPendingFiles();
  });
}

if (process.platform === "win32") {
  app.setAppUserModelId("io.github.klap3k.txttotns");
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  pendingOpenPaths.push(...collectCliFilePaths(process.argv));

  app.on("second-instance", (_event, argv) => {
    pendingOpenPaths.push(...collectCliFilePaths(argv));
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
      flushPendingFiles();
    }
  });

  app.on("open-file", (event, filePath) => {
    event.preventDefault();
    pendingOpenPaths.push(filePath);
    flushPendingFiles();
  });

  app.whenReady().then(() => {
    protocol.handle("app", (request) => {
      const url = new URL(request.url);
      let relPath = decodeURIComponent(url.pathname).replace(/^\/+/, "");
      if (!relPath) relPath = "index.html";
      const safeRel = path.normalize(relPath).replace(/^(\.\.[/\\])+/, "");
      const target = path.resolve(RENDERER_DIR, safeRel);
      const rootPrefix = RENDERER_DIR.endsWith(path.sep) ? RENDERER_DIR : RENDERER_DIR + path.sep;
      if (target !== RENDERER_DIR && !target.startsWith(rootPrefix)) {
        return new Response("Forbidden", { status: 403 });
      }
      return net.fetch(pathToFileURL(target).toString());
    });

    ipcMain.handle("dialog:openFiles", async () => {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: "Wybierz pliki do konwersji",
        properties: ["openFile", "multiSelections"],
        filters: [
          {
            name: "Dokumenty i tekst",
            extensions: [
              "txt", "md", "pdf", "docx", "odt", "rtf",
              "xlsx", "ods", "csv", "tsv", "html", "htm", "tdp", "tns",
            ],
          },
          { name: "Wszystkie pliki", extensions: ["*"] },
        ],
      });
      if (res.canceled || res.filePaths.length === 0) return [];
      return readFilesForRenderer(res.filePaths);
    });

    ipcMain.handle("dialog:saveTns", async (_event, defaultName, bytes) => {
      const res = await dialog.showSaveDialog(mainWindow, {
        title: "Zapisz plik TI-Nspire (.tns)",
        defaultPath: defaultName,
        filters: [{ name: "TI-Nspire Document", extensions: ["tns"] }],
      });
      if (res.canceled || !res.filePath) {
        return { saved: false };
      }
      fs.writeFileSync(res.filePath, Buffer.from(bytes));
      return { saved: true, path: res.filePath };
    });

    ipcMain.handle("dialog:saveBatch", async (_event, items) => {
      const res = await dialog.showOpenDialog(mainWindow, {
        title: "Wybierz folder docelowy dla plików .tns",
        properties: ["openDirectory", "createDirectory"],
      });
      if (res.canceled || res.filePaths.length === 0) {
        return { savedCount: 0 };
      }
      const dir = res.filePaths[0];
      let savedCount = 0;
      for (const item of items) {
        const safeName = path.basename(item.name);
        fs.writeFileSync(path.join(dir, safeName), Buffer.from(item.bytes));
        savedCount++;
      }
      return { savedCount, folder: dir };
    });

    ipcMain.handle("app:openExternal", async (_event, url) => {
      if (!isAllowedExternalUrl(url)) return false;
      await shell.openExternal(url);
      return true;
    });

    createWindow();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") app.quit();
  });
}
