import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/instrument-sans';
import '@xyflow/react/style.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { say, start } from './state/store';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
void start();

if (!import.meta.env.VITE_ONE_FILE) {
  // A new version is never swapped in silently.
  const update = registerSW({
    onNeedRefresh: () => say('Une nouvelle version de Hestia est prête.', { action: { label: 'Recharger', run: () => void update(true) } }),
  });
}
