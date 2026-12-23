import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-mono/latin-500.css'
import '@fontsource/ibm-plex-mono/latin-ext-500.css'
import '@fontsource-variable/host-grotesk/wght.css'
import './index.css'
import App from './App'

createRoot(document.getElementById('root')!).render(<App />)
