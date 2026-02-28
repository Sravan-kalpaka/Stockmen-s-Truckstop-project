import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
// FIXED: This import is required for Tailwind UI and Laser Print formatting to work
import './index.css'; 

const rootElement = document.getElementById('root');
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}