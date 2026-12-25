import { describe, expect, it } from 'vitest';
import * as M from './index';

const person = (given: string, more: Partial<M.Person> = {}) => M.blankPerson({ id: given, given, ...more });
/** Builds a tree from "a+b>c,d" families. */
function family(...lines: string[]): M.Recs {
  const recs = new Map<string, M.Rec>();
  lines.forEach((line, i) => {
    const [parents, kids] = line.split('>');
    const partners = parents!.split('+').filter(Boolean);
    const children = (kids ?? '').split(',').filter(Boolean);
    for (const n of [...partners, ...children]) if (!recs.has(n)) recs.set(n, person(n));
    const u = M.blankUnion({ id: `u${i}`, partners });
    recs.set(u.id, u);
    for (const c of children) recs.set(M.childId(u.id, c), { id: M.childId(u.id, c), kind: 'child', union: u.id, child: c, nature: 'birth' });
  });
  return recs;
}
const place = (recs: M.Recs) => {
  const kin = M.readKin(recs);
  return { kin, layout: M.layoutTree(kin, M.shown(kin, 'all', null)) };
};
function expectSound(recs: M.Recs) {
  const { kin, layout } = place(recs);
  const cards = [...layout.people];
  expect(cards.length).toBe(kin.people.length);
  const rows = new Map<number, number[]>();
  for (const [, p] of cards) {
    expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    rows.set(p.y, [...(rows.get(p.y) ?? []), p.x]);
  }
  for (const xs of rows.values()) {
    xs.sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(M.CARD_W);
  }
  for (const u of kin.unions) {
    const kids = kin.childrenOf(u.id);
    if (u.partners.length + kids.length < 2) continue;
    const at = layout.unions.get(u.id);
    expect(at, u.id).toBeDefined();
    expect(at!.lanes.flatMap((l) => l.children).sort()).toEqual(kids.map((k) => k.child).sort());
    for (const p of u.partners) for (const k of kids) expect(layout.people.get(p)!.y).toBeLessThan(layout.people.get(k.child)!.y);
  }
  for (const r of M.routes(kin, layout)) expect(r.d).not.toMatch(/NaN|undefined/);
  return { kin, layout };
}
const middle = (l: M.Layout, id: string) => l.people.get(id)!.x + M.CARD_W / 2;

describe('dates', () => {
  it.each([
    ['12/03/1892', '1892-03-12', '12 mars 1892'],
    ['1er août 1914', '1914-08-01', '1er août 1914'],
    ['mars 1892', '1892-03', 'mars 1892'],
    ['3/1892', '1892-03', 'mars 1892'],
    ['1892', '1892', '1892'],
    ['vers 1890', '~1890', 'vers 1890'],
    ['av. 1890', '<1890', 'avant 1890'],
    ['après mars 1890', '>1890-03', 'après mars 1890'],
    ['entre 1890 et 1895', '1890/1895', 'entre 1890 et 1895'],
    ['1890-1895', '1890/1895', 'entre 1890 et 1895'],
    ['1 vendémiaire an I', '1792-09-22', '22 septembre 1792'],
    ['18 brumaire an VIII', '1799-11-09', '9 novembre 1799'],
    ['11 nivôse an 14', '1806-01-01', '1er janvier 1806'],
    ['31/02/1900', '"31/02/1900', '31/02/1900'],
    ['un dimanche', '"un dimanche', 'un dimanche'],
    ['', '', ''],
  ])('%s', (typed, stored, shown) => {
    expect(M.parseWhen(typed)).toBe(stored);
    expect(M.formatWhen(stored)).toBe(shown);
    // What is shown can be typed back.
    expect(M.parseWhen(M.formatWhen(stored))).toBe(stored);
  });
  it('knows leap years', () => {
    expect(M.writeDay(1900, 2, 29)).toBeNull();
    expect(M.writeDay(1904, 2, 29)).toBe('1904-02-29');
  });
  it('orders and shortens', () => {
    const list = ['1900', '', '<1890', '1890-05-02', '~1885'];
    expect([...list].sort((a, b) => (M.whenKey(a) < M.whenKey(b) ? -1 : 1))).toEqual(['~1885', '<1890', '1890-05-02', '1900', '']);
    expect(M.shortWhen('~1890')).toBe('~1890');
    expect(M.shortWhen('1890-05-02')).toBe('1890');
    expect(M.whenPhrase('1890-05-02')).toBe('le 2 mai 1890');
  });
});

describe('editing', () => {
  const start = (...lines: string[]) => new M.Draft(family(...lines));
  const kinOf = (d: M.Draft) => M.readKin(d.now());

  it('adds parents to the same union, then a second set', () => {
    const d = start('>a');
    M.join(d, person('p'), 'parent', 'a');
    M.join(d, person('m'), 'parent', 'a');
    expect(kinOf(d).unions.filter((u) => u.partners.length)).toHaveLength(1);
    expect(kinOf(d).parents('a')).toEqual(['p', 'm']);
    M.join(d, person('x'), 'parent', 'a');
    expect(kinOf(d).origins('a').map((l) => l.nature)).toEqual(['birth', 'adoption']);
  });
  it('ties brothers and sisters without parents, who get them later', () => {
    const d = new M.Draft(new Map([['a', person('a')]]));
    M.join(d, person('b'), 'sibling', 'a');
    expect(kinOf(d).siblings('a')).toEqual(['b']);
    M.join(d, person('p'), 'parent', 'b');
    expect(kinOf(d).parents('a')).toEqual(['p']);
  });
  it('gives a missing parent to the children, or starts a new couple', () => {
    const one = start('p>a');
    M.join(one, person('m'), 'partner', 'p', { adoptChildren: true });
    expect(kinOf(one).parents('a')).toEqual(['p', 'm']);
    const two = start('p>a');
    M.join(two, person('m'), 'partner', 'p');
    expect(kinOf(two).parents('a')).toEqual(['p']);
    expect(kinOf(two).unionsOf('p')).toHaveLength(2);
  });
  it('adds a child to the chosen union', () => {
    const d = start('p+m>a', 'p+n>b');
    M.join(d, person('c'), 'child', 'p', { union: 'u1' });
    expect(kinOf(d).parents('c')).toEqual(['p', 'n']);
    M.join(d, person('e'), 'child', 'p', { union: null });
    expect(kinOf(d).parents('e')).toEqual(['p']);
  });
  it('refuses to make someone their own ancestor', () => {
    const kin = M.readKin(family('a+b>c', 'c+d>e'));
    expect(M.canJoin(kin, 'e', 'parent', 'a')).toBe(false);
    expect(M.canJoin(kin, 'a', 'child', 'e')).toBe(false);
    expect(M.canJoin(kin, 'b', 'partner', 'a')).toBe(false);
    expect(M.canJoin(kin, 'd', 'child', 'a')).toBe(true);
  });
  it('removes a person with their documents, and undoes it exactly', () => {
    const base = new Map(family('a+b>c'));
    const n = M.blankItem({ type: 'note', target: 'a' });
    base.set(n.id, n);
    const d = new M.Draft(base);
    M.removePerson(d, 'a');
    const after = d.now();
    expect(after.has('a') || after.has(n.id)).toBe(false);
    expect(M.readKin(after).parents('c')).toEqual(['b']);
    expect(M.apply(after, M.invert(d.changes()))).toEqual(base);
  });
  it('leaves no empty union behind', () => {
    const d = start('a+b');
    M.removePerson(d, 'a');
    expect([...d.now().keys()]).toEqual(['b']);
    const e = start('a>b');
    M.removeChildLink(e, M.childId('u0', 'b'));
    expect([...e.now().keys()].sort()).toEqual(['a', 'b']);
  });
});

