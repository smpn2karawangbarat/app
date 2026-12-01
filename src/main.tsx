import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter, HashRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './context/AuthContext'
import { PeriodProvider } from './context/PeriodContext'
import { ThemeProvider } from './context/ThemeContext'
import './index.css'

// GitHub Pages tidak punya rewrite server. Untuk staging di sub-path,
// gunakan HashRouter agar refresh/deep link tidak menghasilkan 404.
const useHashRouter = import.meta.env.VITE_ROUTER_MODE === 'hash'
const Router = useHashRouter ? HashRouter : BrowserRouter

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Router basename={useHashRouter ? undefined : import.meta.env.BASE_URL}>
      <ThemeProvider>
        <AuthProvider>
          <PeriodProvider>
            <App />
          </PeriodProvider>
        </AuthProvider>
      </ThemeProvider>
    </Router>
  </React.StrictMode>,
)