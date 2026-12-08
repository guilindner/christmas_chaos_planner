import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/comic-neue/latin-400.css';
import '@fontsource/comic-neue/latin-700.css';
import '@fontsource/mountains-of-christmas/latin-700.css';
import './styles.css';
import { loadArt } from './house/art.js';

loadArt();

createRoot(document.getElementById('root')).render(<App />);
