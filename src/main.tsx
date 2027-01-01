import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import '@fontsource-variable/noto-serif-sc';
import App from './App.tsx';
import './index.css';

if (import.meta.env.PROD && typeof window !== 'undefined') {
  registerSW({
    immediate: false,
    onNeedReload() {
      // Never force-reload mid-session; users receive the updated bundle on next natural visit
    },
    onNeedRefresh() {
      // Version checks in About/reset handle updates calmly without interrupting reading
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
