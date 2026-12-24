import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

const card = (page: Page, name: string) => page.locator('[data-person]').filter({ hasText: name }).first();
const cards = (page: Page) => page.locator('[data-person]');
const fiche = (page: Page) => page.getByTestId('fiche');

/** An invented family: Kim, both parents, and one side of their grandparents. */
const FATHER = `0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Kim /Roy/
1 BIRT
2 DATE 3 APR 1995
2 PLAC Tours
1 FAMC @F1@
0 @I2@ INDI
1 NAME Paul /Roy/
1 SEX M
1 BIRT
2 DATE 1960
1 FAMC @F2@
1 FAMS @F1@
0 @I3@ INDI
1 NAME Marie /Lebrun/
1 SEX F
1 FAMS @F1@
0 @I4@ INDI
1 NAME Louis /Roy/
1 SEX M
1 FAMS @F2@
0 @F1@ FAM
1 HUSB @I2@
1 WIFE @I3@
1 CHIL @I1@
0 @F2@ FAM
1 HUSB @I4@
1 CHIL @I2@
0 TRLR`;
const MOTHER = `0 HEAD
1 SOUR MYHERITAGE
1 CHAR UTF-8
0 @I500001@ INDI
1 NAME Kim /Roy/
1 BIRT
2 DATE 3 APR 1995
1 FAMC @F500001@
0 @I500002@ INDI
1 NAME Marie Jeanne /Lebrun/
1 SEX F
1 BIRT
2 DATE 9 JAN 1962
1 FAMC @F500002@
1 FAMS @F500001@
0 @I500003@ INDI
1 NAME Paul /Roy/
1 SEX M
1 BIRT
2 DATE 1 FEB 1961
1 FAMS @F500001@
0 @I500004@ INDI
1 NAME Jules /Lebrun/
1 SEX M
1 FAMS @F500002@
0 @I500005@ INDI
1 NAME Tom /Lebrun/
1 SEX M
1 FAMC @F500002@
0 @F500001@ FAM
1 HUSB @I500003@
1 WIFE @I500002@
1 CHIL @I500001@
0 @F500002@ FAM
1 HUSB @I500004@
1 CHIL @I500002@
1 CHIL @I500005@
0 TRLR`;
const ged = (name: string, text: string) => ({ name: `${name}.ged`, mimeType: 'text/plain', buffer: Buffer.from(text) });

async function father(page: Page) {
  await page.goto('/');
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Importer un arbre' }).click();
  await (await chooser).setFiles(ged('Côté papa', FATHER));
  await expect(cards(page)).toHaveCount(4);
}
const menu = async (page: Page, item: string) => {
  await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await page.getByRole('menuitem', { name: item }).click();
};
const same = (page: Page) => page.getByRole('dialog', { name: 'Qui est dans plusieurs arbres ?' });
/** Both trees, joined, with only Kim tied so far. */
async function joined(page: Page) {
  await father(page);
  await menu(page, 'Réunir des arbres');
  const dialog = page.getByRole('dialog', { name: 'Réunir des arbres' });
  await expect(dialog.getByRole('button', { name: 'Réunir' })).toBeDisabled();
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Importer un autre arbre' }).click();
  await (await chooser).setFiles(ged('Côté maman', MOTHER));
  await expect(dialog.getByRole('checkbox', { name: /Côté maman 5 personnes/ })).toBeChecked();
  await expect(dialog.getByLabel('Nom de la réunion')).toHaveValue('Côté papa et Côté maman');
  await dialog.getByRole('button', { name: 'Réunir' }).click();
  await expect(same(page)).toBeVisible();
}

test.beforeEach(({ page }) => {
  page.on('pageerror', (e) => {
    throw e;
  });
});

