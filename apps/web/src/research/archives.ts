import { searchKey } from '@hestia/model';

/** Where each department puts its archives online. Checked in December 2026; no address: found by a search. */
const DEPARTMENTS: ReadonlyArray<readonly [code: string, name: string, url: string]> = [
  ['01', 'Ain', 'https://www.archives.ain.fr/'],
  ['02', 'Aisne', 'https://archives.aisne.fr/'],
  ['03', 'Allier', 'https://archives.allier.fr/'],
  ['04', 'Alpes-de-Haute-Provence', 'https://www.archives04.fr/'],
  ['05', 'Hautes-Alpes', 'https://archives.hautes-alpes.fr/'],
  ['06', 'Alpes-Maritimes', 'https://archives06.fr/'],
  ['07', 'Ardèche', 'https://archives.ardeche.fr/'],
  ['08', 'Ardennes', 'https://archives.cd08.fr/'],
  ['09', 'Ariège', 'https://archives.ariege.fr/'],
  ['10', 'Aube', 'https://www.archives-aube.fr/'],
  ['11', 'Aude', 'https://archivesdepartementales.aude.fr/'],
  ['12', 'Aveyron', 'https://archives.aveyron.fr/'],
  ['13', 'Bouches-du-Rhône', 'https://www.archives13.fr/'],
  ['14', 'Calvados', 'https://archives.calvados.fr/'],
  ['15', 'Cantal', 'https://archives.cantal.fr/'],
  ['16', 'Charente', 'https://lasource.archives.lacharente.fr/'],
  ['17', 'Charente-Maritime', 'https://archives.charente-maritime.fr/'],
  ['18', 'Cher', 'https://www.archives18.fr/'],
  ['19', 'Corrèze', 'https://www.archives.correze.fr/'],
  ['2A', 'Corse-du-Sud', 'https://archives.isula.corsica/'],
  ['2B', 'Haute-Corse', 'https://archives.isula.corsica/'],
  ['21', 'Côte-d’Or', 'https://archives.cotedor.fr/'],
  ['22', 'Côtes-d’Armor', 'https://archives.cotesdarmor.fr/'],
  ['23', 'Creuse', 'https://archives.creuse.fr/'],
  ['24', 'Dordogne', 'https://archives.dordogne.fr/'],
  ['25', 'Doubs', 'https://archives.doubs.fr/'],
  ['26', 'Drôme', 'https://archives.ladrome.fr/'],
  ['27', 'Eure', 'https://archives.eure.fr/'],
  ['28', 'Eure-et-Loir', 'https://www.archives28.fr/'],
  ['29', 'Finistère', 'https://archives.finistere.fr/'],
  ['30', 'Gard', 'https://archives.gard.fr/'],
  ['31', 'Haute-Garonne', 'https://archives.haute-garonne.fr/'],
  ['32', 'Gers', 'https://www.archives32.fr/'],
  ['33', 'Gironde', 'https://archives.gironde.fr/'],
  ['34', 'Hérault', 'https://archives-pierresvives.herault.fr/'],
  ['35', 'Ille-et-Vilaine', 'https://archives.ille-et-vilaine.fr/'],
  ['36', 'Indre', 'https://www.archives36.fr/'],
  ['37', 'Indre-et-Loire', 'https://archives.touraine.fr/'],
  ['38', 'Isère', 'https://archives.isere.fr/'],
  ['39', 'Jura', 'https://archives39.fr/'],
  ['40', 'Landes', 'https://archives.landes.fr/'],
  ['41', 'Loir-et-Cher', 'https://www.archives41.fr/'],
  ['42', 'Loire', 'https://archives.loire.fr/'],
  ['43', 'Haute-Loire', 'https://www.archives43.fr/'],
  ['44', 'Loire-Atlantique', 'https://archives.loire-atlantique.fr/'],
  ['45', 'Loiret', 'https://www.archives-loiret.fr/'],
  ['46', 'Lot', 'https://archives.lot.fr/'],
  ['47', 'Lot-et-Garonne', 'https://archivesdepartementales.lotetgaronne.fr/'],
  ['48', 'Lozère', 'https://archives.lozere.fr/'],
  ['49', 'Maine-et-Loire', 'https://archives.maine-et-loire.fr/'],
  ['50', 'Manche', 'https://www.archives-manche.fr/'],
  ['51', 'Marne', 'https://archives.marne.fr/'],
  ['52', 'Haute-Marne', 'https://archives.haute-marne.fr/'],
  ['53', 'Mayenne', 'https://archives.lamayenne.fr/'],
  ['54', 'Meurthe-et-Moselle', 'https://archives.meurthe-et-moselle.fr/'],
  ['55', 'Meuse', 'https://archives.meuse.fr/'],
  ['56', 'Morbihan', 'https://patrimoines-archives.morbihan.fr/'],
  ['57', 'Moselle', 'https://www.archives57.com/'],
  ['58', 'Nièvre', 'https://archives.nievre.fr/'],
  ['59', 'Nord', 'https://archivesdepartementales.lenord.fr/'],
  ['60', 'Oise', 'https://archives.oise.fr/'],
  ['61', 'Orne', 'https://archives.orne.fr/'],
  ['62', 'Pas-de-Calais', 'https://www.archivespasdecalais.fr/'],
  ['63', 'Puy-de-Dôme', 'https://www.archivesdepartementales.puy-de-dome.fr/'],
  ['64', 'Pyrénées-Atlantiques', 'https://archives.le64.fr/'],
  ['65', 'Hautes-Pyrénées', 'https://www.archivesenligne65.fr/'],
  ['66', 'Pyrénées-Orientales', ''],
  ['67', 'Bas-Rhin', 'https://archives67.alsace.eu/'],
  ['68', 'Haut-Rhin', 'https://archives68.alsace.eu/'],
  ['69', 'Rhône', 'https://archives.rhone.fr/'],
  ['70', 'Haute-Saône', 'https://archives.haute-saone.fr/'],
  ['71', 'Saône-et-Loire', 'https://www.archives71.fr/'],
  ['72', 'Sarthe', 'https://archives.sarthe.fr/'],
  ['73', 'Savoie', 'https://www.savoie-archives.fr/'],
  ['74', 'Haute-Savoie', 'https://archives.hautesavoie.fr/'],
  ['75', 'Paris', 'https://archives.paris.fr/'],
  ['76', 'Seine-Maritime', 'https://www.archivesdepartementales76.net/'],
  ['77', 'Seine-et-Marne', 'https://archives.seine-et-marne.fr/'],
  ['78', 'Yvelines', 'https://archives.yvelines.fr/'],
  ['79', 'Deux-Sèvres', 'https://archives-deux-sevres-vienne.fr/'],
  ['80', 'Somme', 'https://archives.somme.fr/'],
  ['81', 'Tarn', 'https://archives.tarn.fr/'],
  ['82', 'Tarn-et-Garonne', ''],
  ['83', 'Var', 'https://archives.var.fr/'],
  ['84', 'Vaucluse', 'https://memento.vaucluse.fr/'],
  ['85', 'Vendée', 'https://archives.vendee.fr/'],
  ['86', 'Vienne', 'https://archives-deux-sevres-vienne.fr/'],
  ['87', 'Haute-Vienne', 'https://archives.haute-vienne.fr/'],
  ['88', 'Vosges', ''],
  ['89', 'Yonne', 'https://archives.yonne.fr/'],
  ['90', 'Territoire de Belfort', 'https://archives.territoiredebelfort.fr/'],
  ['91', 'Essonne', 'https://archives.essonne.fr/'],
  ['92', 'Hauts-de-Seine', 'https://archives.hauts-de-seine.fr/'],
  ['93', 'Seine-Saint-Denis', 'https://archives.seinesaintdenis.fr/'],
  ['94', 'Val-de-Marne', 'https://archives.valdemarne.fr/'],
  ['95', 'Val-d’Oise', 'https://archives.valdoise.fr/'],
  ['971', 'Guadeloupe', 'https://www.archivesguadeloupe.fr/'],
  ['972', 'Martinique', 'https://www.patrimoines-martinique.org/'],
  ['973', 'Guyane', ''],
  ['974', 'La Réunion', ''],
  ['976', 'Mayotte', ''],
];

