// The whole app, on this computer: Hestia as it is built (apps/web/dist), and a
// make-believe archive that refuses to be framed and only turns its pages for a
// real keyboard, like the true ones.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(here, '../../web');
const { _electron } = createRequire(path.join(web, 'package.json'))('@playwright/test');
const electron = createRequire(import.meta.url)('electron');

const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', woff2: 'font/woff2', json: 'application/json', webmanifest: 'application/manifest+json' };
const serve = (answer) =>
  new Promise((ok) => {
    const s = createServer(answer).listen(0, '127.0.0.1', () => ok(s));
  });
const viewer = (url) => {
  const page = Number(url.searchParams.get('page') ?? 1);
  return `<!doctype html><meta charset="utf-8"><title>Dissay - Recensement 1896 - Archives départementales</title>
  <body style="margin:0;font:20px sans-serif;background:#eee"><p><button>Reculer de 10 images</button> <input id="n" value="${page}"> / 24</p><h1 id="t">Registre, page ${page}</h1><a id="new" target="_blank" href="/autre">Autre registre</a>
  <script>document.getElementById('n').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.isTrusted) location.href = '/vue?page=' + e.target.value; });
  document.title += typeof window.hestiaShell + typeof window.require;</script>`;
};

let site, archive, app, page, base;
const seen = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children.filter((v) => v.getVisible()).map((v) => ({ url: v.webContents.getURL(), ...v.getBounds() })));
const until = async (check, what) => {
  for (let i = 0; i < 80; i++) {
    if (await check()) return;
    await new Promise((ok) => setTimeout(ok, 150));
  }
  assert.fail(what);
};
const launch = async (user) => {
  app = await _electron.launch({ executablePath: electron, args: [...(process.platform === 'linux' ? ['--no-sandbox'] : []), `--user-data-dir=${user}`, path.join(here, '..')], env: { ...process.env, NODE_OPTIONS: '', HESTIA_SITE: base } });
  page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
};
const user = mkdtempSync(path.join(tmpdir(), 'hestia-'));

before(async () => {
  site = await serve((q, r) => {
    const name = decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/^\/(Hestia|Alvea)\//, '/');
    const file = path.join(web, 'dist', name === '/' ? 'index.html' : name);
    if (!file.startsWith(path.join(web, 'dist')) || !existsSync(file)) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': TYPES[file.split('.').at(-1)] ?? 'application/octet-stream' }).end(readFileSync(file));
  });
  archive = await serve((q, r) => r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'x-frame-options': 'DENY' }).end(viewer(new URL(q.url, 'http://x'))));
  base = `http://localhost:${site.address().port}`;
  await launch(user);
});
after(async () => {
  await app?.close();
  site.close();
  archive.close();
});

test('a register is read in the app, page after page', async () => {
  const address = `http://127.0.0.1:${archive.address().port}/vue?page=3`;
  await page.getByText('Dans Hestia seule').click();
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await page.getByRole('button', { name: 'Recherches' }).click();
  await page.getByLabel('Département ou adresse').fill(address);
  await page.keyboard.press('Enter');

  // It is there, where the page leaves room for it, though it refuses frames.
  await until(async () => (await seen())[0]?.url === address, 'the site is not shown');
  const [view] = await seen();
  const hole = await page.locator('[data-site]').boundingBox();
  assert.ok(Math.abs(view.x - hole.x) <= 1 && Math.abs(view.width - hole.width) <= 1 && Math.abs(view.y - hole.y) <= 1, 'the site is beside its place');

  // Its page is read, and it is turned from here.
  const side = page.getByTestId('side');
  await page.getByRole('button', { name: 'Suivre ce registre' }).click();
  await side.getByText('Dissay - Recensement 1896').first().waitFor();
  const number = side.getByRole('textbox', { name: 'Page', exact: true });
  await until(async () => (await number.inputValue()) === '3', 'the page number is not read');
  await side.getByRole('button', { name: 'Rien', exact: true }).click();
  await number.fill('7');
  await page.keyboard.press('Enter');
  await until(async () => (await seen())[0].url.endsWith('page=7'), 'the page is not turned');
  await until(async () => (await number.inputValue()) === '7', 'the new page is not read');
  await side.getByRole('button', { name: 'Page 3, rien' }).waitFor();

  // The site knows nothing of the app.
  const title = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.getTitle());
  assert.match(title, /undefinedundefined$/);

  // A piece of it goes to someone's page, where it says where it comes from.
  await page.getByRole('button', { name: 'Découper' }).click();
  assert.deepEqual(await until(async () => (await seen()).length === 0, 'the site hides the window over it'), undefined);
  const box = await page.getByTestId('cut-picture').boundingBox();
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3, { steps: 4 });
  await page.mouse.up();
  await page.getByLabel('Une personne de l’arbre').fill('auguste');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Garder', exact: true }).click();
  await page.getByText('Gardé dans la fiche de').waitFor();
  await side.getByRole('button', { name: 'Page 7, trouvé' }).waitFor();
  await until(async () => (await seen()).length === 1, 'the site does not come back');
});

test('a link to another window opens beside, and both stay where they were', async () => {
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].contentView.children[0].webContents.executeJavaScript('document.getElementById("new").click()', true));
  await until(async () => (await seen())[0]?.url.endsWith('/autre'), 'the link does not open');
  await page.getByRole('button', { name: 'Côte à côte' }).click();
  await until(async () => (await seen()).length === 2, 'they are not side by side');
  const both = await seen();
  assert.ok(Math.abs(both[0].width - both[1].width) < 4);
  assert.ok(both.some((v) => v.url.endsWith('page=7')), 'the first one moved');

  await page.getByRole('button', { name: 'Arbre', exact: true }).click();
  await until(async () => (await seen()).length === 0, 'the sites stay over the tree');
  await page.getByRole('button', { name: 'Recherches' }).click();
  await until(async () => (await seen()).length === 2, 'they do not come back');
});

test('closed and opened again, one goes on where one was', async () => {
  await app.close();
  await launch(user);
  await page.getByRole('button', { name: 'Recherches' }).click();
  await until(async () => (await seen()).some((v) => v.url.endsWith('page=7')), 'the register is not where it was left');
  assert.equal(await page.getByRole('tab').count(), 2);
});
