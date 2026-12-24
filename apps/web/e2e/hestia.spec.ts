import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const card = (page: Page, name: string) => page.locator('[data-person]').filter({ hasText: name }).first();
const fiche = (page: Page) => page.getByTestId('fiche');

async function first(page: Page, name = 'Louise', surname = 'Martin') {
  await page.goto('/');
  await page.getByRole('button', { name: 'Première personne' }).click();
  await page.getByLabel('Prénom').fill(name);
  await page.getByLabel('Nom de naissance').fill(surname);
  await page.getByRole('radio', { name: 'Femme' }).click();
  await page.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(card(page, name)).toBeVisible();
}
async function add(page: Page, from: string, what: string, given: string) {
  await card(page, from).hover();
  await card(page, from).getByRole('button', { name: /Ajouter à partir/ }).click();
  await page.getByRole('menuitem', { name: what }).click();
  await page.getByLabel('Prénom').fill(given);
  await page.keyboard.press('Enter');
  await expect(card(page, given)).toBeVisible();
}
/** Stands once the cards have stopped moving. */
async function box(page: Page, name: string) {
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await card(page, name).boundingBox());
      const still = now === last;
      last = now;
      return still;
    }, { intervals: [120] })
    .toBe(true);
  return (await card(page, name).boundingBox())!;
}
const copyPicture = (page: Page) =>
  page.evaluate(async () => {
    const c = document.createElement('canvas');
    c.width = 1000;
    c.height = 700;
    const x = c.getContext('2d')!;
    x.fillStyle = '#c96';
    x.fillRect(0, 0, 1000, 700);
    const blob = await new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), 'image/png'));
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  });

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
});

test('a family builds up, places itself, and is still there after a reload', async ({ page }) => {
  await first(page);
  await add(page, 'Louise', 'Un parent', 'Jean');
  await add(page, 'Louise', 'Un parent', 'Rose');
  await add(page, 'Louise', 'Un frère, une sœur', 'Pierre');
  await add(page, 'Louise', 'Un conjoint', 'Karim');
  await add(page, 'Louise', 'Un enfant', 'Mia');
  const [louise, jean, rose, pierre, karim, mia] = [await box(page, 'Louise'), await box(page, 'Jean'), await box(page, 'Rose'), await box(page, 'Pierre'), await box(page, 'Karim'), await box(page, 'Mia')];
  expect(jean.y).toBeLessThan(louise.y);
  expect(Math.abs(jean.y - rose.y)).toBeLessThan(2);
  expect(Math.abs(louise.y - pierre.y)).toBeLessThan(2);
  expect(Math.abs(louise.y - karim.y)).toBeLessThan(2);
  expect(mia.y).toBeGreaterThan(louise.y);

  await page.reload();
  await expect(page.locator('[data-person]')).toHaveCount(6);
  await card(page, 'Mia').click();
  await expect(fiche(page).getByRole('button', { name: /Louise Martin/ })).toBeVisible();
  await expect(fiche(page).getByRole('button', { name: /Karim/ })).toBeVisible();
});

test('someone already in the tree is linked, not made twice', async ({ page }) => {
  await first(page);
  await page.getByRole('button', { name: 'Personne', exact: true }).click();
  await page.getByLabel('Prénom').fill('Gustave');
  await page.keyboard.press('Enter');
  await card(page, 'Louise').hover();
  await card(page, 'Louise').getByRole('button').click();
  await page.getByRole('menuitem', { name: 'Un parent' }).click();
  await page.getByLabel('Prénom').fill('gus');
  await page.getByRole('dialog').getByRole('button', { name: /Gustave/ }).click();
  await expect(page.locator('[data-person]')).toHaveCount(2);
  expect((await box(page, 'Gustave')).y).toBeLessThan((await box(page, 'Louise')).y);
});

