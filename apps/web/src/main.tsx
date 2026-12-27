import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';

// Shell only: the shell builder replaces this with the providers and the router in ./app/.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <main>
      <h1>Marea</h1>
    </main>
  </StrictMode>,
);