describe('layout', () => {
  it('centres children under their parents', () => {
    const { layout } = expectSound(family('p+m>a,b,c'));
    expect(Math.abs(layout.unions.get('u0')!.x - middle(layout, 'b'))).toBeLessThan(2);
  });
  it('puts each side of the family on its side, without crossings', () => {
    const { layout } = expectSound(family('gf+gm>f,f2,f3', 'hf+hm>m,m2', 'f+m>a,b'));
    const x = (id: string) => middle(layout, id);
    const f = Math.sign(x('m') - x('f'));
    expect(Math.sign(x('f') - x('f2'))).toBe(f);
    expect(Math.sign(x('m2') - x('m'))).toBe(f);
    expect(Math.abs(x('m') - x('f'))).toBeLessThan(M.CARD_W + 80);
  });
  it('handles several marriages', () => {
    const { layout } = expectSound(family('p+a>a1,a2', 'p+b>b1', 'p+c>c1', 'p>x'));
    const ys = ['p', 'a', 'b', 'c'].map((id) => layout.people.get(id)!.y);
    expect(new Set(ys).size).toBe(1);
  });
  it('handles unknown parents, people alone and separate families', () => {
    expectSound(family('>a,b,c', 'a+d>e', 'x+y', 'z'));
    expectSound(new Map());
    expectSound(new Map([['a', person('a')]]));
  });
  it('handles an uncle who marries his niece, cousins, and two brothers with two sisters', () => {
    const { layout } = expectSound(family('a+b>c,d', 'c+e>f', 'd+f>g'));
    expect(layout.people.get('g')!.y).toBeGreaterThan(layout.people.get('d')!.y);
    expectSound(family('a+b>c,d', 'c+e>f', 'd+g>h', 'f+h>i,j'));
    expectSound(family('a+b>c,d', 'e+f>g,h', 'c+g>i', 'd+h>j'));
  });
  it('draws even a tree that eats its tail', () => {
    const { kin, layout } = place(family('a+b>c', 'c+d>a'));
    expect(layout.people.size).toBe(kin.people.length);
  });
  it('keeps birth order when nothing stands in the way', () => {
    const recs = new Map(family('p+m>a,b,c'));
    for (const [id, y] of [['a', '1950'], ['b', '1940'], ['c', '1945']] as const) recs.set(id, person(id, { birth: { date: y, place: '' } }));
    const { layout } = expectSound(recs);
    expect(['a', 'b', 'c'].sort((x, y) => middle(layout, x) - middle(layout, y))).toEqual(['b', 'c', 'a']);
  });
  it('holds with random families, small and large', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 120; round++) {
      const lines: string[] = [];
      const people = ['n0', 'n1'];
      let next = 2;
      const size = round < 110 ? 4 + rnd(14) : 120;
      for (let i = 0; i < size; i++) {
        const partners = [people[rnd(people.length)]!];
        if (rnd(4) > 0) {
          const other = rnd(5) === 0 ? people[rnd(people.length)]! : `n${next++}`;
          if (other !== partners[0]) partners.push(other);
        }
        const kids = Array.from({ length: rnd(5) }, () => `n${next++}`);
        lines.push(`${rnd(12) === 0 && kids.length > 1 ? '' : partners.join('+')}>${kids.join(',')}`);
        people.push(...partners, ...kids);
      }
      // Unions that make a loop are not something the app can create.
      const recs = family(...lines);
      const kin = M.readKin(recs);
      if (kin.people.some((p) => M.ancestors(kin, p.id).has(p.id))) continue;
      try {
        expectSound(recs);
      } catch (e) {
        throw new Error(`${lines.join(' ')}\n${e}`);
      }
    }
  });
  it('places two thousand people quickly', () => {
    const lines: string[] = [];
    let level = ['r0', 'r1'];
    let next = 0;
    while (next < 2000) {
      const kids: string[] = [];
      for (let i = 0; i < level.length; i += 1) {
        const mine = Array.from({ length: 1 + ((i * 7) % 3) }, () => `k${next++}`);
        lines.push(`${level[i]}+s${next}>${mine.join(',')}`);
        kids.push(...mine);
      }
      level = kids;
    }
    const recs = family(...lines);
    const t = performance.now();
    expectSound(recs);
    expect(performance.now() - t).toBeLessThan(4000);
  });
});

describe('items on the board', () => {
  it('follow the person they were put by, and never hide anyone', () => {
    const { layout } = place(family('p+m>a,b'));
    const p = layout.people.get('p')!;
    const spot = M.spotAt(layout, { x: p.x + 4, y: p.y + 4, w: 200, h: 100 });
    expect(spot.near).toBe('p');
    const at = M.placeItems([M.blankItem({ id: 'n', type: 'note', spot })], layout).get('n')!;
    for (const c of layout.people.values()) {
      expect(at.x < c.x + M.CARD_W && c.x < at.x + at.w && at.y < c.y + M.CARD_H && c.y < at.y + at.h).toBe(false);
    }
  });
});

describe('who is shown', () => {
  const kin = M.readKin(family('gf+gm>f,u', 'f+m>a,b', 'a+s>c', 'u+v>w'));
  const list = (f: M.Focus) => [...M.shown(kin, f, 'a')].sort().join(' ');
  it('ancestors, descendants, close family', () => {
    expect(list('up')).toBe('a f gf gm m');
    expect(list('down')).toBe('a c s');
    expect(list('near')).toBe('a b c f gf gm m s');
    expect(M.shown(kin, 'all', 'a').size).toBe(kin.people.length);
  });
  it('search ignores accents and order', () => {
    const recs = new Map<string, M.Rec>([['1', person('Émile', { id: '1', surname: 'Vautrin' })], ['2', person('Odette', { id: '2', surname: 'Roussel' })]]);
    expect(M.searchPeople(M.readKin(recs), 'vau emi').map((p) => p.id)).toEqual(['1']);
  });
});