test('a screenshot, a link and a note go into the open page', async ({ page }) => {
  await first(page);
  await card(page, 'Louise').click();
  await copyPicture(page);
  await page.keyboard.press('Control+V');
  await expect(fiche(page).getByRole('button', { name: 'Voir l’image' })).toHaveCount(1);
  await page.evaluate(() => navigator.clipboard.writeText('https://example.org/acte/12'));
  await page.keyboard.press('Control+V');
  await expect(fiche(page).getByRole('button', { name: /example\.org/ }).first()).toBeVisible();
  await fiche(page).getByRole('button', { name: 'Note', exact: true }).click();
  await expect(page.getByLabel('Texte de la note')).toBeFocused();
  await page.keyboard.type('Née pendant la moisson.');
  await page.keyboard.press('Escape');
  await expect(fiche(page)).toHaveCount(0);

  await page.reload();
  await expect(card(page, 'Louise').locator('img')).toBeVisible();
  await card(page, 'Louise').click();
  await expect(fiche(page).getByLabel('Texte de la note')).toHaveValue('Née pendant la moisson.');
  await fiche(page).getByRole('button', { name: 'Voir l’image' }).click();
  await expect(page.getByRole('dialog', { name: 'Document' }).locator('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(fiche(page)).toBeVisible();
});

test('closing the page while writing loses nothing', async ({ page }) => {
  await first(page);
  await card(page, 'Louise').click();
  await fiche(page).getByRole('button', { name: 'Note', exact: true }).click();
  await expect(page.getByLabel('Texte de la note')).toBeFocused();
  await page.keyboard.type('Dernier mot');
  await page.reload();
  await card(page, 'Louise').click();
  await expect(fiche(page).getByLabel('Texte de la note')).toHaveValue('Dernier mot');
});

test('the phone’s Back closes the page and keeps what was being typed', async ({ page }) => {
  await first(page);
  await card(page, 'Louise').click();
  await fiche(page).getByLabel('Métier').fill('Meunière');
  await page.goBack();
  await expect(fiche(page)).toHaveCount(0);
  await card(page, 'Louise').click();
  await expect(fiche(page).getByLabel('Métier')).toHaveValue('Meunière');
});

test('a pdf is kept and shown', async ({ page }) => {
  await first(page);
  await card(page, 'Louise').click();
  const chooser = page.waitForEvent('filechooser');
  await fiche(page).getByRole('button', { name: 'Image, PDF…' }).click();
  await (await chooser).setFiles({ name: 'Acte de naissance.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await expect(fiche(page).getByLabel('Titre du document')).toHaveValue('Acte de naissance');
  await fiche(page).getByRole('button', { name: 'Ouvrir Acte de naissance' }).click();
  await expect(page.getByRole('dialog', { name: 'Acte de naissance' })).toBeVisible();
});

test('a marriage and a child link have their own page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await page.getByRole('button', { name: 'Lien : Marc et Claire' }).click();
  await expect(fiche(page).getByLabel('Date de l’union')).toHaveValue('16 juin 1990');
  await fiche(page).getByLabel('Date de l’union').fill('juin 1991');
  await copyPicture(page);
  await fiche(page).getByLabel('Lieu de l’union').press('Enter');
  await page.keyboard.press('Control+V');
  await expect(fiche(page).getByRole('button', { name: 'Voir l’image' })).toBeVisible();
  await expect(fiche(page).getByText('Mariage en juin 1991 à La Rochelle')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.links .hit').filter({ has: page.locator('title', { hasText: 'Hugo, fils de Marc et Claire' }) }).dispatchEvent('click');
  await fiche(page).getByRole('radio', { name: 'Adoption' }).click();
  await expect(fiche(page).getByText('Adoption').first()).toBeVisible();
});

test('notes on the board stay by their person, and can go into a page', async ({ page }) => {
  await first(page);
  await page.getByTestId('board').dblclick({ position: { x: 1050, y: 600 } });
  await expect(page.getByLabel('Texte de la note')).toBeFocused();
  await page.keyboard.type('Chercher le livret de famille');
  await page.mouse.click(300, 300);
  const note = page.locator('[data-item="note"]');
  await expect(note).toContainText('livret de famille');
  const [a, p] = [(await note.boundingBox())!, await box(page, 'Louise')];
  await add(page, 'Louise', 'Un parent', 'Jean');
  const q = await box(page, 'Louise');
  const b = (await note.boundingBox())!;
  expect(Math.abs(b.x - a.x - (q.x - p.x))).toBeLessThan(3);

  await page.mouse.move(b.x + 40, b.y + 40);
  await page.mouse.down();
  await page.mouse.move(q.x + 90, q.y + 40, { steps: 8 });
  await page.mouse.up();
  await expect(note).toHaveCount(0);
  await card(page, 'Louise').click();
  await expect(fiche(page).getByLabel('Texte de la note')).toHaveValue('Chercher le livret de famille');
});

test('folders hold pictures and notes, in a page and on the board', async ({ page }) => {
  await first(page);
  await card(page, 'Louise').click();
  await copyPicture(page);
  await page.keyboard.press('Control+V');
  await expect(fiche(page).getByRole('button', { name: 'Voir l’image' })).toBeVisible();
  await fiche(page).getByRole('button', { name: 'Dossier', exact: true }).click();
  await expect(page.getByLabel('Nom du dossier')).toBeFocused();
  await page.keyboard.type('Vacances');
  await page.keyboard.press('Enter');
  await fiche(page).getByRole('button', { name: 'Note', exact: true }).click();
  await expect(page.getByLabel('Texte de la note')).toBeFocused();
  await page.keyboard.type('Au bord de la mer');
  await fiche(page).getByRole('button', { name: 'Louise Martin' }).click();
  const folder = fiche(page).getByRole('button', { name: 'Ouvrir le dossier Vacances' });
  await expect(folder).toContainText('1 élément');

  // The picture goes in by dragging it, and stays the portrait.
  await fiche(page).getByRole('button', { name: 'Voir l’image' }).dragTo(folder);
  await expect(folder).toContainText('2 éléments');
  await expect(fiche(page).getByRole('button', { name: 'Voir l’image' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(card(page, 'Louise').locator('img')).toBeVisible();

  // Onto the board, with what it holds; then a loose note goes in.
  await card(page, 'Louise').click();
  await folder.click();
  await fiche(page).getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: 'Mettre sur le tableau' }).click();
  await page.keyboard.press('Escape');
  const loose = page.locator('[data-item="folder"]');
  await expect(loose).toContainText('2 éléments');
  await expect(card(page, 'Louise').locator('img')).toHaveCount(0);
  await page.getByTestId('board').dblclick({ position: { x: 1050, y: 620 } });
  await expect(page.getByLabel('Texte de la note')).toBeFocused();
  await page.keyboard.type('Une adresse');
  await page.mouse.click(200, 400);
  const from = (await page.locator('[data-item="note"]').boundingBox())!;
  const to = (await loose.boundingBox())!;
  await page.mouse.move(from.x + 60, from.y + 60);
  await page.mouse.down();
  await page.mouse.move(to.x + 90, to.y + 100, { steps: 8 });
  await page.mouse.up();
  await expect(loose).toContainText('3 éléments');

  await page.reload();
  await loose.getByRole('button', { name: /Ouvrir/ }).click();
  await expect(fiche(page).getByLabel('Texte de la note')).toHaveCount(2);
  await page.keyboard.press('Escape');
  await loose.hover();
  await loose.getByRole('button', { name: 'Supprimer' }).click();
  await expect(loose).toHaveCount(0);
  await page.keyboard.press('Control+Z');
  await expect(loose).toContainText('3 éléments');
});

test('links in a folder have the name one gives them', async ({ page }) => {
  await first(page);
  await card(page, 'Louise').click();
  await fiche(page).getByRole('button', { name: 'Dossier', exact: true }).click();
  await page.keyboard.type('Archives');
  await page.keyboard.press('Enter');
  const folder = fiche(page);
  const names = folder.getByLabel('Nom du lien');

  // Named when added, or later.
  await folder.getByRole('button', { name: 'Lien', exact: true }).click();
  await folder.getByLabel('Adresse du lien').fill('www.example.org/acte/12');
  await names.fill('Acte de naissance');
  await folder.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(names).toHaveValue('Acte de naissance');
  await expect(folder.getByText('example.org', { exact: true })).toBeVisible();
  await page.evaluate(() => navigator.clipboard.writeText('https://example.org/acte/13'));
  await folder.getByRole('button', { name: 'Ouvrir Acte de naissance' }).focus();
  await page.keyboard.press('Control+V');
  await expect(names.nth(1)).toHaveValue('example.org');
  await folder.getByRole('button', { name: 'Renommer example.org' }).click();
  await page.keyboard.type('Acte de mariage');
  await page.keyboard.press('Enter');

  // The name stays when the address changes.
  await folder.getByRole('button', { name: 'Actions', exact: true }).nth(1).click();
  await page.getByRole('menuitem', { name: 'Modifier l’adresse' }).click();
  await page.getByRole('menu').getByLabel('Adresse du lien').fill('https://autre.example/14');
  await page.keyboard.press('Enter');
  await expect(folder.getByText('autre.example', { exact: true })).toBeVisible();
  await page.reload();
  await card(page, 'Louise').click();
  await expect(fiche(page).getByRole('button', { name: 'Ouvrir le dossier Archives' })).toContainText('Acte de mariage');
  await fiche(page).getByRole('button', { name: 'Ouvrir le dossier Archives' }).click();
  await expect(names).toHaveCount(2);
  await expect(names.nth(0)).toHaveValue('Acte de naissance');
  await expect(names.nth(1)).toHaveValue('Acte de mariage');
});

/** Where the camera is does not matter: distances from Paul, who stays. */
async function from(page: Page, name: string) {
  const [a, b] = [await box(page, name), await box(page, 'Paul')];
  return { x: a.x - b.x, y: a.y - b.y };
}
async function carry(page: Page, name: string, dx: number, dy: number) {
  const b = await box(page, name);
  await page.mouse.move(b.x + 60, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 60 + dx / 2, b.y + 20 + dy / 2, { steps: 4 });
  await page.mouse.move(b.x + 60 + dx, b.y + 20 + dy, { steps: 4 });
  await page.mouse.up();
}

test('a card goes where it is put, alone or with its branch', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  const [marc, lea, claire] = [await from(page, 'Marc'), await from(page, 'Léa'), await from(page, 'Claire')];
  await carry(page, 'Marc', 40, 150);
  await expect(fiche(page)).toHaveCount(0);
  let now = await from(page, 'Marc');
  expect(Math.abs(now.x - marc.x - 40)).toBeLessThan(6);
  expect(Math.abs(now.y - marc.y - 150)).toBeLessThan(6);
  expect(Math.abs((await from(page, 'Léa')).y - lea.y)).toBeLessThan(2);

  // Those who hang from him come along; one step to undo.
  await page.getByRole('button', { name: 'Emmener sa branche' }).click();
  now = await from(page, 'Léa');
  expect(Math.abs(now.x - lea.x - 40)).toBeLessThan(6);
  expect(Math.abs(now.y - lea.y - 150)).toBeLessThan(6);
  expect(Math.abs((await from(page, 'Claire')).y - claire.y - 150)).toBeLessThan(6);

  await page.reload();
  expect(Math.abs((await from(page, 'Léa')).y - lea.y - 150)).toBeLessThan(6);
  // A plain click still opens the page, from where one card goes home.
  await card(page, 'Léa').click();
  await fiche(page).getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: 'Remettre à sa place dans l’arbre' }).click();
  expect(Math.abs((await from(page, 'Léa')).y - lea.y)).toBeLessThan(2);
  await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await page.getByRole('menuitem', { name: 'Ranger les cartes déplacées' }).click();
  expect(Math.abs((await from(page, 'Marc')).y - marc.y)).toBeLessThan(2);
  await page.keyboard.press('Control+Z');
  expect(Math.abs((await from(page, 'Marc')).y - marc.y - 150)).toBeLessThan(6);
  await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await expect(page.getByRole('menuitem', { name: 'Ranger les cartes déplacées' })).toBeVisible();
});

test('undoing a branch takes one step, and Escape gives a card up', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  const [marc, lea] = [await from(page, 'Marc'), await from(page, 'Léa')];
  await carry(page, 'Marc', 0, 120);
  await page.getByRole('button', { name: 'Emmener sa branche' }).click();
  await page.getByRole('status').getByRole('button', { name: 'Annuler' }).click();
  expect(Math.abs((await from(page, 'Marc')).y - marc.y)).toBeLessThan(2);
  expect(Math.abs((await from(page, 'Léa')).y - lea.y)).toBeLessThan(2);
  const b = await box(page, 'Marc');
  await page.mouse.move(b.x + 60, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + 160, { steps: 5 });
  await expect(page.locator('.person.is-held')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  expect(Math.abs((await from(page, 'Marc')).y - marc.y)).toBeLessThan(2);
  await expect(fiche(page)).toHaveCount(0);
});

test.describe('under a finger', () => {
  test.use({ hasTouch: true, viewport: { width: 900, height: 800 } });
  test('a drag moves the board, a long press moves the card, a tap opens it', async ({ page, context }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Voir un exemple' }).click();
    const cdp = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
    const marc = await from(page, 'Marc');
    const slide = async (wait: number) => {
      const b = await box(page, 'Marc');
      const [x, y] = [b.x + b.width / 3, b.y + b.height / 2];
      await touch('touchStart', x, y);
      await page.waitForTimeout(wait);
      for (let i = 1; i <= 6; i++) await touch('touchMove', x - i * 5, y + i * 15);
      await touch('touchEnd');
      return b;
    };
    const before = await slide(0);
    const after = await box(page, 'Marc');
    expect(after.y - before.y).toBeGreaterThan(50);
    expect(Math.abs((await from(page, 'Marc')).y - marc.y)).toBeLessThan(2);

    const [paul] = [await box(page, 'Paul')];
    await slide(500);
    expect((await from(page, 'Marc')).y - marc.y).toBeGreaterThan(70);
    expect(Math.abs((await box(page, 'Paul')).y - paul.y)).toBeLessThan(2);
    await expect(fiche(page)).toHaveCount(0);
    await card(page, 'Marc').tap();
    await expect(fiche(page)).toBeVisible();
  });
});

test('everything can be undone', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await expect(page.locator('[data-person]')).toHaveCount(21);
  await card(page, 'Marc').click();
  await fiche(page).getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitem', { name: 'Supprimer cette personne' }).click();
  await expect(page.locator('[data-person]')).toHaveCount(20);
  await page.keyboard.press('Control+Z');
  await expect(page.locator('[data-person]')).toHaveCount(21);
  await page.keyboard.press('Control+Shift+Z');
  await expect(page.locator('[data-person]')).toHaveCount(20);
});

test('only the ancestors, then everyone; and finding someone', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Voir un exemple' }).click();
  await card(page, 'Léa').click();
  await fiche(page).getByRole('button', { name: 'Autres actions' }).click();
  await page.getByRole('menuitemradio', { name: 'Ses ancêtres' }).click();
  await expect(page.locator('[data-person]')).toHaveCount(9);
  await page.keyboard.press('Control+K');
  await page.getByLabel('Nom à chercher').fill('zoe');
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-person]')).toHaveCount(21);
  await expect(card(page, 'Zoé')).toHaveClass(/is-here/);
});

