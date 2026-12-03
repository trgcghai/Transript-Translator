import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@renderer/components/ui/card'
import type { ConnectionsModel } from '@renderer/hooks/use-connections'

export function MediaToolsCard({
  mediaState,
  mediaMessage,
  mediaActionError,
  mediaBadgeLabel,
  mediaNeedsInstall,
  onCheck,
  onDownload
}: Pick<
  ConnectionsModel,
  'mediaState' | 'mediaMessage' | 'mediaActionError' | 'mediaBadgeLabel' | 'mediaNeedsInstall'
> & {
  onCheck: () => void
  onDownload: () => void
}): React.JSX.Element {
  const variant = {
    missing: 'destructive',
    error: 'destructive'
  }

  const classes = {
    available: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-300',
    checking: 'bg-primary text-black dark:bg-primary-900 dark:text-primary-300'
  }

  return (
    <Card className="min-w-0" aria-labelledby="media-heading">
      <CardHeader className="flex flex-row items-center justify-between">
        <div>
          <CardTitle id="media-heading">FFmpeg and FFprobe</CardTitle>
          <CardDescription className="wrap-break-word">{mediaMessage}</CardDescription>
        </div>
        <Badge className={classes[mediaState]} variant={variant[mediaState]}>
          {mediaBadgeLabel}
        </Badge>
      </CardHeader>
      <CardContent className="grid min-w-0 gap-3">
        {mediaActionError && (
          <p className="wrap-break-word text-sm text-destructive" role="alert">
            {mediaActionError}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onCheck}
            disabled={mediaState === 'checking'}
          >
            Check
          </Button>
          {mediaNeedsInstall && (
            <Button type="button" size="sm" variant="outline" onClick={onDownload}>
              Download FFmpeg
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
