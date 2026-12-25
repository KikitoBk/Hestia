// Hestia as an app: the same page as on the web, and a browser to read the
// archives in. The page comes from the site, so it is always up to date; this
// only has to be installed again when the browser itself changes.
const { app, BrowserWindow, ipcMain, Menu, shell, screen } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { browser, webUrl } = require('./browser.cjs');

const SITE = (!app.isPackaged && process.env.HESTIA_SITE) || 'https://kikitobk.github.io';
const PLACES = { alvea: `${SITE}/Alvea/`, hestia: `${SITE}/Hestia/` };
const kept = path.join(app.getPath('userData'), 'window.json');
const read = () => {
  try {
    return JSON.parse(fs.readFileSync(kept, 'utf8'));
  } catch {
    return {};
  }
};
let settings = read();
const save = (change) => {
  settings = { ...settings, ...change };
  try {
    fs.writeFileSync(kept, JSON.stringify(settings));
  } catch {
    // Asked again next time.
  }
};

let win = null;
/** The frame that drives the browser: Hestia's, alone or inside Alvéa. */
let owner = null;
let tabs = null;

function start() {
  const { place } = settings;
  if (PLACES[place]) void win.loadURL(PLACES[place]).catch(() => win?.loadFile(path.join(__dirname, 'start.html'), { hash: 'offline' }));
  else void win.loadFile(path.join(__dirname, 'start.html'));
}

function open() {
  const box = settings.box;
  // A screen that is no longer plugged in would hide the window.
  const seen = box && screen.getAllDisplays().some(({ workArea: a }) => box.x < a.x + a.width - 80 && box.x + box.width > a.x + 80 && box.y >= a.y - 10 && box.y < a.y + a.height - 80);
  win = new BrowserWindow({
    width: 1400,
    height: 900,
    ...(seen ? box : {}),
    minWidth: 700,
    minHeight: 500,
    show: false,
    backgroundColor: '#1d140c',
    autoHideMenuBar: true,
    title: 'Hestia',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), additionalArguments: [`--home=${new URL(SITE).origin}`], sandbox: true, contextIsolation: true, nodeIntegration: false, nodeIntegrationInSubFrames: true },
  });
  if (settings.full !== false) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', () => save({ box: win.getNormalBounds(), full: win.isMaximized() }));
  win.on('closed', () => (win = tabs = owner = null));
  tabs = browser({ win, tell: (event) => owner && !owner.isDestroyed() && owner.send('shell', event) });

  const web = win.webContents;
  web.setWindowOpenHandler(({ url }) => {
    if (webUrl(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  web.on('will-navigate', (e) => {
    // The two buttons of the first page.
    const pick = e.url.match(/^hestia-start:(alvea|hestia|again)$/)?.[1];
    if (!pick) return webUrl(e.url) ? undefined : e.preventDefault();
    e.preventDefault();
    if (pick !== 'again') save({ place: pick });
    start();
  });
  // Another page took the place of the one that showed them.
  web.on('did-start-navigation', (e) => e.isMainFrame && !e.isSameDocument && tabs?.hideAll());
  start();
}

ipcMain.handle('shell', (e, method, args) => {
  const from = e.senderFrame;
  if (!tabs || !from || from.origin !== new URL(SITE).origin || e.sender !== win?.webContents) throw new Error('not allowed');
  if (!['open', 'tabs', 'close', 'place', 'go', 'look', 'type', 'run'].includes(method)) throw new Error('unknown');
  owner = from;
  return tabs[method](args ?? {});
});

// The archives answer in the language they are asked in.
app.commandLine.appendSwitch('lang', 'fr');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(
      Menu.buildFromTemplate([
        { label: 'Hestia', submenu: [{ label: 'Où sont mes arbres…', click: () => (save({ place: null }), start()) }, { label: 'Recharger', accelerator: 'F5', click: () => win?.webContents.reload() }, { type: 'separator' }, { role: 'quit', label: 'Quitter' }] },
        { label: 'Édition', submenu: [{ role: 'undo', label: 'Annuler' }, { role: 'redo', label: 'Rétablir' }, { type: 'separator' }, { role: 'cut', label: 'Couper' }, { role: 'copy', label: 'Copier' }, { role: 'paste', label: 'Coller' }, { role: 'selectAll', label: 'Tout sélectionner' }] },
        { label: 'Affichage', submenu: [{ role: 'resetZoom', label: 'Taille normale' }, { role: 'zoomIn', label: 'Agrandir' }, { role: 'zoomOut', label: 'Réduire' }, { role: 'togglefullscreen', label: 'Plein écran' }] },
      ]),
    );
    open();
  });
  app.on('window-all-closed', () => app.quit());
}
