import type {
  BatchInspection,
  BatchReadinessEntry,
  BatchReadiness,
  BatchVideoSelection
} from '../../shared/video-types'
import { authorizeVideoSource } from '../ipc/authorize'
import { buildDefaultOutputName } from './video-job-manager'

export function calculateBatchReadiness(
  batch: Pick<BatchInspection, 'batchId' | 'entries'>,
  selections: BatchVideoSelection[],
  existingOutputNames: string[],
  overwriteApprovedEntryIds: string[],
  audioTranscriptionConfigured = true,
  blockedOutputNames: string[] = [],
  outputDirectoryContainsSources = false,
  excludedEntryIds: string[] = []
): BatchReadiness {
  const entriesById = new Map(batch.entries.map((entry) => [entry.entryId, entry]))
  const selectionsById = new Map<string, BatchVideoSelection>()
  const excluded = new Set<string>()
  for (const entryId of excludedEntryIds) {
    if (!entriesById.has(entryId)) throw new Error('Unknown batch entry in exclusions.')
    if (excluded.has(entryId)) throw new Error('Duplicate batch entry exclusion.')
    excluded.add(entryId)
  }
  for (const selection of selections) {
    if (!entriesById.has(selection.entryId)) throw new Error('Unknown batch entry in selections.')
    if (selectionsById.has(selection.entryId)) throw new Error('Duplicate batch entry selection.')
    selectionsById.set(selection.entryId, selection)
  }

  const candidateOutputNames = new Map<string, string[]>()
  const sourceNames = outputDirectoryContainsSources
    ? new Set(batch.entries.map((entry) => entry.displayName.toLocaleLowerCase('en-US')))
    : new Set<string>()
  const results: BatchReadinessEntry[] = batch.entries
    .filter((entry) => !excluded.has(entry.entryId))
    .map((entry) => {
      if (!entry.inspection) {
        return {
          entryId: entry.entryId,
          displayName: entry.displayName,
          eligible: false,
          reason: entry.issue ?? 'Video inspection failed.'
        }
      }
      if (
        !entry.inspection.subtitles.some((stream) => stream.kind === 'text') &&
        entry.inspection.audio.length === 0
      ) {
        return {
          entryId: entry.entryId,
          displayName: entry.displayName,
          eligible: false,
          reason: 'No supported text subtitles or audio tracks were found.'
        }
      }
      const selection = selectionsById.get(entry.entryId)
      if (!selection) {
        return {
          entryId: entry.entryId,
          displayName: entry.displayName,
          eligible: false,
          reason: 'Configure this video before continuing.'
        }
      }

      let sourceLabel: string
      try {
        const source = authorizeVideoSource(entry.inspection, selection.source)
        if (source.kind === 'audio' && !audioTranscriptionConfigured) {
          return {
            entryId: entry.entryId,
            displayName: entry.displayName,
            eligible: false,
            reason:
              'Audio transcription is not configured. Add the speech-to-text settings and restart the app.'
          }
        }
        sourceLabel =
          source.kind === 'audio'
            ? `Audio track ${source.streamIndex} · ${source.sourceLanguage}`
            : `Subtitle track ${source.streamIndex}`
      } catch (error) {
        return {
          entryId: entry.entryId,
          displayName: entry.displayName,
          eligible: false,
          reason: error instanceof Error ? error.message : 'Invalid source selection.'
        }
      }

      if (typeof selection.targetLanguage !== 'string' || !selection.targetLanguage.trim()) {
        return {
          entryId: entry.entryId,
          displayName: entry.displayName,
          eligible: false,
          reason: 'Target language is required.',
          sourceLabel
        }
      }
      const outputName = buildDefaultOutputName(entry.displayName, selection.targetLanguage)
      if (sourceNames.has(outputName.toLocaleLowerCase('en-US'))) {
        return {
          entryId: entry.entryId,
          displayName: entry.displayName,
          eligible: false,
          sourceLabel,
          targetLanguage: selection.targetLanguage.trim(),
          outputName,
          reason: 'Output path conflicts with the source video.'
        }
      }
      const key = outputName.toLocaleLowerCase('en-US')
      candidateOutputNames.set(key, [...(candidateOutputNames.get(key) ?? []), entry.entryId])
      return {
        entryId: entry.entryId,
        displayName: entry.displayName,
        eligible: true,
        sourceLabel,
        targetLanguage: selection.targetLanguage.trim(),
        outputName
      }
    })

  for (const entryIds of candidateOutputNames.values()) {
    if (entryIds.length > 1) {
      for (const result of results) {
        if (entryIds.includes(result.entryId)) {
          result.eligible = false
          result.reason = 'Generated output name conflicts with another video in this batch.'
        }
      }
    }
  }

  const existing = new Set(existingOutputNames.map((name) => name.toLocaleLowerCase('en-US')))
  const blocked = new Set(blockedOutputNames.map((name) => name.toLocaleLowerCase('en-US')))
  const approved = new Set(overwriteApprovedEntryIds)
  for (const result of results) {
    if (result.outputName && blocked.has(result.outputName.toLocaleLowerCase('en-US'))) {
      result.eligible = false
      result.reason = 'Output path conflicts with a folder or link and cannot be replaced.'
      continue
    }
    if (result.outputName && existing.has(result.outputName.toLocaleLowerCase('en-US'))) {
      result.overwriteRequired = true
      if (!approved.has(result.entryId)) {
        result.eligible = false
        result.reason = 'This output already exists. Approve replacing it to continue.'
      }
    }
  }

  return { batchId: batch.batchId, entries: results }
}