describe('folders', () => {
  const item = (id: string, target: string | null, type: M.ItemType = 'note') => M.blankItem({ id, target, type, text: id });
  const recs = new Map(family('a+b>c'));
  for (const i of [item('box', 'a', 'folder'), item('inner', 'box', 'folder'), item('n1', 'box'), item('n2', 'inner'), item('pic', 'inner', 'image'), item('other', 'a', 'folder')]) recs.set(i.id, i);
  recs.set('a', person('a', { portrait: 'pic', dead: true }));
  const kin = M.readKin(recs);
  it('hold items and folders', () => {
    expect(M.contents(kin, 'a').map((i) => i.id).sort()).toEqual(['box', 'inner', 'n1', 'n2', 'other', 'pic']);
    expect(M.papers(kin, 'a')).toBe(3);
    expect(M.outermost(kin, kin.item('n2')!).id).toBe('box');
  });
  it('never go into themselves', () => {
    expect(M.canMove(kin, 'box', 'inner')).toBe(false);
    expect(M.canMove(kin, 'box', 'box')).toBe(false);
    expect(M.canMove(kin, 'n1', 'box')).toBe(false);
    expect(M.canMove(kin, 'inner', 'other')).toBe(true);
  });
  it('move with what they hold; a portrait stays while it is in the same page', () => {
    const d = new M.Draft(recs);
    M.moveItem(d, 'inner', 'other');
    expect(d.get('a')).toMatchObject({ portrait: 'pic' });
    M.moveItem(d, 'other', 'b');
    expect(M.papers(M.readKin(d.now()), 'b')).toBe(2);
    expect(d.get('a')).toMatchObject({ portrait: null });
    M.moveItem(d, 'n1', null, { x: 0, y: 0, w: 1, h: 1, near: null });
    expect(M.readKin(d.now()).loose.map((i) => i.id)).toEqual(['n1']);
  });
  it('leave with their owner, or alone', () => {
    const d = new M.Draft(recs);
    M.removeItem(d, 'inner');
    expect([...d.now().keys()].filter((k) => ['inner', 'n2', 'pic'].includes(k))).toEqual([]);
    expect(d.get('a')).toMatchObject({ portrait: null });
    expect(M.apply(d.now(), M.invert(d.changes()))).toEqual(recs);
    const e = new M.Draft(recs);
    M.removePerson(e, 'a');
    expect(M.readKin(e.now()).loose).toEqual([]);
    expect([...e.now().values()].some((r) => r.kind === 'item')).toBe(false);
  });
  it('keep what they hold private, and give it to a GEDCOM', () => {
    const living = new Map(recs).set('a', person('a', { birth: { date: '1990', place: '' } }));
    expect(M.forFamily(living, { livingDetails: false, board: true }).some((r) => r.kind === 'item')).toBe(false);
    const loose = new Map(recs).set('box', { ...item('box', null, 'folder') });
    expect(M.forFamily(loose, { livingDetails: true, board: false }).map((r) => r.id)).not.toContain('n2');
    expect(M.exportGedcom(recs, 't')).toContain('1 NOTE n2');
  });
});

describe('what the family receives', () => {
  it('keeps the details of the living home', () => {
    const recs = new Map(M.sampleTree().map((r) => [r.id, r]));
    const kin = M.readKin(recs);
    const lea = kin.people.find((p) => p.given === 'Léa')!;
    const secret = M.blankItem({ type: 'note', target: lea.id, text: 'secret' });
    recs.set(secret.id, secret);
    const out = M.forFamily(recs, { livingDetails: false, board: false });
    // An id may hold any four digits in a row.
    const text = JSON.stringify(out).replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'id');
    expect(text).toContain('Léa');
    expect(text).toContain('Tonnelier');
    for (const s of ['secret', '1994', 'Architecte', 'guinguette', 'À vérifier']) expect(text).not.toContain(s);
    expect(M.forFamily(recs, { livingDetails: true, board: true })).toEqual([...recs.values()]);
  });
});

const GED = `0 HEAD
1 CHAR UTF-8
0 @I1@ INDI
1 NAME Jean Pierre /MARTIN/
1 SEX M
1 BIRT
2 DATE ABT 1890
2 PLAC Poitiers,86000,Vienne,,FRANCE,
2 SOUR @S1@
3 PAGE vue 12
1 DEAT Y
1 OCCU Forgeron
1 BAPM
2 DATE 3 VEND 5
1 NOTE Première ligne
2 CONT Deuxième
2 CONC  suite
1 OBJE
2 FILE https://example.org/acte
2 TITL Acte
1 OBJE
2 FILE C:\\photos\\jean.jpg
1 FAMS @F1@
0 @I2@ INDI
1 NAME Marie /DUPONT/
1 SEX F
0 @I3@ INDI
1 NAME Paul /MARTIN/
1 BIRT
2 DATE @#DFRENCH R@ 18 BRUM 8
1 FAMC @F1@
2 PEDI adopted
0 @F1@ FAM
1 HUSB @I1@
1 WIFE @I2@
1 CHIL @I3@
1 MARR
2 DATE BET 1910 AND 1912
1 DIV
2 DATE 1920
0 @S1@ SOUR
1 TITL Registre de Poitiers
0 TRLR`;

describe('GEDCOM', () => {
  it('reads people, families, dates, notes and files', () => {
    const { recs, files, people, unions } = M.importGedcom(GED);
    expect([people, unions]).toEqual([3, 1]);
    const jean = recs.find((r): r is M.Person => r.kind === 'person' && r.given === 'Jean Pierre')!;
    expect(jean).toMatchObject({ surname: 'MARTIN', sex: 'm', dead: true, job: 'Forgeron', birth: { date: '~1890', place: 'Poitiers, 86000, Vienne, FRANCE' } });
    expect(jean.facts[0]).toMatchObject({ label: 'Baptême' });
    const items = recs.filter((r): r is M.Item => r.kind === 'item');
    expect(items.map((i) => i.text || i.url)).toEqual(['Première ligne\nDeuxième suite', 'Naissance : Registre de Poitiers, vue 12', 'https://example.org/acte']);
    expect(files).toMatchObject([{ person: jean.id, path: 'C:\\photos\\jean.jpg' }]);
    const paul = recs.find((r): r is M.Person => r.kind === 'person' && r.given === 'Paul')!;
    expect(paul.birth.date).toBe('1799-11-09');
    expect(recs.find((r) => r.kind === 'union')).toMatchObject({ start: { date: '1910/1912' }, end: 'divorce', endDate: '1920' });
    expect(recs.find((r) => r.kind === 'child')).toMatchObject({ nature: 'adoption' });
  });
  it('comes back the same after an export', () => {
    const recs = new Map(M.sampleTree().map((r) => [r.id, r]));
    const long = M.blankItem({ type: 'note', target: M.readKin(recs).people[0]!.id, text: `${'mot '.repeat(150)}fin\n\n@fin` });
    recs.set(long.id, long);
    const text = M.exportGedcom(recs, 'Essai');
    expect(Math.max(...text.split('\r\n').map((l) => l.length))).toBeLessThan(256);
    const back = M.importGedcom(text);
    const strip = (list: Iterable<M.Rec>) =>
      [...list].flatMap((r) => (r.kind === 'person' ? [JSON.stringify({ ...r, id: 0, facts: r.facts.map((f) => ({ ...f, id: 0 })) })] : [])).sort();
    expect(strip(back.recs)).toEqual(strip(recs.values()));
    expect(back.recs.filter((r) => r.kind === 'child')).toHaveLength([...recs.values()].filter((r) => r.kind === 'child').length);
    const texts = back.recs.flatMap((r) => (r.kind === 'item' ? [r.text] : []));
    expect(texts).toContain(long.text);
  });
  it('reads old alphabets', () => {
    const ansel = Uint8Array.from([...'1 CHAR ANSEL\n1 NAME '].map((c) => c.charCodeAt(0)).concat([0xe2, 0x45, 0x6d, 0x69, 0x6c, 0x65]));
    expect(M.decodeGedcom(ansel)).toContain('Émile');
    const ansi = Uint8Array.from([...'1 CHAR ANSI\n1 NAME '].map((c) => c.charCodeAt(0)).concat([0xc9, 0x6d]));
    expect(M.decodeGedcom(ansi)).toContain('Ém');
    expect(M.decodeGedcom(new TextEncoder().encode('é'))).toBe('é');
  });
  it('survives nonsense', () => {
    expect(M.importGedcom('bonjour\n\n9 X').recs).toEqual([]);
  });
});

