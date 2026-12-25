import { expect, test, type Page } from '@playwright/test';

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAFklEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC', 'base64');

async function sample(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await expect(page.locator('[data-person]').first()).toBeVisible();
}
const side = (page: Page) => page.getByTestId('side');
const pageField = (page: Page) => side(page).getByRole('textbox', { name: 'Page', exact: true });

/** What the installed app gives, as far as the page can tell. */
async function withShell(page: Page, android = false) {
  await page.addInitScript((android) => {
    const tabs = new Map<string, { url: string; page: number }>();
    const calls: Array<[string, unknown]> = [];
    let tell: (e: object) => void = () => undefined;
    const state = (tab: string) => tell({ kind: 'tab', tab, url: tabs.get(tab)!.url, title: 'Saumur - Recensement 1906 - 6 M 40 - Archives départementales', loading: false, back: true, forward: false, error: null });
    const call = async (method: string, args: { tab: string; url: string; text: string; script: string; tabs: unknown[] }) => {
      calls.push([method, args]);
      const at = tabs.get(args?.tab);
      if (method === 'open') {
        tabs.set(args.tab, { url: args.url, page: at?.page ?? 1 });
        setTimeout(() => state(args.tab), 30);
      }
      if (method === 'tabs') return [...tabs.keys()];
      if (method === 'close') tabs.delete(args.tab);
      if (method === 'type') at!.page = Number(args.text);
      if (method === 'look') {
        const c = document.createElement('canvas');
        [c.width, c.height] = [400, 300];
        c.getContext('2d')!.fillRect(0, 0, 400, 300);
        return c.toDataURL();
      }
      if (method === 'run') {
        const want = Number(args.script.match(/\((\w+)\)$/)?.[1]);
        return want ? { type: String(want) } : { page: at!.page, pages: 40, turns: true, title: '' };
      }
      return null;
    };
    const w = window as unknown as Record<string, unknown>;
    w.calls = calls;
    w.popup = (url: string) => tell({ kind: 'popup', tab: [...tabs.keys()][0], url });
    if (!android) w.hestiaShell = { version: 1, platform: 'windows', call, listen: (f: typeof tell) => (tell = f) };
    else {
      const port = {
        onmessage: null as ((e: { data: string }) => void) | null,
        postMessage: (text: string) => {
          const m = JSON.parse(text) as { id: number; method: string; args: never };
          void call(m.method, m.args).then((result) => port.onmessage!({ data: JSON.stringify({ id: m.id, result }) }));
        },
      };
      tell = (event) => port.onmessage!({ data: JSON.stringify({ event }) });
      w.hestiaPort = port;
    }
  }, android);
}
const placed = (page: Page) => page.evaluate(() => (window as unknown as { calls: Array<[string, { tabs: Array<{ x: number; y: number; w: number; h: number }> }]> }).calls.filter(([m]) => m === 'place').at(-1)?.[1].tabs ?? null);

