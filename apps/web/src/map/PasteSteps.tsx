import { formatStay, readSteps } from '@hestia/model';
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Dialog, mainButton } from '../components/Dialog';
import { patchUi } from '../state/store';
import { addSteps } from './JourneyPanel';

const EXAMPLE = `22 août 1914 : Leernes (Belgique), premiers combats
du 3 au 12 mai 1915 : Berry-au-Bac (02)
Décembre 1917 : Grugies (02)`;

/** Turns a copied list into steps, and shows what was understood before writing it. */
export function PasteSteps({ journey, start }: { journey: string; start: string }) {
  const [text, setText] = useState(start);
  const steps = useMemo(() => readSteps(text), [text]);
  const close = () => patchUi({ pasting: null });
  return createPortal(
    <Dialog title="Coller une liste" onClose={close} width={680}>
      <p className="mb-3 text-ink-muted">Une étape par ligne, la date puis le lieu. Une ligne avec seulement l’année ou le mois vaut pour les suivantes. Les tableaux copiés d’un tableur marchent aussi.</p>
      <textarea autoFocus aria-label="Liste des étapes" value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} rows={8} className="field field-box resize-y leading-relaxed" />
      {steps.length > 0 && (
        <div className="mt-3 max-h-[34vh] overflow-y-auto rounded-xl border border-line">
          <table className="w-full text-left" aria-label="Étapes comprises">
            <tbody>
              {steps.map((s) => (
                <tr key={s.id} className="border-t border-line align-top first:border-t-0">
                  <td className="w-[1%] py-1.5 pr-3 pl-3 text-[13px] text-ink-muted sm:whitespace-nowrap">{formatStay(s.date) || 'Sans date'}</td>
                  <td className="py-1.5 pr-3 font-medium">{s.place}</td>
                  <td className="py-1.5 pr-3 text-[13px] text-ink-muted max-sm:hidden">{s.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-4 flex justify-end">
        <button
          type="button"
          disabled={steps.length === 0}
          onClick={() => {
            close();
            addSteps(journey, steps);
          }}
          className={mainButton}
        >
          {steps.length === 0 ? 'Ajouter' : `Ajouter ${steps.length} étape${steps.length > 1 ? 's' : ''}`}
        </button>
      </div>
    </Dialog>,
    document.body,
  );
}
