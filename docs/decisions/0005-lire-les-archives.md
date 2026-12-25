# 0005 — Lire les archives dans Hestia

- Statut : acceptée
- Date : 2026-12-25

## Besoin

Feuilleter des recensements sur les sites des départements, passer de l'un à l'autre et revenir sans se perdre, sans tout rouvrir dans Chrome.

## Choix

- **Une application, pas un cadre.** Vérifié sur une trentaine de sites d'archives : beaucoup refusent d'être affichés dans une page, et presque tous ont une protection qui demande un vrai navigateur. Hestia s'installe donc aussi : `apps/desktop` (Windows, Electron) et `apps/android`. Ces applications sont minces : elles ouvrent le site, et posent par-dessus les vues des archives. Le reste (écrans, lecture du numéro de page) vient du site et se met à jour avec lui.
- **Un contrat court** : `data/shell.ts` (`open`, `tabs`, `close`, `place`, `go`, `look`, `type`, `run`, et `save` sur Android). Les archives n'ont accès à rien, ni à l'arbre ni à l'ordinateur, et gardent leurs cookies entre elles. Seul le site d'Hestia et d'Alvéa peut appeler.
- **Rien n'est contourné** : quand un site demande si l'on est humain, c'est la personne qui répond.
- **Ce qu'on retient est dans l'arbre**, donc synchronisé avec lui : `register` (un registre suivi), `leaf` (ce qu'on a fait d'une page), `search` (quelqu'un cherché dans un recensement). Un morceau découpé est une image ordinaire avec son `origin`. Les onglets ouverts, eux, restent propres à l'appareil.
- **Les recensements où chercher** se calculent (`censusesFor`) d'après les dates et les lieux de la personne et de ses enfants.
- **SocFace** (recensements lus par une machine) est derrière « Je suis bloqué » : chercher soi-même est le plaisir.
- Dans un navigateur ordinaire, l'écran marche aussi : le site s'ouvre à côté, le numéro de page s'écrit, et une capture collée se découpe.

## Limites

- Le numéro de page se lit dans les visionneuses qui l'écrivent « 12 / 45 ». Vérifié sur deux familles de sites (Hauts-de-Seine, Loire-Atlantique). Ailleurs, il s'écrit à la main.
- Un morceau découpé a la finesse de l'écran : zoomer avant.
- L'application Windows n'est pas signée (un certificat est payant) : Windows avertit à l'installation.
