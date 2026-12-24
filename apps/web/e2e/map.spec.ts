import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** The services of the map, answered here: no test depends on them, and what they are told is kept. */
async function services(context: BrowserContext) {
  const asked: string[] = [];
  const towns: Record<string, Array<[string, string, number, number, number]>> = {
    verdun: [['Verdun', '55', 49.16, 5.38, 16000], ['Verdun', '09', 42.8, 1.7, 220]],
    grugies: [['Grugies', '02', 49.81, 3.28, 1280]],
    ornes: [['Ornes', '55', 49.256, 5.475, 9]],
    'saint-denis': [['Saint-Denis', '974', -20.95, 55.45, 155634], ['Saint-Denis', '93', 48.94, 2.36, 149077], ['Saint-Denis', '11', 43.36, 2.22, 523]],
  };
  await context.route(/^https:\/\//, async (route) => {
    const url = new URL(route.request().url());
    asked.push(decodeURIComponent(url.href));
    const headers = { 'access-control-allow-origin': '*' };
    if (url.pathname === '/geocodage/search') {
      const features = (towns[url.searchParams.get('q')!.toLowerCase()] ?? []).map(([toponym, dept, lat, lon, population]) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [lon, lat] }, properties: { toponym, depcode: [dept], extrafields: { population: String(population) } } }));
      return route.fulfill({ json: { type: 'FeatureCollection', features }, headers });
    }
    if (url.hostname === 'geocoding-api.open-meteo.com') {
      const results = /leernes/i.test(url.searchParams.get('name')!) ? [{ name: 'Leernes', latitude: 50.398, longitude: 4.332, country_code: 'BE', country: 'Belgique', admin2: 'Hainaut', population: 3414 }] : undefined;
      return route.fulfill({ json: { results }, headers });
    }
    return route.abort();
  });
  return asked;
}

const card = (page: Page, name: string) => page.locator('[data-person]').filter({ hasText: name }).first();
const panel = (page: Page) => page.getByTestId('map-panel');
async function sample(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await expect(card(page, 'Auguste')).toBeVisible();
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
});

test('the family is on the map, and nothing is asked outside before a yes', async ({ page, context }) => {
  const asked = await services(context);
  await sample(page);
  await page.getByRole('button', { name: 'Carte' }).click();
  await expect(page.locator('canvas.maplibregl-canvas')).toBeVisible();
  const lyon = page.locator('[data-place="Lyon"]');
  await expect(lyon).toBeVisible();
  await page.waitForTimeout(800);
  expect(asked).toEqual([]);

  await lyon.click();
  await expect(panel(page).getByRole('region', { name: 'Lyon' }).getByRole('button', { name: /Zoé Vautrin/ })).toBeVisible();
  // Years go by: Zoé is not born yet.
  await page.getByRole('slider', { name: 'Année' }).fill('2005');
  await expect(page.getByText('Jusqu’en 2005')).toBeVisible();
  await expect(panel(page).getByRole('button', { name: /Zoé Vautrin/ })).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: /Tom Vautrin/ })).toBeVisible();
  // Without births, only one marriage is left there.
  await page.getByRole('slider', { name: 'Année' }).fill('2024');
  await panel(page).getByRole('button', { name: /Naissances/ }).click();
  await expect(lyon).toHaveAccessibleName('Lyon, 1 événement');
  await panel(page).getByRole('button', { name: /Anna et Paul|Paul et Anna/ }).click();
  await expect(page.getByTestId('fiche')).toBeVisible();

  // Back closes the page, then leaves the map.
  await page.goBack();
  await expect(page.getByTestId('fiche')).toHaveCount(0);
  await expect(page.getByTestId('map')).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId('map')).toHaveCount(0);
  await expect(card(page, 'Auguste')).toBeVisible();
});

