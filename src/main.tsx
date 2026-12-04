import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { isConfigured } from './lib/supabase';
import App from './App';
import SetupHint from './components/SetupHint';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>{isConfigured ? <App /> : <SetupHint />}</StrictMode>,
);
