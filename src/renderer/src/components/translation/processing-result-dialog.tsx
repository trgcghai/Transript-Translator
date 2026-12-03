import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@renderer/components/ui/alert-dialog'
import { Button } from '@renderer/components/ui/button'
import { getErrorMessage } from '@renderer/lib/errors'

interface ProcessingFailure {
  label: string
  message: string
}

export function ProcessingResultDialog({
  open,
  title,
  description,
  successMessage,
  failures = [],
  onOpenOutputFolder,
  onClose
}: {
  open: boolean
  title: string
  description?: string
  successMessage?: string
  failures?: ProcessingFailure[]
  onOpenOutputFolder?: () => Promise<void>
  onClose: () => void
}): React.JSX.Element {
  const [openingFolder, setOpeningFolder] = useState(false)
  const [folderError, setFolderError] = useState('')

  async function openFolder(): Promise<void> {
    if (!onOpenOutputFolder) return
    setOpeningFolder(true)
    setFolderError('')
    try {
      await onOpenOutputFolder()
    } catch (error) {
      setFolderError(getErrorMessage(error, 'Could not open the output folder.'))
    } finally {
      setOpeningFolder(false)
    }
  }

  return (
    <AlertDialog
      open={open}
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose()
      }}
    >
      <AlertDialogContent size="sm">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {successMessage && (
          <p className="text-sm text-foreground" role="status">
            {successMessage}
          </p>
        )}
        {failures.length > 0 && (
          <div className="max-h-64 overflow-y-auto rounded-md border p-3" role="alert">
            <h3 className="mb-2 text-sm font-semibold">Error log</h3>
            <ul className="grid gap-3">
              {failures.map((failure, index) => (
                <li className="grid gap-1 text-sm" key={`${failure.label}-${index}`}>
                  <strong className="wrap-break-word">{failure.label}</strong>
                  <p className="wrap-break-word text-muted-foreground">{failure.message}</p>
                </li>
              ))}
            </ul>
          </div>
        )}
        {folderError && (
          <p className="wrap-break-word text-sm text-destructive" role="alert">
            {folderError}
          </p>
        )}
        <AlertDialogFooter>
          {onOpenOutputFolder && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void openFolder()}
              disabled={openingFolder}
            >
              {openingFolder ? 'Opening…' : 'Open output folder'}
            </Button>
          )}
          <AlertDialogCancel>Close</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
