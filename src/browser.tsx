import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App';
import TestPage from './TestPage';

const isTest = typeof window !== 'undefined' && window.location.pathname === '/test';
createRoot(document.getElementById('root')!).render(isTest ? <TestPage/> : <App/>);
