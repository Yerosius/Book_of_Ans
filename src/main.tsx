import {createRoot} from 'react-dom/client';
import {Workbox} from 'workbox-window';
import '@fontsource-variable/noto-serif-sc';
import App from './App.tsx';
import {AppErrorBoundary} from './components/AppErrorBoundary.tsx';
import './index.css';
import {getAppBasePathname, resolveAppAssetUrl} from './utils/appBase';

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const wb = new Workbox(resolveAppAssetUrl('./sw.js'), {
    scope: getAppBasePathname(),
  });
  void wb.register({immediate: false}).catch(() => {
    // Ignore service worker registration failures in restricted contexts
  });
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