describe('sample', () => {
  it('is a sound tree', () => {
    const { kin } = expectSound(new Map(M.sampleTree().map((r) => [r.id, r])));
    expect(kin.people).toHaveLength(21);
  });
});

describe('the map', () => {
  const list = (text: string) => M.readSteps(text).map((s) => [s.date, s.place, s.text]);

  it('reads the lists people find about a regiment', () => {
    expect(list(`1914
Août
- 22 : [Leernes (Belgique)](https://example.org/x)
- 23 : Fontaine-Valmont (Belgique)
1915
- Janvier 1915 : Berry au Bac (02)
- Mars 1915 :Saint-Pol-sur-Ternoise (Pas-de-Calais)
- Décembre 1917 - Grugies (02)`)).toEqual([
      ['1914-08-22', 'Leernes (Belgique)', ''],
      ['1914-08-23', 'Fontaine-Valmont (Belgique)', ''],
      ['1915-01', 'Berry au Bac (02)', ''],
      ['1915-03', 'Saint-Pol-sur-Ternoise (Pas-de-Calais)', ''],
      ['1917-12', 'Grugies (02)', ''],
    ]);
  });
  it.each<[string, Array<[string, string, string]>]>([
    ['22 août 1914 : Leernes (Belgique), premiers combats', [['1914-08-22', 'Leernes (Belgique)', 'premiers combats']]],
    ['du 3 au 12 mai 1915 - Berry-au-Bac (02)', [['1915-05-03/1915-05-12', 'Berry-au-Bac (02)', '']]],
    ['Du 28 août au 2 septembre 1914 : Guise', [['1914-08-28/1914-09-02', 'Guise', '']]],
    ['de mars à juin 1916 : Fort de Vaux, blessé au bras', [['1916-03/1916-06', 'Fort de Vaux', 'blessé au bras']]],
    ['Le 1er septembre 1914, à Verdun — garde du fort', [['1914-09-01', 'Verdun', 'garde du fort']]],
    ['12/03/16 ; Ornes ; relève', [['1916-03-12', 'Ornes', 'relève']]],
    ['Date\tLieu\tNote\n2/8/1914\tPoitiers\tmobilisé\n5/8/1914\tToul\t', [['1914-08-02', 'Poitiers', 'mobilisé'], ['1914-08-05', 'Toul', '']]],
    ['2/8/1914;10/8/1914;Poitiers;caserne', [['1914-08-02/1914-08-10', 'Poitiers', 'caserne']]],
    ['1916-02-21 Verdun', []],
    ['Verdun, 21 février 1916', [['1916-02-21', 'Verdun', '']]],
    ['Poitiers, Vienne, France', [['', 'Poitiers, Vienne, France', '']]],
    ['2 bataillons à Verdun', [['', '2 bataillons à Verdun', '']]],
    ['12 mars 1915 : Ornes\nLe régiment passe la nuit dans la carrière.\n15 mars : Verdun', [['1915-03-12', 'Ornes', 'Le régiment passe la nuit dans la carrière.'], ['1915-03-15', 'Verdun', '']]],
    ['22 août 1914\nCharleroi\n24 août 1914\nPhilippeville', [['1914-08-22', 'Charleroi', ''], ['1914-08-24', 'Philippeville', '']]],
    ['1914[modifier | modifier le code]\nAoût [modifier]\n22 : Leernes (Belgique)', [['1914-08-22', 'Leernes (Belgique)', '']]],
    ['30 décembre 1914 : Arras\n3 janvier : Lens', [['1914-12-30', 'Arras', ''], ['1915-01-03', 'Lens', '']]],
    ['', []],
  ])('reads %j', (text, want) => {
    if (want.length || !text) expect(list(text)).toEqual(want);
    else expect(list(text)).toEqual([['1916-02-21', 'Verdun', '']]);
  });
  it('writes a list it can read again', () => {
    const steps = M.readSteps('22 août 1914 : Leernes (Belgique), premiers combats\ndu 3 au 12 mai 1915 : Berry-au-Bac (02)\n1916 : Verdun\nde mars à juin 1917 : Craonne');
    expect(M.writeSteps(steps)).toContain('du 3 au 12 mai 1915 : Berry-au-Bac (02)');
    expect(list(M.writeSteps(steps))).toEqual(steps.map((s) => [s.date, s.place, s.text]));
  });

  it('knows what the name of a place says', () => {
    expect(M.readPlace('Poitiers, 86194, Vienne, Poitou-Charentes, FRANCE')).toEqual({ name: 'Poitiers', dept: '86', country: 'FR', hints: ['poitou-charentes'] });
    expect(M.readPlace('Grugies (02)')).toMatchObject({ name: 'Grugies', dept: '02', country: 'FR' });
    expect(M.readPlace('Leernes (Belgique)')).toMatchObject({ name: 'Leernes', dept: '', country: 'BE' });
    expect(M.readPlace('Paris 14e')).toMatchObject({ name: 'Paris' });
    expect(M.readPlace('Bruay, Pas-de-Calais')).toMatchObject({ name: 'Bruay', dept: '62' });
    expect(M.placeId('Berry-au-Bac (02)')).toBe(M.placeId('berry au bac, 02'));
    expect(M.placeId('  ')).toBe('');
    expect(M.shortPlace('Leernes (Belgique)')).toBe('Leernes');
  });
  it('picks the place meant, and says when it is a guess', () => {
    const c = (name: string, dept: string, population: number, lat = 48, lon = 2): M.Candidate => ({ name, dept, country: 'FR', area: [], label: dept, population, lat, lon });
    const denis = [c('Saint-Denis', '974', 155634, -20.9, 55.4), c('Saint-Denis', '93', 149077, 48.9, 2.4), c('Saint-Denis', '11', 523, 43.4, 2.2), c('Saint-Denis-en-Val', '45', 7766)];
    expect(M.choosePlace(M.readPlace('Saint-Denis (11)'), denis)).toMatchObject({ place: { dept: '11' }, unsure: false });
    expect(M.choosePlace(M.readPlace('Saint-Denis'), denis)?.unsure).toBe(true);
    expect(M.choosePlace(M.readPlace('Saint-Denis'), denis, { lat: 48.8, lon: 2.3 })?.place.dept).toBe('93');
    expect(M.choosePlace(M.readPlace('St Denis (Seine-Saint-Denis)'), denis)?.place.dept).toBe('93');
    expect(M.choosePlace(M.readPlace('Saint-Denis (Belgique)'), denis)).toBeNull();
    expect(M.choosePlace(M.readPlace('Leernes'), [c('Lerné', '37', 351)])).toBeNull();
    expect(M.choosePlace(M.readPlace('Nantes'), [c('Nantes', '44', 320000), c('Nantes-en-Ratier', '38', 400, 44.9, 5.8)])).toMatchObject({ place: { dept: '44' }, unsure: false });
    const maixent = [c('Saint-Maixent', '72', 700), c('Saint-Maixent-l’École', '79', 7000, 46.4, -0.2)];
    expect(M.choosePlace(M.readPlace('Saint-Maixent'), maixent)?.unsure).toBe(true);
    expect(M.choosePlace(M.readPlace('Saint-Maixent (72)'), maixent)?.unsure).toBe(false);
    expect(M.choosePlace(M.readPlace('Douaumont'), [c('Douaumont-Vaux', '55', 81)])).toMatchObject({ unsure: true });
  });

  const here = (lat: number, lon = 0) => ({ lat, lon });
  const go = (...dates: string[]) => M.schedule(dates.map((date, i) => ({ date, i })), (s) => here(s.i));
  it('stands where the dates say, and moves in between', () => {
    const day = (s: string) => M.whenSpan(s)![0];
    const stops = go('1914-08-02', '1914-08-10/1914-08-20', '1914-08-30');
    expect(M.standAt(stops, day('1914-08-02') - 50)).toMatchObject({ stop: 0, part: 0 });
    expect(M.standAt(stops, day('1914-08-15'))).toMatchObject({ stop: 1, part: 0, at: here(1) });
    expect(M.standAt(stops, day('1914-08-25'))!.at.lat).toBeCloseTo(1.5);
    expect(M.standAt(stops, day('1914-08-30') + 99)).toMatchObject({ stop: 2, at: here(2) });
  });
  it('keeps time going forward whatever the dates are', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let round = 0; round < 400; round++) {
      const dates = Array.from({ length: 1 + rnd(9) }, () => {
        const y = 1914 + rnd(3);
        const m = String(1 + rnd(12)).padStart(2, '0');
        return ['', String(y), `${y}-${m}`, `${y}-${m}-0${1 + rnd(9)}`, `~${y}`, `<${y}-${m}`, `>${y}`, '"en été', `${y}-${m}-01/${y + 1}`][rnd(9)]!;
      });
      const stops = go(...dates);
      expect(stops.length).toBe(dates.length);
      stops.forEach((s, i) => {
        expect(s.leave).toBeGreaterThanOrEqual(s.arrive);
        if (i) expect(s.arrive).toBeGreaterThanOrEqual(stops[i - 1]!.leave);
      });
      let last = -Infinity;
      for (let u = 0; u <= 1; u += 0.05) {
        const t = M.filmDay(stops, u);
        expect(t).toBeGreaterThanOrEqual(last - 1e-6);
        expect(Number.isFinite(M.standAt(stops, t)!.at.lat)).toBe(true);
        last = t;
      }
      expect(M.filmDay(stops, 1)).toBeCloseTo(stops.at(-1)!.arrive);
      const share = M.filmShare(stops, M.filmDay(stops, 0.5));
      expect(M.filmDay(stops, share)).toBeCloseTo(M.filmDay(stops, 0.5), 4);
    }
  });
  it('gathers points that touch', () => {
    const p = (lat: number, lon: number, weight = 1) => ({ lat, lon, weight });
    const points = [p(47.2, -1.55, 5), p(47.25, -1.5), p(45.76, 4.83)];
    expect(M.gather(points, 4).map((g) => g.points.length)).toEqual([2, 1]);
    expect(M.gather(points, 12).length).toBe(3);
    expect(M.gather(points, 0).length).toBe(1);
  });

  it('knows a life by its places', () => {
    const recs = new Map(family('A+B>C'));
    recs.set('A', person('A', { birth: { date: '1890', place: 'Tours' }, death: { date: '1950', place: 'Lyon' }, facts: [{ id: 'f', label: 'Résidence', text: '', date: '1930', place: 'Blois' }] }));
    recs.set('C', person('C', { birth: { date: '1920', place: 'Paris' } }));
    recs.set('u0', { ...(recs.get('u0') as M.Union), start: { date: '1915', place: 'Dijon' } });
    const kin = M.readKin(recs);
    expect(M.lifeOnMap(kin, 'A').map((h) => h.place)).toEqual(['Tours', 'Dijon', 'Paris', 'Blois', 'Lyon']);
    expect(M.happenings(kin, new Set(['A', 'B', 'C'])).length).toBe(5);
  });

  it('keeps places and journeys with whom they belong to', () => {
    const recs = new Map(family('A+B>C'));
    const place = (name: string): M.Place => ({ id: M.placeId(name), kind: 'place', name, lat: 1, lon: 2, unsure: false });
    recs.set('A', person('A', { birth: { date: '1890', place: 'Tours' }, dead: true }));
    recs.set('C', person('C', { birth: { date: '2000', place: 'Paris' } }));
    for (const n of ['Tours', 'Paris', 'Verdun', 'Brest']) recs.set(M.placeId(n), place(n));
    const war = M.blankJourney({ id: 'j', person: 'A', steps: [M.blankStep({ place: 'Verdun', date: '1916' })] });
    recs.set('j', war);
    recs.set('k', M.blankJourney({ id: 'k', person: 'C', steps: [M.blankStep({ place: 'Brest' })] }));
    recs.set('d', M.blankItem({ id: 'd', type: 'link', target: 'j' }));
    recs.set('e', M.blankItem({ id: 'e', type: 'link', target: 'k' }));
    recs.set('odd', { id: 'odd', kind: 'hologram' } as unknown as M.Rec);
    const kin = M.readKin(recs);
    expect(kin.loose).toEqual([]);
    expect(kin.journeysOf('A')).toEqual([war]);
    expect(kin.place('tours')?.name).toBe('Tours');
    const sent = M.forFamily(recs, { livingDetails: false, board: true }).map((r) => r.id);
    expect(sent).toEqual(expect.arrayContaining(['j', 'd', 'place.tours', 'place.verdun']));
    for (const id of ['k', 'e', 'place.paris', 'place.brest', 'odd']) expect(sent).not.toContain(id);
    const d = new M.Draft(recs);
    M.removePerson(d, 'A');
    expect(d.now().has('j') || d.now().has('d')).toBe(false);
  });

  it('takes coordinates from a GEDCOM and gives them back', () => {
    const ged = '0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME Jean /Roy/\n1 BIRT\n2 DATE 1890\n2 PLAC Saint-Denis, 974, La Réunion\n3 MAP\n4 LATI S20.9469\n4 LONG E55.4461\n1 DEAT\n2 PLAC Nantes\n3 MAP\n4 LATI 47.23\n4 LONG -1.55\n1 BURI\n2 PLAC Nulle part\n3 MAP\n4 LATI N0\n4 LONG E0\n0 TRLR';
    const read = M.importGedcom(ged).recs;
    const places = read.filter((r) => r.kind === 'place');
    expect(places.map((p) => [p.name, p.lat, p.lon])).toEqual([['Saint-Denis, 974, La Réunion', -20.9469, 55.4461], ['Nantes', 47.23, -1.55]]);
    const person = read.find((r) => r.kind === 'person')!;
    const war = M.blankJourney({ person: person.id, title: 'Guerre', steps: M.readSteps('2 août 1914 : Nantes') });
    const out = M.exportGedcom(new Map([...read, war].map((r) => [r.id, r])), 'x');
    expect(out).toContain('4 LATI S20.9469');
    expect(out).toContain('4 LONG W1.55');
    expect(out).toContain('2 août 1914 : Nantes');
    expect(M.importGedcom(out).recs.filter((r) => r.kind === 'place').length).toBe(2);
  });
  it('has an example that can be drawn without looking anything up', () => {
    const kin = M.readKin(new Map(M.sampleTree().map((r) => [r.id, r])));
    const all = [...M.happenings(kin, new Set(kin.people.map((p) => p.id))), ...kin.journeys.flatMap((j) => j.steps)];
    expect(all.filter((h) => !kin.place(h.place)).map((h) => h.place)).toEqual([]);
    expect(M.schedule(kin.journeys[0]!.steps, (s) => kin.place(s.place)).length).toBe(8);
  });
});

