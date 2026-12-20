import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {applyFrostedBlurPreference, loadSettings} from './services/settingsService';

applyFrostedBlurPreference(loadSettings().frostedBlurEnabled !== false);

createRoot(document.getElementById('root')!).render(<App />);
