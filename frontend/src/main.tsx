import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { startUsage } from './lib/usageAnalytics'

startUsage();

// Mobile browser keyboards resize the visual viewport, even when 100dvh stays unchanged.
const syncViewport = () => {
  const viewport = window.visualViewport;
  const height = viewport && viewport.scale === 1 ? viewport.height : window.innerHeight;
  document.documentElement.style.setProperty('--ci-app-height', `${height}px`);
};
window.visualViewport?.addEventListener('resize', syncViewport);
window.addEventListener('resize', syncViewport);
syncViewport();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
