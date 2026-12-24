import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import './soft-ui.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The loading screen stays long enough to be seen. A click skips it
const splash = document.getElementById('splash');
if (splash) {
  const close = () => {
    splash.classList.add('is-done');
    setTimeout(() => splash.remove(), 700);
  };
  splash.addEventListener('click', close, { once: true });
  setTimeout(close, Math.max(0, 2800 - performance.now()));
}