describe('cards moved by hand', () => {
  const at = (l: M.Layout, id: string) => l.people.get(id)!;
  const shifted = (recs: Map<string, M.Rec>, shifts: Record<string, [number, number]>) => {
    for (const [id, [x, y]] of Object.entries(shifts)) recs.set(id, { ...(recs.get(id) as M.Person), shift: { x, y } });
    const kin = M.readKin(recs);
    const auto = M.layoutTree(kin, M.shown(kin, 'all', null));
    return { kin, auto, layout: M.withShifts(kin, auto) };
  };
  /** Where each line starts and ends. */
  const ends = (d: string) => {
    const n = d.match(/-?[\d.]+(?:e-?\d+)?/g)!.map(Number);
    return [n[0]!, n[1]!, n.at(-2)!, n.at(-1)!] as const;
  };

  it('changes nothing until someone is moved', () => {
    const { auto, layout } = shifted(new Map(family('A+B>C,D')), {});
    expect(layout).toBe(auto);
  });
  it('moves that card only, and its links follow', () => {
    const { kin, auto, layout } = shifted(new Map(family('A+B>C,D')), { C: [-300, 40] });
    expect(at(layout, 'C')).toEqual({ x: at(auto, 'C').x - 300, y: at(auto, 'C').y + 40 });
    for (const id of ['A', 'B', 'D']) expect(at(layout, id)).toEqual(at(auto, id));
    const line = M.routes(kin, layout).find((r) => r.child === 'C')!;
    const [, , x, y] = ends(line.d);
    expect(x).toBeCloseTo(at(layout, 'C').x + M.CARD_W / 2);
    expect(y).toBeCloseTo(at(layout, 'C').y);
  });
  it('keeps the way home when the family grows', () => {
    const { auto, layout } = shifted(new Map(family('A+B>C,D', 'C+E>F,G,H,I')), { C: [70, 30] });
    expect(at(layout, 'C').x - at(auto, 'C').x).toBe(70);
  });
  it('goes back on its row, and to its place, when close', () => {
    const { auto } = shifted(new Map(family('A+B>C,D')), {});
    const home = at(auto, 'C');
    expect(M.shiftTo(auto, auto.people, 'C', { x: home.x + 5, y: home.y - 6 })).toBeNull();
    expect(M.shiftTo(auto, auto.people, 'C', { x: home.x + 80, y: home.y - 6 })).toEqual({ x: 80, y: 0 });
    expect(M.shiftTo(auto, auto.people, 'C', { x: home.x + 80, y: at(auto, 'A').y + 4 })).toEqual({ x: 80, y: at(auto, 'A').y - home.y });
    expect(M.shiftTo(auto, auto.people, 'C', { x: home.x + 80, y: home.y + 33 })).toEqual({ x: 80, y: 33 });
  });
  it('knows who hangs from someone', () => {
    const kin = M.readKin(new Map(family('A+B>C,D', 'C+E>F', 'F+G>H')));
    expect([...M.branch(kin, 'C')].sort()).toEqual(['C', 'E', 'F', 'G', 'H']);
    expect([...M.branch(kin, 'D')]).toEqual(['D']);
  });
  it('puts a new relative next to someone who was moved', () => {
    const recs = new Map(family('A+B>C'));
    recs.set('C', { ...(recs.get('C') as M.Person), shift: { x: 400, y: 0 } });
    const d = new M.Draft(recs);
    M.join(d, person('N'), 'child', 'C');
    expect((d.get('N') as M.Person).shift).toEqual({ x: 400, y: 0 });
  });
  it('ties every link to its cards, wherever they are put', () => {
    let seed = 11;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const sample = new Map(M.sampleTree().map((r) => [r.id, r]));
    for (let round = 0; round < 250; round++) {
      const base = new Map(round % 2 ? sample : family('A+B>C,D,E', 'C+F>G,H', 'C+I>J', 'D+K>L', 'G+L>M'));
      const ids = [...base.values()].filter((r) => r.kind === 'person').map((r) => r.id);
      const shifts = Object.fromEntries(Array.from({ length: 1 + rnd(5) }, () => [ids[rnd(ids.length)]!, [rnd(1600) - 800, rnd(900) - 450] as [number, number]]));
      const { kin, layout } = shifted(base, shifts);
      const lines = M.routes(kin, layout);
      for (const l of lines) expect(l.d).not.toMatch(/NaN|undefined|Infinity/);
      for (const u of kin.unions) {
        // One line for each child, that ends on the edge of the card.
        for (const c of kin.childrenOf(u.id)) {
          const mine = lines.filter((l) => l.kind === 'child' && l.id === c.id);
          expect(mine.length, `${u.id} ${c.child}`).toBe(1);
          const [, , x, y] = ends(mine[0]!.d);
          const p = at(layout, c.child);
          expect(x >= p.x - 0.1 && x <= p.x + M.CARD_W + 0.1 && y >= p.y - 0.1 && y <= p.y + M.CARD_H + 0.1, `${mine[0]!.d} → ${p.x},${p.y}`).toBe(true);
        }
      }
    }
  });
});

