/// <reference types="vite/client" />
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { AppUpdateWatcher } from './components/AppUpdateWatcher';
import { initAppUpdater } from './lib/appUpdater';

initAppUpdater();

const rootEl = document.getElementById('root');
if (!rootEl) {
  throw new Error('Root element #root not found');
}

createRoot(rootEl).render(
  <StrictMode>
    <App />
    <AppUpdateWatcher />
  </StrictMode>,
);
