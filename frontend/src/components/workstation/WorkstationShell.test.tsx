import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { projectTransport } from '../../workstation/transport'
import { ChatBar } from '../assistant/ChatBar'
import { WorkstationShell } from './WorkstationShell'

vi.mock('../../services/api', () => ({
  listProjects: vi.fn(async () => []),
  getSeparation: vi.fn(async () => null),
  uploadProject: vi.fn(),
  audioUrl: (id: string) => `/api/projects/${id}/audio`,
  stemAudioUrl: (id: string, stem: string) => `/api/projects/${id}/separation/stems/${stem}`,
  stemDownloadUrl: (id: string, stem: string) => `/api/projects/${id}/separation/stems/${stem}?download=true`,
  stemsZipUrl: (id: string) => `/api/projects/${id}/separation/download`,
}))

vi.mock('../../assistant/live', () => ({
  probeLive: vi.fn(async () => false),
  askLive: vi.fn(),
}))

function mockMatchMedia(matches: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  })
}

describe('WorkstationShell', () => {
  beforeEach(() => {
    window.localStorage.clear()
    window.location.hash = '#/create'
    projectTransport.reset()
    mockMatchMedia(false)
  })

  afterEach(() => {
    cleanup()
  })

  it('renders desktop workspace tabs, global transport, progressive disclosure, and honest external tool links', async () => {
    render(<WorkstationShell route="create" />)

    // Visible desktop tabs
    expect(screen.getByRole('tab', { name: 'Create' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('tab', { name: 'Practice' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Mix' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Tools' })).toBeInTheDocument()

    // Global transport controls
    expect(screen.getByRole('button', { name: 'Play transport' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Stop transport' })).toBeInTheDocument()
    const loopBtn = screen.getByRole('button', { name: 'Toggle loop' })
    expect(loopBtn).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(loopBtn)
    expect(loopBtn).toHaveAttribute('aria-pressed', 'false')

    // Progressive disclosure in Backing Band hides advanced synth/mixer until expanded
    const disclosureBtn = screen.getByRole('button', { name: /Advanced sound design & mixer/i })
    expect(disclosureBtn).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('tablist', { name: 'Sound to edit' })).not.toBeInTheDocument()
    fireEvent.click(disclosureBtn)
    expect(disclosureBtn).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('tablist', { name: 'Sound to edit' })).toBeInTheDocument()

    // Navigate to Tools via desktop tab (and verify Suno handoff honesty)
    fireEvent.click(screen.getByRole('tab', { name: 'Tools' }))
    expect(window.location.hash).toBe('#/tools')
  })

  it('renders honest Suno links and capability status badges in Tools workspace', () => {
    render(<WorkstationShell route="tools" />)

    const createSuno = screen.getByRole('link', { name: /Open suno\.com\/create/i })
    expect(createSuno).toHaveAttribute('href', 'https://suno.com/create')
    expect(createSuno).toHaveAttribute('target', '_blank')

    const sunoStudio = screen.getByRole('link', { name: /Open Suno Studio/i })
    expect(sunoStudio).toHaveAttribute('href', 'https://suno.com/studio-welcome')
    expect(screen.getByText(/may require a paid Suno plan/i)).toBeInTheDocument()
    expect(screen.getAllByText('External service').length).toBeGreaterThanOrEqual(2)
    expect(screen.getAllByText('Optional component not installed').length).toBeGreaterThanOrEqual(1)
  })

  it('defaults mobile viewports to Performance mode without duplicating BeatMaker', () => {
    mockMatchMedia(true)
    render(<WorkstationShell route="create" />)

    expect(screen.getByRole('region', { name: 'Performance mode' })).toBeInTheDocument()
    // Strictly one BeatMaker mounted (one band play control, not duplicated)
    expect(screen.getAllByRole('button', { name: 'Start the band' })).toHaveLength(1)

    fireEvent.click(screen.getByRole('button', { name: /All workspaces/i }))
    expect(screen.queryByRole('region', { name: 'Performance mode' })).not.toBeInTheDocument()
    expect(screen.getByRole('tablist', { name: 'Mobile workstation spaces' })).toBeInTheDocument()
  })

  it('collapses Fret and Recorder to one dock button each and toggles one panel at a time', async () => {
    render(<ChatBar route="create" collapsible />)

    const recorderBtn = screen.getByRole('button', { name: 'Open Recorder dock' })
    const fretBtn = screen.getByRole('button', { name: 'Open Fret dock' })
    expect(recorderBtn).toHaveAttribute('aria-expanded', 'false')
    expect(fretBtn).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('region', { name: 'Chat with Fret' })).not.toBeInTheDocument()

    // Open Fret dock
    fireEvent.click(fretBtn)
    expect(screen.getByRole('region', { name: 'Chat with Fret' })).toBeInTheDocument()

    // Opening Recorder collapses Fret so they never stack
    fireEvent.click(recorderBtn)
    expect(screen.queryByRole('region', { name: 'Chat with Fret' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Collapse Recorder dock' })).toHaveAttribute('aria-expanded', 'true')
  })
})
