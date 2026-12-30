import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { createClientBootstrapBoundary } from './app/clientBootstrapAndErrorBoundary.tsx';
import './index.css';

const bootstrap = createClientBootstrapBoundary({
  getElementById: (id) => document.getElementById(id),
  renderMissingRootFallback: (message) => {
    const container = document.createElement('div');
    container.textContent = message;
    container.style.padding = '24px';
    document.body.appendChild(container);
  },
  mountReactTree: (target) => {
    createRoot(target as Element).render(<App />);
  },
});

bootstrap.mount({ rootElementId: 'root', guestShareQueryParam: 'share' });
