import ReactDOM from 'react-dom/client';
import App from './App';
import './styles.css';
import './portrait.css';
import './theme.css';
import './theme-hud.css';
import './theme-menu.css';

ReactDOM.createRoot(document.getElementById('root')!).render(<App />);

// Offline shell and home-screen install support in production builds.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}
