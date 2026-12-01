import { useCallback, useEffect, useRef, useState } from 'react'
import type {
  ConnectionService,
  ConnectionSettings,
  ConnectionStatus
} from '../../../shared/connection-types'
import { emptyConnectionSettings } from '../../../shared/connection-types'
import { getErrorMessage } from '@renderer/lib/errors'

const initialStatuses: Record<ConnectionService, ConnectionStatus> = {
  postgres: { service: 'postgres', state: 'not-checked', message: '' },
  qdrant: { service: 'qdrant', state: 'not-checked', message: '' },
  ninerouter: { service: 'ninerouter', state: 'not-checked', message: '' }
}

type MediaState = 'checking' | 'available' | 'missing' | 'error'

interface MediaToolsStatus {
  ffmpeg: boolean
  ffprobe: boolean
  message?: string
}

export function useConnections() {
  const [draft, setDraft] = useState<ConnectionSettings>({ ...emptyConnectionSettings })
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [dirty, setDirty] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [statuses, setStatuses] = useState(initialStatuses)
  const [checkingServices, setCheckingServices] = useState<ConnectionService[]>([])
  const [checkingAll, setCheckingAll] = useState(false)
  const [revealed, setRevealed] = useState<Partial<Record<keyof ConnectionSettings, boolean>>>({})
  const [mediaState, setMediaState] = useState<MediaState>('checking')
  const [mediaResult, setMediaResult] = useState<MediaToolsStatus | null>(null)
  const [mediaMessage, setMediaMessage] = useState('Checking FFmpeg and FFprobe…')
  const [mediaActionError, setMediaActionError] = useState('')
  const saveQueue = useRef<Promise<void>>(Promise.resolve())

  useEffect(() => {
    let active = true
    void window.api
      .getConnectionSettings()
      .then((settings) => {
        if (!active) return
        setDraft(settings)
      })
      .catch((error: unknown) => {
        if (!active) return
        const message = getErrorMessage(error, 'Could not load encrypted connection settings.')
        setLoadError(message)
        setSaveError(message)
      })
      .finally(() => {
        if (active) setLoaded(true)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!loaded || !dirty || loadError) return
    let active = true
    const timer = window.setTimeout(() => {
      setSaveError('')
      const save = saveQueue.current.then(() => window.api.saveConnectionSettings(draft))
      saveQueue.current = save.catch(() => undefined)
      void save
        .then(() => {
          if (!active) return
          setDirty(false)
        })
        .catch((error: unknown) => {
          if (!active) return
          const message = getErrorMessage(error, 'Could not save connection settings.')
          setSaveError(message)
        })
    }, 500)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [draft, dirty, loaded, loadError])

  const checkMediaTools = useCallback(async (): Promise<void> => {
    setMediaState('checking')
    setMediaMessage('Checking FFmpeg and FFprobe…')
    setMediaActionError('')
    try {
      const result = await window.api.checkMediaTools()
      setMediaResult(result)
      setMediaState(result.ffmpeg && result.ffprobe ? 'available' : 'missing')
      setMediaMessage(result.message ?? 'FFmpeg and FFprobe are available.')
    } catch (error) {
      setMediaResult(null)
      setMediaState('error')
      setMediaMessage(getErrorMessage(error, 'Could not check FFmpeg and FFprobe.'))
    }
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => void checkMediaTools(), 0)
    return () => window.clearTimeout(timer)
  }, [checkMediaTools])

  function updateSetting(key: keyof ConnectionSettings, value: string): void {
    setDraft((current) => ({ ...current, [key]: value }))
    setDirty(true)
    setSaveError('')
  }

  function toggleReveal(key: keyof ConnectionSettings): void {
    setRevealed((current) => ({ ...current, [key]: !current[key] }))
  }

  async function checkConnection(service: ConnectionService): Promise<void> {
    setCheckingServices((current) => (current.includes(service) ? current : [...current, service]))
    setStatuses((current) => ({
      ...current,
      [service]: { service, state: 'checking', message: 'Checking connection…' }
    }))
    try {
      const status = await window.api.checkConnection(service, draft)
      setStatuses((current) => ({ ...current, [service]: status }))
    } catch {
      setStatuses((current) => ({
        ...current,
        [service]: { service, state: 'error', message: 'Connection check failed.' }
      }))
    } finally {
      setCheckingServices((current) => current.filter((item) => item !== service))
    }
  }

  async function checkAllConnections(): Promise<void> {
    setCheckingAll(true)
    setCheckingServices(['postgres', 'qdrant', 'ninerouter'])
    setStatuses({
      postgres: { service: 'postgres', state: 'checking', message: 'Checking connection…' },
      qdrant: { service: 'qdrant', state: 'checking', message: 'Checking connection…' },
      ninerouter: { service: 'ninerouter', state: 'checking', message: 'Checking connection…' }
    })

    const [connectionResult] = await Promise.allSettled([
      window.api.checkAllConnections(draft),
      checkMediaTools()
    ])
    if (connectionResult.status === 'fulfilled') {
      setStatuses(
        connectionResult.value.reduce(
          (current, status) => ({ ...current, [status.service]: status }),
          { ...initialStatuses }
        )
      )
    } else {
      setStatuses({
        postgres: { service: 'postgres', state: 'error', message: 'Connection check failed.' },
        qdrant: { service: 'qdrant', state: 'error', message: 'Connection check failed.' },
        ninerouter: { service: 'ninerouter', state: 'error', message: 'Connection check failed.' }
      })
    }
    setCheckingServices([])
    setCheckingAll(false)
  }

  async function openDownloadPage(): Promise<void> {
    setMediaActionError('')
    try {
      await window.api.openFfmpegDownloadPage()
    } catch {
      setMediaActionError('Could not open the FFmpeg download page.')
    }
  }

  const disabled = !loaded || Boolean(loadError)
  const mediaBadgeLabel =
    mediaState === 'available'
      ? 'Available'
      : mediaState === 'missing'
        ? 'Install required'
        : mediaState === 'checking'
          ? 'Checking…'
          : 'Could not check'
  const mediaNeedsInstall = mediaResult !== null && (!mediaResult.ffmpeg || !mediaResult.ffprobe)

  return {
    draft,
    loaded,
    loadError,
    saveError,
    statuses,
    checkingServices,
    checkingAll,
    revealed,
    mediaState,
    mediaMessage,
    mediaActionError,
    disabled,
    mediaBadgeLabel,
    mediaNeedsInstall,
    updateSetting,
    toggleReveal,
    checkConnection,
    checkAllConnections,
    checkMediaTools,
    openDownloadPage
  }
}

export type ConnectionsModel = ReturnType<typeof useConnections>