test('the page for the family opens alone, shows everything and changes nothing', async ({ page, context }, info) => {
  await first(page, 'Louise');
  await card(page, 'Louise').click();
  await fiche(page).getByLabel('Date de naissance').fill('vers 1890');
  await copyPicture(page);
  await fiche(page).getByLabel('Lieu de naissance').press('Enter');
  await page.keyboard.press('Control+V');
  await fiche(page).getByRole('button', { name: 'Note', exact: true }).click();
  await expect(page.getByLabel('Texte de la note')).toBeFocused();
  await page.keyboard.type('</script><b>rien</b>');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await page.getByRole('menuitem', { name: 'Partager à la famille' }).click();
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Fabriquer la page' }).click();
  const file = info.outputPath('famille.html');
  await (await saved).saveAs(file);

  await context.setOffline(true);
  const family = await context.newPage();
  await family.goto(`file://${file}`);
  await expect(card(family, 'Louise').locator('img')).toBeVisible();
  await expect(family.getByRole('toolbar')).toHaveCount(0);
  await card(family, 'Louise').click();
  await expect(fiche(family).getByLabel('Texte de la note')).toHaveValue('</script><b>rien</b>');
  await expect(fiche(family).getByLabel('Texte de la note')).not.toBeEditable();
  await expect(fiche(family).getByLabel('Date de naissance')).toHaveValue('vers 1890');
});

