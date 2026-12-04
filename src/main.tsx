import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import '@fontsource/ibm-plex-sans-arabic/400.css';
import '@fontsource/ibm-plex-sans-arabic/500.css';
import '@fontsource/ibm-plex-sans-arabic/600.css';
import '@fontsource/amiri/400.css';
import '@fontsource/amiri/700.css';
import '@fontsource/amiri-quran/400.css';
import './styles.css';
import { App } from './App';
import { isNative } from './lib/native';

// نسخة المتصفح: تحفظ التطبيق على الجهاز ليعمل بدون إنترنت وتحدّث نفسها تلقائياً.
// تطبيق الجوال لا يحتاجها لأن ملفاته مضمّنة فيه.
if (!isNative) registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
