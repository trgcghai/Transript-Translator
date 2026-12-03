import { createElement } from 'react'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { ProcessingResultDialog } from './processing-result-dialog'

vi.mock('@renderer/components/ui/alert-dialog', async () => {
  const passThrough = ({ children }: { children: ReactNode }) =>
    createElement('div', null, children)
  return {
    AlertDialog: ({ children }: { children: ReactNode }) =>
      createElement('div', { role: 'dialog' }, children),
    AlertDialogCancel: ({ children }: { children: ReactNode }) =>
      createElement('button', null, children),
    AlertDialogContent: passThrough,
    AlertDialogDescription: passThrough,
    AlertDialogFooter: passThrough,
    AlertDialogHeader: passThrough,
    AlertDialogTitle: passThrough
  }
})

describe('ProcessingResultDialog', () => {
  it('shows the success notification and output-folder action', () => {
    const markup = renderToStaticMarkup(
      createElement(ProcessingResultDialog, {
        open: true,
        title: 'Video processing complete',
        successMessage: 'Completed: video.vietnamese.mkv',
        onOpenOutputFolder: async () => {},
        onClose: () => {}
      })
    )

    expect(markup).toContain('Completed: video.vietnamese.mkv')
    expect(markup).toContain('Open output folder')
    expect(markup).toContain('Close')
  })

  it('shows failure details without an output-folder action', () => {
    const markup = renderToStaticMarkup(
      createElement(ProcessingResultDialog, {
        open: true,
        title: 'Batch processing finished',
        failures: [{ label: 'broken.mkv', message: 'Translation failed.' }],
        onClose: () => {}
      })
    )

    expect(markup).toContain('broken.mkv')
    expect(markup).toContain('Translation failed.')
    expect(markup).not.toContain('Open output folder')
  })
})