test('a backup and a GEDCOM bring the tree back', async ({ page }, info) => {
  await first(page);
  await card(page, 'Louise').click();
  await copyPicture(page);
  await page.keyboard.press('Control+V');
  await expect(fiche(page).getByRole('button', { name: 'Voir l’image' })).toBeVisible();
  await page.keyboard.press('Escape');
  for (const [item, name] of [['Sauvegarder dans un fichier', 'a.hestia'], ['Exporter en GEDCOM', 'a.ged']] as const) {
    await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
    const saved = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: item }).click();
    await (await saved).saveAs(info.outputPath(name));
  }
  expect(readFileSync(info.outputPath('a.ged'), 'utf8')).toContain('1 NAME Louise /Martin/');
  for (const name of ['a.hestia', 'a.ged']) {
    await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('menuitem', { name: 'Importer un arbre' }).click();
    await (await chooser).setFiles(info.outputPath(name));
    await expect(page.getByText('1 personne importée.')).toBeVisible();
    await expect(card(page, 'Louise')).toBeVisible();
    await expect(card(page, 'Louise').locator('img')).toHaveCount(name === 'a.hestia' ? 1 : 0);
  }
  await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(3);
});

test('opens without network', async ({ page, context }) => {
  await first(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await context.setOffline(true);
  await page.reload();
  await expect(card(page, 'Louise')).toBeVisible();
});
