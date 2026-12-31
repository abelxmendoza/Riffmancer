import { lazy, Suspense, useEffect, useState } from 'react'
import { AddAudio } from './components/audio/AddAudio'
import { FretChat } from './components/assistant/FretChat'
import { PilotOverlay } from './components/assistant/PilotOverlay'
import { Landing } from './components/Landing'
import { NavBar } from './components/NavBar'
import { useRoute } from './lib/route'
import { BuildBanner } from './components/BuildBanner'
import { GuestFret } from './components/assistant/GuestFret'
import { onOpenAiSession } from './agent/session'
import { onOpenMixCheck } from './mix/tracks'
import { DawDialog } from './components/ui/Daws'
import { useAccountSync } from './account/useAccount'

const Studio = lazy(() => import('./components/studio/Studio').then((m) => ({ default: m.Studio })))
const Player = lazy(() => import('./components/player/Player').then((m) => ({ default: m.Player })))
const CreateScreen = lazy(() => import('./components/create/CreateScreen').then((m) => ({ default: m.CreateScreen })))
const RiffLab = lazy(() => import('./components/riff/RiffLab').then((m) => ({ default: m.RiffLab })))
const LiveMode = lazy(() => import('./components/live/LiveMode').then((m) => ({ default: m.LiveMode })))
const InstrumentsPage = lazy(() => import('./components/instruments/InstrumentsPage').then((m) => ({ default: m.InstrumentsPage })))
const Library = lazy(() => import('./components/library/Library').then((m) => ({ default: m.Library })))
const BuildStatus = lazy(() => import('./components/BuildStatus').then((m) => ({ default: m.BuildStatus })))
const LyricSheet = lazy(() => import('./components/lyrics/LyricSheet').then((m) => ({ default: m.LyricSheet })))
const LearnScreen = lazy(() => import('./components/learn/LearnScreen').then((m) => ({ default: m.LearnScreen })))
const AccountPage = lazy(() => import('./components/account/AccountPage').then((m) => ({ default: m.AccountPage })))
const PracticePage = lazy(() => import('./components/practice/PracticePage').then((m) => ({ default: m.PracticePage })))

const MixCheck = lazy(() => import('./components/ui/MixCheck'))
const AiSession = lazy(() => import('./components/ui/AiSession'))

const PAGE_FALLBACK = <p role="status" className="py-20 text-center text-sm font-bold text-foreground/55">Loading…</p>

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
  useAccountSync()
  useEffect(() => {
    window.scrollTo?.(0, 0)
  }, [route])
  return (
    <div className="grain min-h-screen text-foreground">
      <NavBar route={route} />
      <BuildBanner onStatusPage={route === 'status'} />
      <div key={route} className={`${route === 'learn' || route === 'studio' ? '' : 'page-enter '}mx-auto max-w-[1500px] p-4 sm:p-6 !pb-[calc(var(--dock-h,7rem)+1rem)]`}>
        <Suspense fallback={PAGE_FALLBACK}>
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
          {route === 'account' && <AccountPage />}
        </Suspense>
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