describe('trees seen together', () => {
  const tree = (id: string, recs: M.Recs): M.Part => ({ tree: id, title: id, recs });
  const own = (...recs: M.Rec[]) => new Map(recs.map((r) => [r.id, r]));
  const named = (recs: M.Recs, names: Record<string, Partial<M.Person>>) => {
    const out = new Map(recs);
    for (const [id, init] of Object.entries(names)) out.set(id, { ...(out.get(id) as M.Person), ...init });
    return out;
  };
  /** Union ids of their own, so that two trees do not share them. */
  const other = (recs: M.Recs, mark: string) => {
    const at = (id: string) => (/^u\d/.test(id) ? mark + id : id);
    return new Map([...recs.values()].map((r) => (r.kind === 'child' ? { ...r, union: at(r.union), id: M.childId(at(r.union), r.child) } : { ...r, id: at(r.id) })).map((r) => [r.id, r as M.Rec]));
  };
  /** Father's side: K, his parents P + M, his father's parents. Mother's side: the same three, her parents. */
  const father = named(family('GP+GM>P', 'P+M>K'), { K: { given: 'Kim', surname: 'Roy', birth: { date: '1995-04-03', place: 'Tours' } }, P: { given: 'Paul', surname: 'Roy', birth: { date: '1960', place: '' } }, M: { given: 'Marie', surname: 'Lebrun' }, GP: { given: 'Louis', surname: 'Roy' }, GM: { given: 'Anne', surname: 'Petit' } });
  const mother = other(named(family('gp+gm>m,t', 'p+m>k,s'), { k: { given: 'Kim', surname: 'ROY', birth: { date: '1995-04-03', place: 'Tours, Indre-et-Loire, France' } }, p: { given: 'Paul', surname: 'Roy' }, m: { given: 'Marie Jeanne', surname: 'Lebrun', birth: { date: '1962-01-09', place: '' } }, s: { given: 'Sam', surname: 'Roy' }, t: { given: 'Tom', surname: 'Lebrun' }, gp: { given: 'Jules', surname: 'Lebrun' }, gm: { given: 'Rose', surname: 'Morin' } }), 'v');
  const parts = [tree('father', father), tree('mother', mother)];
  const all = own(M.makeSame('K', 'k'), M.makeSame('p', 'P'), M.makeSame('M', 'm'));

  it('puts them side by side until someone is in both', () => {
    const { recs } = M.joinTrees(parts, own());
    expect(M.readKin(recs).people.length).toBe(12);
  });
  it('makes one family of the two, without a double', () => {
    const { recs, from } = M.joinTrees(parts, all);
    const kin = M.readKin(recs);
    expect(kin.people.length).toBe(9);
    expect(kin.unions.length).toBe(3);
    expect(kin.parents('K').sort()).toEqual(['M', 'P']);
    expect(kin.siblings('K')).toEqual(['s']);
    expect([...M.ancestors(kin, 'K')].sort()).toEqual(['GM', 'GP', 'M', 'P', 'gm', 'gp']);
    expect(from.get('K')).toEqual([{ tree: 'father', id: 'K' }, { tree: 'mother', id: 'k' }]);
    expect(kin.person('M')).toMatchObject({ given: 'Marie Jeanne', birth: { date: '1962-01-09' } });
    expect(kin.person('K')!.birth.place).toBe('Tours, Indre-et-Loire, France');
    expectSound(recs);
  });
  it('leaves the two trees as they are', () => {
    const before = JSON.stringify([...father, ...mother]);
    M.joinTrees(parts, all);
    expect(JSON.stringify([...father, ...mother])).toBe(before);
  });
  it('joins the parents of a child known in both, when one tree knows only one of them', () => {
    const a = family('A+B>C');
    const b = other(family('b>c,d'), 'v');
    const { recs } = M.joinTrees([tree('a', a), tree('b', b)], own(M.makeSame('C', 'c'), M.makeSame('B', 'b')));
    const kin = M.readKin(recs);
    expect(kin.unions.length).toBe(1);
    expect(kin.children('A').sort()).toEqual(['C', 'd']);
  });
  it('keeps two sets of parents when nothing says they are the same', () => {
    const { recs } = M.joinTrees(parts, own(M.makeSame('K', 'k')));
    expect(M.readKin(recs).parents('K').length).toBe(4);
  });
  it('says where the trees disagree', () => {
    const b = named(mother, { p: { given: 'Paul', surname: 'Roy', birth: { date: '1961-02-01', place: '' }, job: 'Marin' } });
    const { differences, recs } = M.joinTrees([parts[0]!, tree('mother', b)], all);
    expect(differences.get('P')).toEqual([{ what: 'Naissance', said: [{ tree: 'father', text: '1960' }, { tree: 'mother', text: '1er février 1961' }] }]);
    expect(recs.get('P')).toMatchObject({ birth: { date: '1960' }, job: 'Marin' });
    expect(differences.has('K')).toBe(false);
  });
  it('takes a tree and its changed copy for the same people', () => {
    const copy = named(father, { P: { given: 'Paul', surname: 'Roy', job: 'Meunier' } });
    const { recs } = M.joinTrees([tree('a', father), tree('b', copy)], own());
    expect(M.readKin(recs).people.length).toBe(5);
    expect(recs.get('P')).toMatchObject({ job: 'Meunier' });
    expect(M.guessSame([tree('a', father), tree('b', copy)], own())).toEqual([]);
  });
  it('brings notes, documents and journeys along with whom they belong to', () => {
    const b = new Map<string, M.Rec>(mother);
    b.set('n', M.blankItem({ id: 'n', type: 'note', target: 'k' }));
    b.set('w', M.blankItem({ id: 'w', type: 'note', target: 'vu1' }));
    b.set('j', M.blankJourney({ id: 'j', person: 'm' }));
    const { recs } = M.joinTrees([parts[0]!, tree('mother', b)], all);
    const kin = M.readKin(recs);
    expect(kin.itemsOf('K').map((i) => i.id)).toEqual(['n']);
    expect(kin.itemsOf('u1').map((i) => i.id)).toEqual(['w']);
    expect(kin.journeysOf('M').length).toBe(1);
  });
  it('keeps its own arrangement of the cards', () => {
    const moved = named(father, { K: { given: 'Kim', surname: 'Roy', shift: { x: 9, y: 9 } } });
    const plain = M.joinTrees([tree('father', moved), parts[1]!], all).recs;
    expect((plain.get('K') as M.Person).shift).toBeNull();
    const put = M.joinTrees(parts, own(...all.values(), M.putOf('k', { x: 40, y: 0 }))).recs;
    expect((put.get('K') as M.Person).shift).toEqual({ x: 40, y: 0 });
  });

  it('finds who is in both, and what says so', () => {
    const found = M.guessSame(parts, own());
    expect(found.map((g) => [g.a.id, g.b.id, g.sure])).toEqual([['K', 'k', true], ['M', 'm', false], ['P', 'p', false]]);
    expect(found[2]!.why).toEqual(expect.arrayContaining(['même nom', 'conjoint : Marie', 'enfant : Kim']));
    expect(M.guessSame(parts, own(M.makeSame('k', 'K'), M.makeSame('P', 'p', false))).map((g) => g.a.id)).toEqual(['M']);
  });
  it.each<[string, Partial<M.Person>, Partial<M.Person>, boolean]>([
    ['a father and a son', { birth: { date: '1870', place: '' } }, { birth: { date: '1899', place: '' } }, false],
    ['a year off, and nothing else to say so', { birth: { date: '1870', place: '' } }, { birth: { date: '1871-02-03', place: '' } }, false],
    ['a year off, and the same village', { birth: { date: '1870', place: 'Dissay' } }, { birth: { date: '1871-02-03', place: 'Dissay (86)' } }, true],
    ['hidden names', { given: 'Privé' }, { given: 'Privé' }, false],
    ['one letter apart', { surname: 'Lefebvre' }, { surname: 'Lefèbre', birth: { date: '1870', place: '' } }, false],
    ['one letter apart, same birth', { surname: 'Lefebvre', birth: { date: '1870-01-02', place: '' } }, { surname: 'Lefèbre', birth: { date: '1870-01-02', place: '' } }, true],
    ['another family', { surname: 'Roy' }, { surname: 'Morin' }, false],
    ['a man and a woman', { sex: 'f' }, { sex: 'm' }, false],
  ])('%s', (_, a, b, want) => {
    const one = (id: string, init: Partial<M.Person>) => tree(id, new Map([[id, person(id, { given: 'Camille', surname: 'Durand', ...init })]]));
    expect(M.guessSame([one('a', a), one('b', b)], own()).length > 0).toBe(want);
  });
  it('goes back to separate people', () => {
    const { from } = M.joinTrees(parts, all);
    expect(M.tiesOf(all, from.get('K')!).map((s) => s.people)).toEqual([['K', 'k']]);
  });
  it('is sound whoever is joined with whom', () => {
    let seed = 5;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    const ids = (recs: M.Recs) => [...recs.values()].filter((r) => r.kind === 'person').map((r) => r.id);
    const [as, bs] = [ids(father), ids(mother)];
    for (let round = 0; round < 200; round++) {
      const ties = Array.from({ length: rnd(6) }, () => M.makeSame(as[rnd(as.length)]!, bs[rnd(bs.length)]!));
      const { recs } = M.joinTrees(parts, own(...ties));
      const { kin, layout } = place(recs);
      expect(layout.people.size).toBe(kin.people.length);
      for (const l of M.routes(kin, layout)) expect(l.d).not.toMatch(/NaN|undefined/);
      for (const r of recs.values()) if (r.kind === 'child') expect(kin.person(r.child) && kin.union(r.union)).toBeTruthy();
      expect(M.importGedcom(M.exportGedcom(recs, 'x')).people).toBe(kin.people.length);
    }
  });
});