test('a journey fills in as time goes by', async ({ page, context }) => {
  await services(context);
  await sample(page);
  await card(page, 'Auguste').click();
  await page.getByRole('button', { name: /Grande Guerre/ }).click();
  await expect(page.getByTestId('fiche')).toHaveCount(0);
  await expect(page.getByTestId('day')).toHaveText('16 avril 1918');
  await expect(page.locator('.stop')).toHaveCount(7); // Saumur twice
  await expect(page.locator('.stop.is-reached')).toHaveCount(1);
  const walker = page.getByTestId('walker');
  await page.waitForTimeout(900);
  const before = (await walker.boundingBox())!;

  const time = page.getByRole('slider', { name: 'Date' });
  await time.focus();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('day')).toHaveText('du 14 au 28 août 1918');
  await expect(page.getByTestId('whereabouts')).toHaveText('Vic-sur-Aisne');
  await expect(page.locator('.stop.is-reached')).toHaveCount(3);
  await expect(panel(page).locator('[aria-current="step"]').getByLabel(/Lieu/)).toHaveValue('Vic-sur-Aisne (02)');
  const after = (await walker.boundingBox())!;
  expect(after.x).toBeGreaterThan(before.x + 40);
  expect(after.y).toBeLessThan(before.y - 40);

  await page.getByRole('button', { name: 'Lecture' }).click();
  await expect(page.getByTestId('whereabouts')).toHaveText('vers Soissons');
  await page.getByRole('button', { name: 'Pause' }).click();
  await panel(page).getByRole('button', { name: 'Aller à l’étape 7' }).click();
  await expect(page.getByTestId('whereabouts')).toHaveText('Mayence');
  await page.getByRole('button', { name: 'Lecture' }).click();
  await expect(page.getByTestId('day')).toHaveText('mars 1920', { timeout: 10_000 });
  await expect(page.locator('.stop.is-reached')).toHaveCount(7);
  // It stops there, and can start again.
  await expect(page.getByRole('button', { name: 'Lecture' })).toBeVisible();
});

