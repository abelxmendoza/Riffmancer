import { AddAudio } from './components/audio/AddAudio'
import { FretChat } from './components/assistant/FretChat'
import { PilotOverlay } from './components/assistant/PilotOverlay'
import { Landing } from './components/Landing'
import { NavBar } from './components/NavBar'
import { useRoute } from './lib/route'
import { Studio } from './components/studio/Studio'
import { Player } from './components/player/Player'
import { CreateScreen } from './components/create/CreateScreen'
import { RiffLab } from './components/riff/RiffLab'
import { LiveMode } from './components/live/LiveMode'
import { InstrumentsPage } from './components/instruments/InstrumentsPage'
import { Library } from './components/library/Library'
import { BuildBanner } from './components/BuildBanner'
import { BuildStatus } from './components/BuildStatus'
import { LyricSheet } from './components/lyrics/LyricSheet'
import { LearnScreen } from './components/learn/LearnScreen'
import { lazy, Suspense, useEffect, useState } from 'react'
import { GuestFret } from './components/assistant/GuestFret'
import { onOpenAiSession } from './agent/session'
import { onOpenMixCheck } from './mix/tracks'
import { DawDialog } from './components/ui/Daws'
import { PracticePage } from './components/practice/PracticePage'

const MixCheck = lazy(() => import('./components/ui/MixCheck'))
const AiSession = lazy(() => import('./components/ui/AiSession'))

/** Loaded the first time someone asks for them, from any page. */
function Dialogs() {
  const [mix, setMix] = useState(0)
  const [session, setSession] = useState(0)
  useEffect(() => onOpenMixCheck(() => setMix(Date.now())), [])
  useEffect(() => onOpenAiSession(() => setSession(Date.now())), [])
  return (
    <Suspense fallback={null}>
      {mix > 0 && <MixCheck asked={mix} onClosed={() => setMix(0)} />}
      {session > 0 && <AiSession asked={session} onClosed={() => setSession(0)} />}
    </Suspense>
  )
}

/**
 * Create (songs, incl. Play along), Riff Lab (your playing), Studio (vocals),
 * Player (listen and split stems), Live, Keys, Library, Status. One Fret everywhere.
 * Old #/beats and #/stems links redirect in route.ts (Create / Player).
 */
export default function App() {
  const route = useRoute()
  return (
    <div className="grain min-h-screen text-foreground">
      <NavBar route={route} />
      <BuildBanner onStatusPage={route === 'status'} />
      <div key={route} className={`${route === 'learn' || route === 'studio' ? '' : 'page-enter '}mx-auto max-w-[1500px] p-4 sm:p-6 !pb-[calc(var(--dock-h,7rem)+1rem)]`}>
        {route === 'home' && <Landing />}
        {route === 'create' && <CreateScreen />}
        {route === 'riff' && <RiffLab />}
        {route === 'learn' && <LearnScreen />}
        {route === 'lyrics' && <LyricSheet />}
        {route === 'studio' && <Studio />}
        {route === 'player' && <Player />}
        {route === 'live' && <LiveMode />}
        {route === 'practice' && <PracticePage />}
        {route === 'instruments' && <InstrumentsPage />}
        {route === 'library' && <Library />}
        {route === 'status' && <BuildStatus />}
      </div>
      {route !== 'create' && route !== 'riff' && <FretChat route={route} />}
      <AddAudio />
      <DawDialog />
      <Dialogs />
      <PilotOverlay />
      <GuestFret />
    </div>
  )
}
