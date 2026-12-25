// The sites of the archives, each in its own view over the app's page. They get
// nothing from the computer nor from the app; they keep their own cookies.
const { Menu, WebContentsView, clipboard, session } = require('electron');

const webUrl = (url) => {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch {
    return null;
  }
};

/** @param {{ win: import('electron').BrowserWindow, tell(event: object): void }} to */
function browser({ win, tell }) {
  const views = new Map();
  const archives = session.fromPartition('persist:archives');
  archives.setPermissionRequestHandler((_, permission, answer) => answer(permission === 'fullscreen'));

  const state = (tab, error = null) => {
    const web = views.get(tab)?.webContents;
    if (web) tell({ kind: 'tab', tab, url: web.getURL(), title: web.getTitle(), loading: web.isLoadingMainFrame(), back: web.navigationHistory.canGoBack(), forward: web.navigationHistory.canGoForward(), error });
  };

  function make(tab, url) {
    const view = new WebContentsView({ webPreferences: { session: archives, sandbox: true, contextIsolation: true, nodeIntegration: false } });
    const web = view.webContents;
    views.set(tab, view);
    view.setVisible(false);
    view.setBackgroundColor('#ffffff');
    win.contentView.addChildView(view);
    let failed = null;
    web.on('did-start-loading', () => state(tab));
    web.on('did-start-navigation', (e) => {
      if (e.isMainFrame && !e.isSameDocument) failed = null;
    });
    web.on('did-stop-loading', () => state(tab, failed));
    web.on('did-navigate', () => state(tab, failed));
    web.on('did-navigate-in-page', () => state(tab, failed));
    web.on('page-title-updated', () => state(tab, failed));
    web.on('did-fail-load', (_, code, text, __, main) => {
      // -3: stopped, or replaced by another page.
      if (main && code !== -3) state(tab, (failed = text));
    });
    web.on('render-process-gone', () => state(tab, (failed = 'gone')));
    const guard = (e, to) => webUrl(to) || e.preventDefault();
    web.on('will-navigate', (e) => guard(e, e.url));
    web.setWindowOpenHandler(({ url }) => {
      if (webUrl(url)) tell({ kind: 'popup', tab, url });
      return { action: 'deny' };
    });
    web.on('context-menu', (_, at) => {
      const items = [
        at.linkURL && webUrl(at.linkURL) && { label: 'Ouvrir dans un autre onglet', click: () => tell({ kind: 'popup', tab, url: at.linkURL }) },
        at.linkURL && { label: 'Copier l’adresse du lien', click: () => clipboard.writeText(at.linkURL) },
        at.hasImageContents && { label: 'Copier l’image', click: () => web.copyImageAt(at.x, at.y) },
        at.hasImageContents && { label: 'Enregistrer l’image…', click: () => web.downloadURL(at.srcURL) },
        at.selectionText && { label: 'Copier', role: 'copy' },
        at.isEditable && { label: 'Coller', role: 'paste' },
      ].filter(Boolean);
      if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
    });
    void web.loadURL(url).catch(() => undefined);
  }

  const need = (tab) => {
    const view = views.get(tab);
    if (!view) throw new Error('no such tab');
    return view;
  };

  return {
    open({ tab, url }) {
      const to = webUrl(url);
      if (!to) throw new Error('not a web address');
      // Already there: the page of the app was only opened again.
      if (!views.has(tab)) make(String(tab), to);
      else if (views.get(tab).webContents.getURL() !== to) void views.get(tab).webContents.loadURL(to).catch(() => undefined);
    },
    /** Says again where the tabs stand, to a page that has just opened. */
    tabs() {
      for (const tab of views.keys()) state(tab);
      return [...views.keys()];
    },
    close({ tab }) {
      const view = views.get(tab);
      if (!view) return;
      views.delete(tab);
      win.contentView.removeChildView(view);
      view.webContents.close();
    },
    /** Which tabs are seen, and where. All the others are hidden, and stay as they are. */
    place({ tabs }) {
      const zoom = win.webContents.getZoomFactor();
      for (const [tab, view] of views) {
        const box = tabs.find((t) => t.tab === tab);
        if (box) view.setBounds({ x: Math.round(box.x * zoom), y: Math.round(box.y * zoom), width: Math.round(box.w * zoom), height: Math.round(box.h * zoom) });
        view.setVisible(Boolean(box));
      }
    },
    go({ tab, to }) {
      const web = need(tab).webContents;
      if (to === 'back') web.navigationHistory.goBack();
      else if (to === 'forward') web.navigationHistory.goForward();
      else if (to === 'reload') web.reload();
      else if (to === 'stop') web.stop();
    },
    /** What is seen of a tab, as a picture. */
    async look({ tab }) {
      return (await need(tab).webContents.capturePage()).toDataURL();
    },
    /** Types in the field that has the keyboard, then Enter: as a hand would. */
    async type({ tab, text }) {
      const web = need(tab).webContents;
      web.focus();
      await web.insertText(String(text).slice(0, 20));
      for (const type of ['keyDown', 'char', 'keyUp']) web.sendInputEvent({ type, keyCode: 'Enter' });
    },
    /** Asks the page something (its number…), away from its own scripts. */
    run({ tab, script }) {
      return need(tab).webContents.executeJavaScriptInIsolatedWorld(999, [{ code: String(script) }]);
    },
    hideAll: () => views.forEach((v) => v.setVisible(false)),
  };
}

module.exports = { browser, webUrl };
