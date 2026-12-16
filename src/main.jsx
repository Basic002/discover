import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { prefetchEvents } from './eventsCache'

// Les concerts sont demandés dès le démarrage, en parallèle de la vérification de session
prefetchEvents()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
