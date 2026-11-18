import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import SettingsWindowApp from './components/SettingsWindowApp.jsx'
import './index.css'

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
    {isSettingsWindow ? <SettingsWindowApp /> : <App />}
  </React.StrictMode>
)