test('on the web, sites open beside and what is found is kept', async ({ page, context }) => {
  await context.route('https://archives.maine-et-loire.fr/**', (r) => r.fulfill({ contentType: 'text/html', body: '<title>x</title>' }));
  await sample(page);
  await page.getByRole('button', { name: 'Recherches' }).click();
  await expect(page.getByRole('link', { name: 'Application Windows' })).toHaveAttribute('href', /Hestia\.exe$/);
  await page.getByLabel('Département ou adresse').fill('maine et l');
  const opened = context.waitForEvent('page');
  await page.keyboard.press('Enter');
  expect((await opened).url()).toContain('archives.maine-et-loire.fr');
  await page.bringToFront();
  await expect(page.getByText('est ouvert dans une autre fenêtre')).toBeVisible();

  // The page is said by hand, since no one can read it.
  await side(page).getByRole('button', { name: 'Suivre ce registre' }).click();
  await side(page).getByLabel('Année').fill('1906');
  await page.keyboard.press('Enter');
  await side(page).getByLabel('Commune').fill('Saumur');
  await page.keyboard.press('Enter');
  await expect(side(page).getByText('Recensement 1906, Saumur')).toBeVisible();
  await pageField(page).fill('12');
  await page.keyboard.press('Enter');
  await side(page).getByRole('button', { name: 'À revoir' }).click();
  await side(page).getByLabel('Remarque sur cette page').fill('Vautrin ?');
  await page.keyboard.press('Tab');
  await expect(side(page).getByRole('button', { name: 'Page 12, à revoir' })).toBeVisible();

  // A screenshot pasted there is cut like the rest.
  await page.evaluate(async (bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' }));
    window.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true }));
  }, [...PNG]);
  const cutter = page.getByRole('dialog', { name: 'Découper' });
  await expect(cutter.getByLabel('Légende')).toHaveValue('Recensement 1906, Saumur, page 12');
  await cutter.getByLabel('Une personne de l’arbre').fill('auguste');
  await page.keyboard.press('Enter');
  await cutter.getByRole('button', { name: 'Garder toute la page' }).click();
  await expect(side(page).getByRole('button', { name: 'Page 12, trouvé' })).toBeVisible();

  // So he was found in 1906, and his page has the picture, which leads back.
  await side(page).getByRole('radio', { name: 'Personne' }).click();
  await expect(side(page).getByText('1 trouvé sur 8.')).toBeVisible();
  await expect(side(page).getByRole('button', { name: '1906 : trouvé' })).toHaveAttribute('aria-pressed', 'true');
  await side(page).getByRole('button', { name: '1911 : absent' }).click();
  await expect(side(page).getByText('Cherché, absent')).toBeVisible();
  await side(page).getByTitle('Ouvrir sa fiche').click();
  const fiche = page.getByTestId('fiche');
  await expect(fiche.getByText('1 trouvé sur 8')).toBeVisible();
  await fiche.getByRole('button', { name: 'Voir Recensement 1906, Saumur, page 12' }).click();
  await page.getByRole('button', { name: 'Revoir dans le registre' }).click();
  await expect(fiche).toBeHidden();
  await expect(page.getByRole('tab', { name: 'Recensement 1906, Saumur' })).toHaveAttribute('aria-selected', 'true');

  // One undo takes the picture, the page and the census back together.
  await page.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await side(page).getByRole('radio', { name: 'Registre' }).click();
  await expect(side(page).getByRole('button', { name: 'Page 12, à revoir' })).toBeVisible();

  // Kept with the tree; Back leaves for the tree.
  await page.goBack();
  await expect(page.locator('[data-person]').first()).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Recherches' }).click();
  await expect(side(page).getByText('Vautrin ?').first()).toBeVisible();
});

for (const android of [false, true]) {
  test(`in the app${android ? ' on Android' : ''}, the browser follows the page`, async ({ page }) => {
    await withShell(page, android);
    await sample(page);
    await page.getByRole('button', { name: 'Recherches' }).click();
    await page.getByLabel('Département ou adresse').fill('https://archives.exemple.fr/visu/1');
    await page.keyboard.press('Enter');
    const hole = (await page.locator('[data-site]').boundingBox())!;
    await expect.poll(() => placed(page)).toMatchObject([{ x: hole.x, y: hole.y, w: hole.width, h: hole.height }]);

    // Its title fills the register in, and its number is read.
    await side(page).getByRole('button', { name: 'Suivre ce registre' }).click();
    await expect(side(page).getByText('Recensement 1906, Saumur')).toBeVisible();
    await expect(side(page).getByText('0 page sur 40')).toBeVisible();
    await side(page).getByRole('button', { name: 'Page 9', exact: true }).click();
    await expect(pageField(page)).toHaveValue('9');
    await side(page).getByRole('button', { name: 'Trouvé', exact: true }).click();

    // Nothing of the browser over a window of Hestia.
    await page.getByRole('button', { name: 'Découper' }).click();
    await expect(page.getByRole('dialog', { name: 'Découper' })).toBeVisible();
    await expect.poll(() => placed(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect.poll(async () => (await placed(page))?.length).toBe(1);

    // A window it asks for is a tab; the other half shows the first.
    await page.evaluate(() => (window as unknown as { popup(u: string): void }).popup('https://archives.exemple.fr/visu/2'));
    await expect(page.getByRole('tab')).toHaveCount(2);
    if (await page.getByRole('button', { name: 'Côte à côte' }).isVisible()) {
      await page.getByRole('button', { name: 'Côte à côte' }).click();
      await expect.poll(async () => (await placed(page))?.length).toBe(2);
    }
    await page.getByRole('button', { name: 'Arbre', exact: true }).click();
    await expect.poll(() => placed(page)).toEqual([]);
  });
}

test('on a tablet held upright, the panel goes under', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 1200 });
  await sample(page);
  await page.getByRole('button', { name: 'Recherches' }).click();
  const [pane, panel] = [(await page.getByTestId('pane').boundingBox())!, (await side(page).boundingBox())!];
  expect(panel.y).toBeGreaterThan(pane.y + pane.height - 1);
  expect(panel.width).toBeGreaterThan(700);
});
