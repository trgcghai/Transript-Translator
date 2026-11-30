import { describe, expect, it } from 'vitest'
import { KnowledgeLibraryCoordinator } from '../knowledge-library-coordinator'

describe('KnowledgeLibraryCoordinator', () => {
  it('serializesLibraryMutationAgainstTranslation', async () => {
    const coordinator = new KnowledgeLibraryCoordinator()
    const events: string[] = []
    let releaseFirst!: () => void
    const hold = new Promise<void>((resolve) => (releaseFirst = resolve))

    const translation = coordinator.runExclusive(async () => {
      events.push('translation:start')
      await hold
      events.push('translation:end')
    })
    const mutation = coordinator.runExclusive(async () => {
      events.push('mutation:start')
    })

    await Promise.resolve()
    expect(events).toEqual(['translation:start'])
    releaseFirst()
    await Promise.all([translation, mutation])

    expect(events).toEqual(['translation:start', 'translation:end', 'mutation:start'])
  })
})
