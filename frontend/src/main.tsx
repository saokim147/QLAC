import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { RootEntry } from './SpaRoot.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootEntry />
  </StrictMode>,
);
