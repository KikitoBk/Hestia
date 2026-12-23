import { Draft, join, type Role } from './edit';
import { blankItem, blankJourney, blankPerson } from './ids';
import { readKin } from './kin';
import { placeId } from './places';
import { readSteps } from './steps';
import type { Id, Person, Rec, Sex } from './types';

const PLACES = 'Nantes 47.234 -1.55|Angers 47.477 -0.562|La Rochelle 46.157 -1.186|Saumur 47.262 -0.081|Chinon 47.171 0.242|Rochefort 45.949 -0.971|Royan 45.629 -1.024|Tours 47.395 0.693|Lyon 45.767 4.824|Lille 50.635 3.052|Doué-la-Fontaine 47.191 -0.274|Rennes 48.111 -1.682|Vic-sur-Aisne (02) 49.411 3.112|Soissons (02) 49.375 3.329|Laon (02) 49.575 3.619|Guise (02) 49.896 3.628|Mayence (Allemagne) 49.982 8.28';

/** A made-up family, to see what a filled tree looks like. */
export function sampleTree(): Rec[] {
  const draft = new Draft(new Map());
  const ids = new Map<string, Id>();
  const add = (key: string, given: string, surname: string, sex: Sex, birth: [string, string?], more: Partial<Person>, role: Role, from?: string, options: Parameters<typeof join>[4] = {}) => {
    const p = blankPerson({ given, surname, sex, birth: { date: birth[0], place: birth[1] ?? '' }, ...more });
    ids.set(key, p.id);
    join(draft, p, role, from ? ids.get(from)! : null, options);
  };
  const died = (date: string, place = '') => ({ death: { date, place }, dead: true });
  const wed = (date: string, place = '') => ({ details: { type: 'marriage' as const, start: { date, place } } });
  const union = (a: string, b: string) => readKin(draft.now()).unionsOf(ids.get(a)!).find((u) => u.partners.includes(ids.get(b)!))!.id;

  add('lea', 'Léa', 'Vautrin', 'f', ['1994-05-17', 'Nantes'], { job: 'Architecte' }, 'alone');
  add('marc', 'Marc', 'Vautrin', 'm', ['1962-09-03', 'Angers'], { job: 'Professeur d’histoire' }, 'parent', 'lea');
  add('claire', 'Claire', 'Delorme', 'f', ['1965-02-21', 'La Rochelle'], { job: 'Infirmière' }, 'parent', 'lea');
  add('hugo', 'Hugo', 'Vautrin', 'm', ['1997-11-30', 'Nantes'], { job: 'Menuisier' }, 'sibling', 'lea');
  add('emile', 'Émile', 'Vautrin', 'm', ['1931-01-12', 'Saumur'], { job: 'Tonnelier', ...died('2009-07-04', 'Angers') }, 'parent', 'marc');
  add('odette', 'Odette', 'Roussel', 'f', ['1935-06-28', 'Chinon'], { job: 'Couturière' }, 'parent', 'marc');
  add('sylvie', 'Sylvie', 'Vautrin', 'f', ['1958-04-08', 'Angers'], {}, 'sibling', 'marc');
  add('paul', 'Paul', 'Vautrin', 'm', ['1966-12-19', 'Angers'], { job: 'Cuisinier' }, 'sibling', 'marc');
  add('henri', 'Henri', 'Delorme', 'm', ['1929-10-02', 'Rochefort'], { job: 'Marin pêcheur', ...died('1998-03-15', 'La Rochelle') }, 'parent', 'claire');
  add('jeanne', 'Jeanne', 'Maillard', 'f', ['1933-08-24', 'Royan'], { job: 'Institutrice', ...died('2016-12-01', 'La Rochelle') }, 'parent', 'claire');
  add('luc', 'Luc', 'Delorme', 'm', ['1960-07-14', 'La Rochelle'], { job: 'Capitaine de port' }, 'sibling', 'claire');
  add('auguste', 'Auguste', 'Vautrin', 'm', ['1899-03-05', 'Saumur'], { job: 'Tonnelier', ...died('1971') }, 'parent', 'emile');
  add('berthe', 'Berthe', 'Lemoine', 'f', ['~1903', 'Doué-la-Fontaine'], died('1980-02'), 'parent', 'emile');
  add('bernard', 'Bernard', 'Aubry', 'm', ['1955-05-05', 'Tours'], {}, 'partner', 'sylvie', wed('1981-06-20', 'Angers'));
  add('nora', 'Nora', 'Aubry', 'f', ['1984-01-09', 'Tours'], {}, 'child', 'sylvie', { union: union('sylvie', 'bernard') });
  add('ines', 'Inès', 'Benali', 'f', ['1970-10-11', 'Lyon'], { job: 'Photographe' }, 'partner', 'paul', { details: { type: 'couple', start: { date: '1996', place: '' } } });
  add('tom', 'Tom', 'Vautrin', 'm', ['1999-02-02', 'Lyon'], {}, 'child', 'paul', { union: union('paul', 'ines') });
  add('anna', 'Anna', 'Kowalski', 'f', ['1975-03-27', 'Lille'], {}, 'partner', 'paul', wed('2008-09-13', 'Lyon'));
  add('zoe', 'Zoé', 'Vautrin', 'f', ['2011-08-16', 'Lyon'], {}, 'child', 'paul', { union: union('paul', 'anna') });
  add('sam', 'Samuel', 'Girard', 'm', ['1992-12-05', 'Rennes'], { job: 'Développeur' }, 'partner', 'lea', { details: { type: 'pacs', start: { date: '2021-04-10', place: 'Nantes' } } });
  add('alma', 'Alma', 'Girard', 'f', ['2024-03-08', 'Nantes'], {}, 'child', 'lea', { union: union('lea', 'sam') });

  const put = <T extends Rec>(id: Id, change: Partial<T>) => draft.put({ ...(draft.get(id) as T), ...change });
  put(union('marc', 'claire'), { start: { date: '1990-06-16', place: 'La Rochelle' } });
  put(union('emile', 'odette'), { start: { date: '1956-04-07', place: 'Saumur' } });
  put(union('henri', 'jeanne'), { start: { date: '1957-08-31', place: 'Royan' } });
  put(union('auguste', 'berthe'), { start: { date: '~1926', place: 'Saumur' } });
  put(union('paul', 'ines'), { end: 'separation', endDate: '2004' });
  put(ids.get('emile')!, { facts: [{ id: 'f1', label: 'Service militaire', text: 'Classe 1951', date: '1951/1953', place: 'Tours' }] });
  const note = (target: string, title: string, text: string) => draft.put(blankItem({ type: 'note', target, title, text }));
  note(ids.get('emile')!, 'L’atelier', 'Il a repris l’atelier de son père rue du Port en 1958 et l’a gardé jusqu’à sa retraite.\n\nÀ retrouver : la photo de l’enseigne.');
  note(union('emile', 'odette'), 'Le mariage', 'Repas à la guinguette, au bord de la Loire. Odette avait cousu sa robe elle-même.');
  note(ids.get('henri')!, 'Son bateau', '« La Marie-Jeanne », immatriculée à La Rochelle.');
  draft.put(blankItem({ type: 'note', title: 'À vérifier', text: 'L’acte de naissance de Berthe : 1902 ou 1903 ?', spot: { x: 250, y: -20, w: 220, h: 118, near: ids.get('berthe')! } }));
  const war = blankJourney({
    person: ids.get('auguste')!,
    title: 'Grande Guerre',
    steps: readSteps(`16 avril 1918 : Saumur — Appelé avec la classe 1919
du 20 avril au 10 août 1918 : Tours — Instruction au dépôt
du 14 au 28 août 1918 : Vic-sur-Aisne (02) — Première montée en ligne
du 2 au 20 septembre 1918 : Soissons (02)
du 13 au 25 octobre 1918 : Laon (02) — Poursuite après le recul allemand
du 4 au 11 novembre 1918 : Guise (02) — Il y apprend l’armistice
de décembre 1918 à juin 1919 : Mayence (Allemagne) — Occupation de la Rhénanie
mars 1920 : Saumur — Démobilisé`),
  });
  draft.put(war);
  note(war.id, 'D’où viennent ces étapes', 'Un exemple inventé. Pour un vrai parcours : la fiche matricule donne les régiments et les dates, le journal du régiment donne les lieux.');
  for (const p of PLACES.split('|')) {
    const [, name, lat, lon] = p.match(/^(.+) (\S+) (\S+)$/)!;
    draft.put({ id: placeId(name!), kind: 'place', name: name!, lat: Number(lat), lon: Number(lon), unsure: false });
  }
  const folder = blankItem({ type: 'folder', title: 'Lettres d’Henri', spot: { x: 0, y: -190, w: 200, h: 150, near: ids.get('henri')! } });
  draft.put(folder);
  note(folder.id, 'Dakar, mars 1954', '« Ma chère maman, la mer est belle et le cuisinier est breton. »');
  note(folder.id, 'Boulogne, novembre 1955', 'Il annonce qu’il rentre pour de bon, et qu’il a rencontré une institutrice à Royan.');
  return [...draft.now().values()];
}
