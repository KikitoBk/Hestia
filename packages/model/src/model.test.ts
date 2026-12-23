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
    const text = JSON.stringify(out);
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
