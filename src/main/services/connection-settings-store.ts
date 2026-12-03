import { mkdir, readFile, rename, rm, writeFile } from 'fs/promises'
import { randomUUID } from 'crypto'
import { join } from 'path'
import { connectionSettingNames, emptyConnectionSettings } from '../../shared/connection-types'
import type { ConnectionSettings } from '../../shared/connection-types'

export interface SafeStoragePort {
  isEncryptionAvailable(): boolean
  encryptString(value: string): Buffer
  decryptString(value: Buffer): string
}

function isConnectionSettings(value: unknown): value is ConnectionSettings {
  if (typeof value !== 'object' || value === null) return false
  const record = value as Record<string, unknown>
  return connectionSettingNames.every((name) => typeof record[name] === 'string')
}

function isFileNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

export class ConnectionSettingsStore {
  private readonly filePath: string

  constructor(
    private readonly userDataPath: string,
    private readonly safeStorage: SafeStoragePort
  ) {
    this.filePath = join(userDataPath, 'connections.enc')
  }

  async load(): Promise<ConnectionSettings> {
    let encrypted: Buffer
    try {
      encrypted = await readFile(this.filePath)
    } catch (error) {
      if (isFileNotFound(error)) return { ...emptyConnectionSettings }
      throw new Error('Could not read saved connection settings.', { cause: error })
    }

    if (!this.safeStorage.isEncryptionAvailable()) {
      throw new Error('Secure storage is unavailable; saved connection settings cannot be opened.')
    }

    let value: unknown
    try {
      value = JSON.parse(this.safeStorage.decryptString(encrypted))
    } catch (error) {
      throw new Error('Could not decrypt saved connection settings.', { cause: error })
    }

    if (!isConnectionSettings(value)) {
      throw new Error('Saved connection settings have an invalid format.')
    }

    const supportedNames = new Set<string>(connectionSettingNames)
    const settings = { ...emptyConnectionSettings }
    for (const name of connectionSettingNames) settings[name] = value[name]
    const hasUnsupportedSettings = Object.keys(value).some((name) => !supportedNames.has(name))
    if (hasUnsupportedSettings) await this.save(settings)
    return settings
  }

  async save(settings: ConnectionSettings): Promise<void> {
    if (!this.safeStorage.isEncryptionAvailable()) {
      throw new Error('Secure storage is unavailable; connection settings were not saved.')
    }

    const encrypted = this.safeStorage.encryptString(JSON.stringify(settings))
    await mkdir(this.userDataPath, { recursive: true })
    const temporaryPath = `${this.filePath}.${randomUUID()}.tmp`
    try {
      await writeFile(temporaryPath, encrypted)
      await rename(temporaryPath, this.filePath)
    } finally {
      await rm(temporaryPath, { force: true })
    }
  }
}
