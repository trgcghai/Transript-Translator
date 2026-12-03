import { useState } from 'react'
import { CircleAlert, CircleCheck, CircleX, FolderOpen, Info } from 'lucide-react'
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
  const resultState = successMessage
    ? failures.length > 0
      ? 'partial'
      : 'success'
    : failures.length > 0
      ? 'failure'
      : 'info'
  const stateLabel = {
    success: 'Completed',
    partial: 'Partial success',
    failure: 'Failed',
    info: 'Processing finished'
  }[resultState]
  const StateIcon = {
    success: CircleCheck,
    partial: CircleAlert,
    failure: CircleX,
    info: Info
  }[resultState]
  const stateIconClassName = {
    success: 'text-primary',
    partial: 'text-destructive',
    failure: 'text-destructive',
    info: 'text-muted-foreground'
  }[resultState]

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
      <AlertDialogContent
        size="default"
        className="max-h-[85vh] w-[calc(100%-2rem)] max-w-lg overflow-hidden sm:max-w-lg"
      >
        <AlertDialogHeader className="place-items-start gap-2 text-left">
          <div className="flex items-center gap-2">
            <StateIcon aria-hidden="true" className={`size-4 shrink-0 ${stateIconClassName}`} />
            <p className="text-sm font-semibold text-muted-foreground">{stateLabel}</p>
          </div>
          <div className="min-w-0 space-y-1">
            <AlertDialogTitle className="text-lg font-semibold text-balance">
              {title}
            </AlertDialogTitle>
            {description && (
              <AlertDialogDescription className="text-base text-pretty sm:text-sm">
                {description}
              </AlertDialogDescription>
            )}
          </div>
        </AlertDialogHeader>
        <div className="min-h-0 space-y-4 overflow-y-auto pr-1">
          {successMessage && (
            <p className="rounded-lg bg-primary/5 p-3 text-base sm:text-sm" role="status">
              {successMessage}
            </p>
          )}
          {failures.length > 0 && (
            <div className="max-h-56 overflow-y-auto rounded-lg bg-muted/30 p-3" role="alert">
              <div className="mb-2 flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold">Error log</h3>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {failures.length} {failures.length === 1 ? 'error' : 'errors'}
                </span>
              </div>
              <ul className="divide-y divide-border/50" role="list">
                {failures.map((failure, index) => (
                  <li
                    className="grid gap-1 py-2 first:pt-0 last:pb-0"
                    key={`${failure.label}-${index}`}
                  >
                    <p className="wrap-break-word text-base font-semibold sm:text-sm">
                      {failure.label}
                    </p>
                    <p className="wrap-break-word text-base text-muted-foreground sm:text-sm">
                      {failure.message}
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {folderError && (
            <p
              className="wrap-break-word rounded-lg bg-destructive/5 p-3 text-base text-destructive sm:text-sm"
              role="alert"
            >
              {folderError}
            </p>
          )}
        </div>
        <AlertDialogFooter className="gap-2 sm:flex-row-reverse">
          {onOpenOutputFolder && (
            <Button
              type="button"
              className="min-w-44 justify-center pl-2 pr-3"
              onClick={() => void openFolder()}
              disabled={openingFolder}
            >
              <FolderOpen aria-hidden="true" />
              {openingFolder ? 'Opening…' : 'Open output folder'}
            </Button>
          )}
          <AlertDialogCancel variant="outline">Close</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
