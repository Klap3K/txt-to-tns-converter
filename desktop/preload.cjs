const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronApi", {
  platform: process.platform,
  openFilesDialog: () => ipcRenderer.invoke("dialog:openFiles"),
  saveTnsFile: (defaultName, bytes) => ipcRenderer.invoke("dialog:saveTns", defaultName, bytes),
  saveBatchTns: (items) => ipcRenderer.invoke("dialog:saveBatch", items),
  openExternal: (url) => ipcRenderer.invoke("app:openExternal", url),
  onOpenExternalFiles: (callback) => {
    ipcRenderer.on("app:open-files", (_event, files) => callback(files));
  },
});
