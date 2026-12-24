import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import { startAgentTools } from './agent/register'
import { startTheme } from './theme/store'

startTheme()
startAgentTools()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><App /></React.StrictMode>,
)