export interface Site {
  name: string;
  about: string;
  url: string;
}
const siteOf = ([code, name, url]: (typeof DEPARTMENTS)[number]): Site => ({
  name,
  about: `Archives départementales, ${code}`,
  url: url || `https://duckduckgo.com/?q=${encodeURIComponent(`archives départementales ${name} recensements en ligne`)}`,
});
export const archivesOf = (code: string): Site | undefined => {
  const found = DEPARTMENTS.find((d) => d[0] === code);
  return found && siteOf(found);
};

export const SITES: readonly Site[] = [
  { name: 'Geneanet', about: 'Relevés, arbres et registres', url: 'https://www.geneanet.org/' },
  { name: 'Gallica', about: 'Presse et livres anciens, BnF', url: 'https://gallica.bnf.fr/' },
  { name: 'Mémoire des hommes', about: 'Soldats et conflits, ministère des Armées', url: 'https://www.memoiredeshommes.defense.gouv.fr/' },
  { name: 'FranceArchives', about: 'Le portail de toutes les archives', url: 'https://francearchives.gouv.fr/' },
  { name: 'Archives nationales d’outre-mer', about: 'Colonies, Algérie', url: 'https://www.archivesnationales.culture.gouv.fr/anom/fr/' },
];

export function findSites(text: string): Site[] {
  const key = searchKey(text).replace(/[^a-z0-9]+/g, ' ').trim();
  if (!key) return [];
  const plain = (s: string) => searchKey(s).replace(/[^a-z0-9]+/g, ' ');
  const rank = (name: string) => (plain(name) === key ? 0 : plain(name).startsWith(key) ? 1 : ` ${plain(name)}`.includes(` ${key}`) ? 2 : 3);
  const departments = DEPARTMENTS.filter(([code, name]) => code.toLowerCase() === key || rank(name) < 3).map(siteOf);
  return [...departments, ...SITES.filter((s) => rank(s.name) < 3)].sort((a, b) => rank(a.name) - rank(b.name)).slice(0, 7);
}

/** SocFace: the censuses of 1836 to 1936, read by a machine. For when one is stuck. */
export const socface = (surname: string, given: string, place: string) => `https://francearchives.gouv.fr/fr/basedenoms?${new URLSearchParams({ es_names: surname, es_forenames: given, es_locations: place })}`;
