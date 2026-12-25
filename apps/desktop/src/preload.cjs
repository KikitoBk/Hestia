// The only thing the app's page gets from the computer: a browser beside it.
// Runs in every frame of the window, since Hestia may be inside Alvéa; main.cjs
// checks again who is asking.
const { contextBridge, ipcRenderer } = require('electron');

const HOME = process.argv.find((a) => a.startsWith('--home='))?.slice(7);
if (HOME && location.origin === HOME) {
  contextBridge.exposeInMainWorld('hestiaShell', {
    version: 1,
    platform: 'windows',
    call: (method, args) => ipcRenderer.invoke('shell', method, args),
    listen: (tell) => ipcRenderer.on('shell', (_, event) => tell(event)),
  });
}
