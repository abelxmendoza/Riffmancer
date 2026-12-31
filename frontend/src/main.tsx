import { startChunkRecovery } from './lib/chunkRecovery'
import { ChunkBoundary, ChunkRecoveryNotice } from './components/ChunkRecovery'
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import { startAgentTools } from './agent/register'
import { startTheme } from './theme/store'

startTheme()
startAgentTools()
startChunkRecovery()

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode><ChunkRecoveryNotice /><ChunkBoundary><App /></ChunkBoundary></React.StrictMode>,
)

