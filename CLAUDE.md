# Hestia — instructions pour l'assistant de développement

## Principes

1. **L'arbre se range tout seul**, et chacun peut y déplacer une carte. Le placement se calcule (`packages/model/src/layout.ts`) ; une carte déplacée ne garde que sa distance à la place calculée (`shift`, décision 0003), jamais une position. Les éléments libres du tableau ont une place mesurée depuis la personne la plus proche.
2. **Un lien est une chose.** Une union et une filiation sont des enregistrements à part entière, avec leur fiche et leurs documents.
3. **Rien ne sort de l'appareil** sans que la personne le demande. Le dépôt est public : aucune donnée familiale dedans, exemples inventés seulement.
4. **Gratuit, hors ligne**, comme Alvéa.
5. **Fait pour rejoindre Alvéa** : mêmes technos, mêmes jetons de couleur et matières, enregistrements faciles à transformer en objets et relations.

## Conventions

- Code, identifiants et commentaires en anglais ; interface en français.
- `packages/model` reste pur (ni React, ni stockage) ; toute logique testable y va, avec ses tests.
- Un arbre est une table d'enregistrements par id : `person`, `union`, `child`, `item`, `place`, `journey`, `register`, `leaf`, `search`, et pour une réunion `source`, `same`, `put` (`types.ts`). Jamais modifiés sur place. Un genre inconnu vient d'une version plus récente : gardé, jamais montré ni pris pour un autre.
- Toute écriture passe par `commit` ou `patch` (`state/store.ts`), sur un `Draft` : c'est ce qui permet d'annuler. Des frappes qui se suivent partagent une `key`.
- Le stockage est derrière l'interface `Storage` (`data/storage.ts`). Passer à un compte ou à la base d'Alvéa = en écrire une autre.
- Dans Alvéa : `data/host.ts` est tout le contrat (`HestiaHost`) entre Hestia et l'app qui l'accueille dans un cadre, sur le même site. Alvéa le répète dans `apps/web/src/data/trees.ts` : changer l'un, c'est changer l'autre et `version`. `pnpm embed` construit cette version ; Alvéa la prend par un sous-module (`modules/hestia`), à avancer après chaque changement utile là-bas.
- Dossiers : un `item` de type `folder` ; ce qu'il contient a son id pour `target`, à toute profondeur. Déplacer par `moveItem`, supprimer par `removeItem` ; à qui est un élément se lit par `outermost`, jamais par `target` seul.
- Enregistrer : chaque écriture part tout de suite (jamais de file d'attente), et la frappe en cours est enregistrée quand la page se ferme.
- Dates : texte (`1892-03`, `~1890`, `1890/1895`, `"texte`), lues et écrites seulement par `when.ts`. Jamais `new Date(...)`.
- Placement : générations, blocs (couples), ordre (croisements), coordonnées, hauteurs des lignes. Tout changement doit passer le test des familles aléatoires. `readKin` trie par id : le même arbre donne toujours le même dessin.
- Cartes déplacées (décision 0003) : `withShifts` (pur) pose les cartes et refait les liens des familles touchées ; `board/carry.ts` tient le geste (souris : glisser ; doigt : appui long, sinon le tableau bouge). Seulement quand tout l'arbre est affiché. Rien de ce qui n'a pas bougé ne doit être redessiné : garder les mêmes objets (nœuds, `UnionPlace`).
- Arbres réunis (décision 0004) : une réunion ne contient que `source`, `same` et `put` ; ce qu'on voit est calculé par `joinTrees` (`merge.ts`, pur) à partir des arbres, jamais stocké. Dans le store, `together` non nul : le contenu ne se modifie pas là, seuls `arrange` (qui est qui) et `putCards` (places) écrivent ; pour changer quelqu'un, `openIn`. Un champ nouveau d'une fiche se fusionne et se compare dans `merge.ts`.
- Lire les archives (décision 0005), `src/research` : les onglets sont dans `desk.ts` (propres à l'appareil), ce qu'on retient est dans l'arbre (`registers.ts` du modèle). Le navigateur n'existe que dans les applications (`apps/desktop`, `apps/android`), par `data/shell.ts` : changer ce contrat, c'est changer les trois, et l'ancienne application doit encore marcher avec le nouveau site. Le navigateur est posé par-dessus la page : rien de Hestia ne peut le recouvrir, donc le cacher (`covered`) quand une fenêtre s'ouvre. `reader.js` lit le numéro de page chez les autres : chaque visionneuse nouvelle ajoute son cas sans casser les autres. Ne jamais passer une vérification « êtes-vous humain » à la place de la personne.
- Une fenêtre passe par `Dialog` (posée sur `body`) : dans une barre, qui laisse passer les clics, on ne pourrait pas cliquer dedans.
- Fichiers : jamais ouverts comme page (`openItem`) ; une adresse ne s'ouvre que par `webUrl`.
- La page pour la famille est l'app entière dans un seul fichier (`vite.viewer.config.ts`), l'arbre dans `#hestia-data`. `forFamily` décide de ce qui sort.
- Carte (décision 0002), chargée à la demande (`src/map`, MapLibre seulement par `lazy`) :
  - un lieu est un enregistrement par nom écrit (`placeId`), corrigé une fois pour toutes ; une étape n'a de position à elle (`at`) que posée à la main ou venue d'un fichier ;
  - choisir parmi les réponses d'un service : `choosePlace` (pur), qui dit quand c'est à vérifier (`unsure`) ; écrire ce que l'app a trouvé seule : `settle`, sans annulation ;
  - tout appel extérieur est dans `data/atlas.ts` et `map/ground.ts`, après accord (`online`), avec des noms de lieux seulement, jamais une personne. Sans accord ni réseau, le contour des pays livré avec l'app suffit ;
  - le temps d'un parcours : `schedule`, `standAt`, `filmDay` (`itinerary.ts`) ; une date déduite pour le dessin n'est jamais affichée comme une date ;
  - listes collées : `readSteps`, et chaque forme nouvelle ajoute son exemple au test ;
  - pas de Nominatim public : ses règles excluent cet usage.
- Thème : jetons de `styles.css`, repris d'Alvéa. Les cernes du bois sont le seul ornement.

## Avant de pousser

`pnpm typecheck`, `pnpm test`, `pnpm e2e`. Si `apps/desktop` ou le contrat change : `pnpm build`, puis `npm test` dans `apps/desktop`. `apps/desktop` est hors de l'espace pnpm (npm).
