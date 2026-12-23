import { Send } from 'lucide-react';
import { useState } from 'react';
import { savePage } from '../data/exchange';
import { sizeText } from '../data/files';
import { patchUi, say, theStorage, useStore } from '../state/store';
import { Choice, Dialog, mainButton } from './Dialog';

/** Makes the page the family opens: the whole tree in one file, to look at and not to change. */
export function Share() {
  const { tree, recs } = useStore();
  const [living, setLiving] = useState<'all' | 'names'>('all');
  const [board, setBoard] = useState(true);
  const [busy, setBusy] = useState(false);
  const close = () => patchUi({ dialog: null });
  return (
    <Dialog title="Partager à la famille" onClose={close} busy={busy}>
      <p className="text-ink-muted">Hestia fabrique une page à envoyer par mail ou sur une clé USB. Elle s’ouvre dans un navigateur, sans compte ni connexion, avec les photos et les documents. On peut tout y consulter, rien modifier.</p>
      <div className="my-5 flex flex-col gap-4">
        <div>
          <p className="mb-1.5 font-medium">Personnes vivantes</p>
          <Choice<'all' | 'names'> label="Personnes vivantes" value={living} onChange={setLiving} options={[['all', 'Tout montrer'], ['names', 'Leur nom seulement']]} />
        </div>
        <label className="flex items-center gap-2.5">
          <input type="checkbox" checked={board} onChange={(e) => setBoard(e.target.checked)} className="size-4 accent-[#f59e2b]" />
          Inclure les notes et images posées sur le tableau
        </label>
      </div>
      <p className="mb-4 text-[13px] text-ink-faint">Quiconque reçoit ce fichier peut l’ouvrir et le transmettre. C’est une copie à la date d’aujourd’hui : refaites-en une après vos changements.</p>
      <div className="flex justify-end">
        <button
          type="button"
          disabled={busy}
          className={mainButton}
          onClick={async () => {
            setBusy(true);
            try {
              const size = await savePage(theStorage(), tree!.title, recs, { livingDetails: living === 'all', board });
              close();
              say(`La page est prête (${sizeText(size)}) : elle est dans vos téléchargements.${size > 20_000_000 ? ' Elle est trop lourde pour la plupart des mails : passez par un service de partage.' : ''}`);
            } catch {
              close();
              say('La page n’a pas pu être fabriquée ici.');
            }
          }}
        >
          <Send size={16} /> {busy ? 'Préparation…' : 'Fabriquer la page'}
        </button>
      </div>
    </Dialog>
  );
}
