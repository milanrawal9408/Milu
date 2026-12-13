import React, { Suspense, lazy } from 'react'
import ReactDOM from 'react-dom/client'
import './index.css'

const App = lazy(() => import('./App.jsx'))
const SettingsWindowApp = lazy(() => import('./components/SettingsWindowApp.jsx'))

const isSettingsWindow =
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('window') === 'settings'

if (isSettingsWindow) {
  document.title = 'Milu Settings'
}

console.log(
  `[Renderer] React 18 mounting ${isSettingsWindow ? 'SettingsWindowApp' : 'Island App'} to DOM root`
)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Suspense fallback={null}>
      {isSettingsWindow ? <SettingsWindowApp /> : <App />}
    </Suspense>
  </React.StrictMode>
)