test('a list is pasted, its places are found, and the rest is put by hand', async ({ page, context }) => {
  const asked = await services(context);
  await sample(page);
  await card(page, 'Henri').click();
  await page.getByRole('button', { name: 'Parcours', exact: true }).click();
  await panel(page).getByRole('button', { name: 'Afficher', exact: true }).click();
  await page.getByLabel('Nom du parcours').fill('Campagne');
  await page.keyboard.press('Enter');
  await panel(page).getByRole('button', { name: /Coller une liste/ }).click();
  await page.getByLabel('Liste des étapes').fill('1916\nFévrier\n- 21 : Verdun (55)\n- 25 : Ornes (55), le village est pris\nmars 1916 : Saint-Denis\n22 août 1914 : Leernes (Belgique)\njuin 1916 : Bois Perdu');
  await expect(page.getByRole('table', { name: 'Étapes comprises' }).getByRole('row')).toHaveCount(5);
  await page.getByRole('button', { name: 'Ajouter 5 étapes' }).click();

  // In the order of time, whatever the order of the list.
  await expect(panel(page).getByLabel('Lieu de l’étape 1')).toHaveValue('Leernes (Belgique)');
  await expect(page.locator('.stop')).toHaveCount(4);
  await expect(page.getByTestId('day')).toHaveText('22 août 1914');
  await expect(panel(page).getByLabel('Note de l’étape 3')).toHaveValue('le village est pris');

  // Three towns are called Saint-Denis: someone has to say.
  const check = panel(page).getByRole('region', { name: 'À vérifier' });
  await expect(check).toContainText('Saint-Denis');
  await check.getByRole('button', { name: 'Déplacer Saint-Denis' }).click();
  await page.getByRole('dialog', { name: 'Placer sur la carte' }).getByRole('button', { name: 'Saint-Denis 11' }).click();
  await expect(check).toHaveCount(0);

  await panel(page).getByRole('button', { name: 'Placer sur la carte' }).click();
  await expect(page.getByText('Touchez la carte là où se trouve Bois Perdu')).toBeVisible();
  await page.waitForTimeout(900);
  await page.locator('canvas.maplibregl-canvas').click({ position: { x: 900, y: 420 } });
  await expect(page.locator('.stop')).toHaveCount(5);
  await expect(panel(page).getByRole('button', { name: 'Placer sur la carte' })).toHaveCount(0);

  // Only names of places went out.
  const sent = asked.join('\n');
  expect(sent).toContain('Leernes');
  for (const name of ['Henri', 'Delorme', 'Vautrin', 'Campagne', 'village']) expect(sent).not.toContain(name);

  await page.reload();
  await card(page, 'Henri').click();
  await expect(page.getByTestId('fiche').getByRole('button', { name: /Campagne/ })).toContainText('5 étapes');
  await page.getByTestId('fiche').getByRole('button', { name: /Campagne/ }).click();
  await expect(page.locator('.stop')).toHaveCount(5);
  await page.getByRole('button', { name: 'Actions du parcours' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer le parcours' }).click();
  await page.getByRole('button', { name: 'Annuler', exact: true }).first().click();
  await expect(panel(page).getByRole('button', { name: /Campagne/ })).toBeVisible();
});

test('a journey comes in from a map file, keeps its documents, and follows the family page', async ({ page, context }, info) => {
  await services(context);
  await sample(page);
  await card(page, 'Auguste').click();
  await page.getByRole('button', { name: 'Parcours', exact: true }).click();
  const chooser = page.waitForEvent('filechooser');
  await panel(page).getByRole('button', { name: 'Un fichier' }).click();
  await (await chooser).setFiles({
    name: 'route.kml',
    mimeType: 'application/xml',
    buffer: Buffer.from(`<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"><Document>
      <Placemark><name>Douaumont</name><description>24 octobre 1916</description><Point><coordinates>5.44,49.217,0</coordinates></Point></Placemark>
      <Placemark><name>Craonne</name><TimeStamp><when>1917-04-16</when></TimeStamp><Point><coordinates>3.79,49.44</coordinates></Point></Placemark></Document></kml>`),
  });
  await expect(page.locator('.stop')).toHaveCount(2);
  await expect(page.getByTestId('day')).toHaveText('24 octobre 1916');
  await page.getByLabel('Nom du parcours').fill('Deuxième parcours');
  await page.keyboard.press('Enter');
  await panel(page).getByRole('button', { name: 'Documents' }).click();
  await page.getByTestId('fiche').getByRole('button', { name: 'Note', exact: true }).click();
  await page.keyboard.type('Copié du journal du régiment.');
  await page.keyboard.press('Escape');
  await expect(panel(page).getByRole('button', { name: 'Documents (1)' })).toBeVisible();

  await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await page.getByRole('menuitem', { name: 'Partager à la famille' }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Fabriquer la page' }).click();
  const file = info.outputPath('famille.html');
  await (await download).saveAs(file);
  expect(readFileSync(file, 'utf8')).toContain('Deuxième parcours');
  const family = await context.newPage();
  const errors: string[] = [];
  family.on('pageerror', (e) => errors.push(e.message));
  await family.goto(`file://${file}`);
  await family.getByRole('button', { name: 'Carte' }).click();
  await family.getByRole('button', { name: /Deuxième parcours/ }).click();
  await expect(family.locator('.stop')).toHaveCount(2);
  await expect(family.getByRole('button', { name: 'Étape', exact: true })).toHaveCount(0);
  await expect(family.getByTestId('day')).toHaveText('24 octobre 1916');
  expect(errors).toEqual([]);
});

test('the map opens without network', async ({ page, context }) => {
  await services(context);
  await sample(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(card(page, 'Auguste')).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Carte' }).click();
  await expect(page.locator('[data-place="Lyon"]')).toBeVisible();
});

test('on a phone, the list is a sheet over the map', async ({ page, context }) => {
  await services(context);
  await page.setViewportSize({ width: 390, height: 844 });
  await sample(page);
  await page.getByRole('button', { name: 'Carte' }).click();
  await expect(panel(page)).toBeHidden();
  await page.getByRole('button', { name: 'Lieux et parcours' }).click();
  await panel(page).getByRole('button', { name: /Grande Guerre/ }).click();
  await expect(page.getByTestId('walker')).toBeVisible();
  await page.getByRole('button', { name: 'Fermer la liste' }).click();
  await expect(page.getByRole('button', { name: '8 étapes' })).toBeVisible();
  const [bar, screen] = [(await page.getByRole('group', { name: 'Barre du temps' }).boundingBox())!, page.viewportSize()!];
  expect(bar.x).toBeGreaterThanOrEqual(0);
  expect(bar.x + bar.width).toBeLessThanOrEqual(screen.width);
});

test.describe('when the map cannot come', () => {
  // The offline cache would hand over the file that is held back here.
  test.use({ serviceWorkers: 'block' });

  test('without WebGL, or without its files, the map says so and the app goes on', async ({ page, context }) => {
    await services(context);
    await page.addInitScript(() => {
      const real = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
        return kind.startsWith('webgl') ? null : (real as (...a: unknown[]) => unknown).call(this, kind, ...rest);
      } as typeof real;
    });
    await sample(page);
    await page.getByRole('button', { name: 'Carte' }).click();
    await expect(page.getByRole('alert')).toContainText('WebGL');
    await expect(panel(page).getByRole('button', { name: /Grande Guerre/ })).toBeVisible();
    await page.getByRole('button', { name: 'Arbre', exact: true }).click();
    await expect(card(page, 'Auguste')).toBeVisible();

    const other = await context.newPage();
    await other.route('**/MapView-*.js', (route) => route.abort());
    await other.goto('/');
    await other.getByRole('button', { name: 'Carte' }).click();
    await expect(other.getByRole('alert')).toContainText('n’a pas pu être chargée');
    await other.getByRole('button', { name: 'Arbre', exact: true }).click();
    await expect(card(other, 'Auguste')).toBeVisible();
  });
});
