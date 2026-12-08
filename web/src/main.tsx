import { createRoot } from 'react-dom/client'
import App from './App'
import './style.css'

// StrictMode is deliberately off: its double-mount would boot the .NET runtime twice.
createRoot(document.getElementById('root')!).render(<App />)
