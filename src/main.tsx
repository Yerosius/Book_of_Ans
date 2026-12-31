import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined') {
  registerSW({
    immediate: true,
    onNeedReload() {
      // Never force-reload mid-session; users receive the updated bundle on next natural visit
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
