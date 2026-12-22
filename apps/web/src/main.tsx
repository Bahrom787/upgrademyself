import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { startPwa } from './data/pwa-store';
import './i18n';
import './styles.css';

startPwa();

const container = document.getElementById('root');
if (!container) throw new Error('Root element is missing');

createRoot(container).render(
  <StrictMode>
    <div className="app-backdrop" aria-hidden="true" />
    <App />
  </StrictMode>,
);
