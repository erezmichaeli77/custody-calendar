import '@fontsource-variable/heebo';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { useStore } from './lib/store';
import './styles/app.css';

// Dev-only handle for testing flows in the browser (stripped from production builds).
if (import.meta.env.DEV) (window as unknown as { __cc: typeof useStore }).__cc = useStore;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
