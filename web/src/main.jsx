import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import './styles.css';
import App from './App.jsx';
import { AuthProvider } from './auth.jsx';
import { ToastProvider } from './components/ui.jsx';
import { TradeProvider } from './lib/trade.jsx';

createRoot(document.getElementById('root')).render(<React.StrictMode><BrowserRouter><AuthProvider><ToastProvider><TradeProvider><App /></TradeProvider></ToastProvider></AuthProvider></BrowserRouter></React.StrictMode>);

// pause heavy animation while scrolling to keep it smooth
{ let t; const root = document.documentElement; window.addEventListener('scroll', () => { root.classList.add('scrolling'); clearTimeout(t); t = setTimeout(() => root.classList.remove('scrolling'), 160); }, { passive: true, capture: true }); }