describe('registers and censuses', () => {
  const dated = (date: string, place = '') => ({ date, place });
  const at = (list: M.Census[], year: number) => list.find((c) => c.year === year);
  const tree = family('Jean+Anne>Paul,Rose', 'Paul+Lise>Kim') as Map<string, M.Rec>;
  const put = (id: string, change: Partial<M.Person>) => tree.set(id, { ...(tree.get(id) as M.Person), ...change });
  put('Jean', { birth: dated('1840', 'Lusignan'), death: dated('1899-05-02', 'Poitiers') });
  put('Paul', { birth: dated('1866-03-01', 'Poitiers (Vienne)'), death: dated('1925', 'Niort') });
  put('Rose', { birth: dated('1874', 'Dissay') });
  put('Kim', { birth: dated('1895-08-09', 'Niort') });
  const kin = M.readKin(tree);
  const of = (id: string, recs: M.Recs = tree) => M.censusesFor(recs, M.readKin(recs), id);

  it('lists the censuses of a life, with what is in doubt', () => {
    expect(of('Paul').map((c) => c.year)).toEqual([1866, 1872, 1876, 1881, 1886, 1891, 1896, 1901, 1906, 1911, 1921]);
    expect(at(of('Paul'), 1866)!.maybe).toBe(true);
    expect(at(of('Paul'), 1872)!.maybe).toBe(false);
    // Nothing is known of Lise but her child.
    expect(of('Lise').map((c) => c.year)).toEqual([]);
    expect(of('Kim').at(-1)!.year).toBe(1946);
    expect(of('nobody')).toEqual([]);
  });
  it('says where they most likely lived', () => {
    expect(at(of('Paul'), 1872)!.place).toBe('Dissay'); // with his parents, where his sister was born
    expect(at(of('Paul'), 1896)!.place).toBe('Niort');
    expect(at(of('Rose'), 1896)!.place).toBe('Dissay');
    expect(M.homeAt(kin, 'Lise', 1896)).toBe('Niort');
  });
  it('allows for dates that are not sure', () => {
    const recs = new Map(tree).set('Paul', { ...(tree.get('Paul') as M.Person), birth: dated('~1870'), death: dated('') });
    const list = of('Paul', recs);
    expect(list[0]!.year).toBe(1866);
    expect(at(list, 1872)!.maybe).toBe(true);
    expect(at(list, 1886)!.maybe).toBe(false);
    expect(at(list, 1946)!.maybe).toBe(true);
  });
  it('keeps what came of a search, and forgets it with the person', () => {
    const draft = new M.Draft(tree);
    M.saySearch(draft, 'Paul', 1896, true, { register: 'r', page: 12 });
    M.saySearch(draft, 'Paul', 1901, false);
    let recs = draft.now();
    expect(at(of('Paul', recs), 1896)!.search).toMatchObject({ found: true, page: 12 });
    expect(at(of('Paul', recs), 1901)!.search!.found).toBe(false);
    const again = new M.Draft(recs);
    M.saySearch(again, 'Paul', 1901, null);
    expect(at(of('Paul', again.now()), 1901)!.search).toBeUndefined();
    const gone = new M.Draft(recs);
    M.removePerson(gone, 'Paul');
    recs = gone.now();
    expect([...recs.values()].some((r) => r.kind === 'search')).toBe(false);
  });
  it('marks pages, and grows with them', () => {
    const r = M.blankRegister({ id: 'r', title: 'Niort 1896', date: '1896', pages: 10 });
    const draft = new M.Draft(new Map([['r', r as M.Rec]]));
    M.markLeaf(draft, 'r', 4, { state: 'again', text: 'Roy' });
    M.markLeaf(draft, 'r', 4, { state: 'found', url: 'https://x.fr/4' });
    M.markLeaf(draft, 'r', 12, {});
    const recs = draft.now();
    expect(M.leavesOf(recs, 'r').map((l) => [l.page, l.state, l.text])).toEqual([[4, 'found', 'Roy'], [12, 'seen', '']]);
    expect((recs.get('r') as M.Register).pages).toBe(12);
    expect(M.censusOf(r)).toBe(1896);
    expect(M.censusOf({ ...r, date: '1897' })).toBe(null);
    expect(M.censusOf({ ...r, type: 'civil' })).toBe(null);
    const undo = new M.Draft(recs);
    M.markLeaf(undo, 'r', 4, { state: null });
    expect(M.leafAt(undo.now(), 'r', 4)).toBeUndefined();
    M.removeRegister(undo, 'r');
    expect(undo.now().size).toBe(0);
  });
  it.each([
    ['Niort - Recensement de population 1896 - 6 M 123 | Archives', 'census', '1896', 'Niort'],
    ['Listes nominatives, Poitiers, 1872', 'census', '1872', 'Poitiers (Vienne)'],
    ['Dissay. Naissances 1873-1882 (9 E 95/12)', 'civil', '1873/1882', 'Dissay'],
    ['Visionneuse', 'other', '', ''],
    ['Tables décennales 1883-1892', 'civil', '1883/1892', ''],
  ])('reads “%s”', (title, type, date, place) => {
    expect(M.readTitle(title, ['Niort', 'Poitiers (Vienne)', 'Dissay'])).toEqual({ type, date, place });
  });
  it('goes into a joined tree, once per person and census', () => {
    const [a, b] = [new M.Draft(tree), new M.Draft(new Map([['paul', person('paul') as M.Rec]]))];
    M.saySearch(a, 'Paul', 1896, false);
    M.saySearch(b, 'paul', 1896, true);
    const same = M.makeSame('Paul', 'paul');
    const { recs } = M.joinTrees([{ tree: 'a', title: 'A', recs: a.now() }, { tree: 'b', title: 'B', recs: b.now() }], new Map([[same.id, same]]));
    const searches = [...recs.values()].filter((r) => r.kind === 'search');
    expect(searches).toMatchObject([{ person: 'Paul', year: 1896, found: true }]);
  });
});