test('two trees are seen as one, and stay two', async ({ page }) => {
  await joined(page);
  // Same name and same day of birth: tied without asking. The parents have to be confirmed.
  await expect(same(page).getByRole('region', { name: 'Reliées (1)' })).toContainText('Kim Roy');
  await expect(cards(page)).toHaveCount(8);
  await same(page).getByRole('group', { name: 'Paul Roy' }).getByRole('button', { name: 'Même personne' }).click();
  await same(page).getByRole('group', { name: 'Marie Lebrun' }).getByRole('button', { name: 'Même personne' }).click();
  await expect(same(page).getByRole('region', { name: 'Reliées (3)' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(cards(page)).toHaveCount(6);
  await expect(page.getByRole('button', { name: '3 en commun' })).toBeVisible();

  // One page for the two, that says where they disagree, and where to change it.
  await card(page, 'Paul').click();
  const trees = fiche(page).getByRole('region', { name: 'Dans les arbres' });
  await expect(trees).toContainText('Naissance');
  await expect(trees).toContainText('1er février 1961');
  await expect(fiche(page).getByLabel('Date de naissance')).toHaveAttribute('readonly');
  await trees.getByRole('button', { name: 'Modifier dans « Côté maman »' }).click();
  await expect(page.getByRole('button', { name: 'Menu de l’arbre' })).toContainText('Côté maman');
  await expect(cards(page)).toHaveCount(5);
  await fiche(page).getByLabel('Métier').fill('Marin');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Revenir à « Côté papa et Côté maman »' }).click();
  await expect(cards(page)).toHaveCount(6);
  await card(page, 'Paul').click();
  await expect(fiche(page).getByLabel('Métier')).toHaveValue('Marin');
  await page.keyboard.press('Escape');

  // The first tree never heard of it.
  await page.getByRole('group', { name: 'Arbres réunis' }).getByRole('button', { name: 'Côté papa', exact: true }).click();
  await expect(cards(page)).toHaveCount(4);
  await card(page, 'Paul').click();
  await expect(fiche(page).getByLabel('Métier')).toHaveValue('');
});

test('people are tied by hand, parted, and it can be undone', async ({ page }) => {
  await joined(page);
  await same(page).getByRole('group', { name: 'Paul Roy' }).getByRole('button', { name: 'Non' }).click();
  await expect(same(page).getByRole('group', { name: 'Paul Roy' })).toHaveCount(0);
  await same(page).getByLabel('Une personne').fill('louis');
  await same(page).getByRole('button', { name: /Louis Roy/ }).click();
  await same(page).getByLabel('La même, dans un autre arbre').fill('roy');
  // Only the other tree is offered.
  await expect(same(page).getByRole('button', { name: /Louis Roy/ })).toHaveCount(1);
  await same(page).getByLabel('La même, dans un autre arbre').fill('jules');
  await same(page).getByRole('button', { name: /Jules Lebrun/ }).click();
  await same(page).getByRole('button', { name: 'Relier', exact: true }).click();
  await expect(same(page).getByRole('region', { name: 'Reliées (2)' })).toBeVisible();
  await expect(cards(page)).toHaveCount(7);
  await same(page).getByRole('group', { name: 'Louis Roy' }).getByRole('button', { name: 'Séparer' }).click();
  await expect(cards(page)).toHaveCount(8);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Z');
  await expect(cards(page)).toHaveCount(7);
  await page.reload();
  await expect(cards(page)).toHaveCount(7);
});

test('cards move in the joined tree without moving in the others', async ({ page }) => {
  await joined(page);
  await page.keyboard.press('Escape');
  const still = async (name: string) => {
    let last = '';
    await expect.poll(async () => { const now = JSON.stringify(await card(page, name).boundingBox()); const ok = now === last; last = now; return ok; }, { intervals: [150] }).toBe(true);
    return (await card(page, name).boundingBox())!;
  };
  const gap = async () => (await still('Kim')).y - (await still('Louis')).y;
  const before = await gap();
  const b = await still('Kim');
  await page.mouse.move(b.x + 60, b.y + 20);
  await page.mouse.down();
  await page.mouse.move(b.x + 60, b.y + 150, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByText('Kim : carte déplacée.')).toBeVisible();
  const after = await gap();
  expect(after - before).toBeGreaterThan(80);
  await page.reload();
  expect(Math.abs((await gap()) - after)).toBeLessThan(6);
  await page.getByRole('group', { name: 'Arbres réunis' }).getByRole('button', { name: 'Côté papa', exact: true }).click();
  await expect(cards(page)).toHaveCount(4);
  await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await expect(page.getByRole('menuitem', { name: 'Ranger les cartes déplacées' })).toHaveCount(0);
});

test('a tree is copied, a joined one becomes a tree of its own, and leaving one out is said', async ({ page }, info) => {
  await joined(page);
  await page.keyboard.press('Escape');
  await menu(page, 'En faire un arbre à part');
  await expect(page.getByText('Voici un arbre à part')).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Ajouter au tableau' })).toBeVisible();
  await expect(cards(page)).toHaveCount(8);
  await menu(page, 'Copier l’arbre');
  await expect(page.getByRole('button', { name: 'Menu de l’arbre' })).toContainText('(copie)');
  await card(page, 'Kim').click();
  await fiche(page).getByLabel('Métier').fill('Luthier');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');

  // The page for the family holds the joined tree whole.
  await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await page.getByRole('menuitemradio', { name: 'Côté papa et Côté maman' }).first().click();
  await expect(page.getByRole('group', { name: 'Arbres réunis' })).toBeVisible();
  await card(page, 'Kim').click();
  await expect(fiche(page).getByLabel('Métier')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await menu(page, 'Partager à la famille');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Fabriquer la page' }).click();
  const file = info.outputPath('famille.html');
  await (await download).saveAs(file);
  expect(readFileSync(file, 'utf8')).toContain('Jules');

  await page.getByRole('group', { name: 'Arbres réunis' }).getByRole('button', { name: 'Côté maman', exact: true }).click();
  await expect(cards(page)).toHaveCount(5);
  await menu(page, 'Supprimer');
  await page.getByRole('button', { name: 'Supprimer l’arbre' }).click();
  await page.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await page.getByRole('menuitemradio', { name: 'Côté papa et Côté maman' }).first().click();
  await expect(page.getByText('« Côté maman » est introuvable')).toBeVisible();
  await expect(cards(page)).toHaveCount(4);
});

test('a change in another tab shows in the joined tree', async ({ page, context }) => {
  await joined(page);
  await page.keyboard.press('Escape');
  const other = await context.newPage();
  await other.goto('/');
  await other.getByRole('button', { name: 'Menu de l’arbre' }).click();
  await other.getByRole('menuitemradio', { name: 'Côté papa', exact: true }).click();
  await card(other, 'Louis').click();
  await fiche(other).getByLabel('Prénom').fill('Ludovic');
  await other.keyboard.press('Enter');
  await expect(card(page, 'Ludovic')).toBeVisible();
});
