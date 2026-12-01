import { BookOpen, RefreshCw, ShieldCheck, Trash2, Upload } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@renderer/components/ui/alert'
import { Badge } from '@renderer/components/ui/badge'
import { Button } from '@renderer/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@renderer/components/ui/card'
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@renderer/components/ui/empty'
import { Input } from '@renderer/components/ui/input'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle
} from '@renderer/components/ui/item'
import { Spinner } from '@renderer/components/ui/spinner'
import { ConsentField } from '@renderer/components/translation/workflow-fields'
import type { KnowledgeLibraryModel } from '@renderer/hooks/use-knowledge-library'
import { cn } from 'cn'

export function KnowledgeTab({ model }: { model: KnowledgeLibraryModel }): React.JSX.Element {
  const {
    knowledgeSources,
    knowledgeEvents,
    knowledgeJobId,
    knowledgeLoading,
    knowledgeBusy,
    knowledgeConsent,
    knowledgeError,
    dropActive,
    fileInputRef,
    setKnowledgeConsent,
    refreshKnowledgeSources,
    deleteKnowledgeSource,
    handleDragOver,
    handleDragLeave,
    handleDrop,
    handleFileInputChange,
    cancelIndexing
  } = model

  return (
    <div className="mx-auto grid w-full max-w-6xl min-w-0 content-start gap-6">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Knowledge library</h1>
        <p className="text-sm text-muted-foreground">
          Manage reference material used to guide translations.
        </p>
      </div>
      <div className="grid min-w-0 gap-6 lg:grid-cols-2">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Add references</CardTitle>
            <CardDescription>
              Upload terminology and style references for future translations.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid min-w-0 gap-4">
            <div
              className={cn(
                'grid justify-items-center gap-3 rounded-lg border border-dashed p-6 text-center transition-colors',
                dropActive && 'border-primary bg-accent'
              )}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
            >
              <Upload aria-hidden="true" />
              <p className="font-medium">Drop reference files here</p>
              <span className="text-sm text-muted-foreground">
                TXT, Markdown, text-based PDF, or DOCX · 25 MiB per file · 10 files per batch
              </span>
              <Input
                ref={fileInputRef}
                className="hidden"
                type="file"
                name="reference-files"
                aria-label="Reference files"
                accept=".txt,.md,.pdf,.docx"
                multiple
                onChange={handleFileInputChange}
              />
              <Button
                type="button"
                variant="outline"
                disabled={knowledgeBusy}
                onClick={() => fileInputRef.current?.click()}
              >
                Choose reference files
              </Button>
            </div>
            <Alert role="note">
              <ShieldCheck aria-hidden="true" />
              <AlertTitle>How reference files are used</AlertTitle>
              <AlertDescription>
                Extracted text is sent to 9router for graph extraction and embeddings. Derived
                chunks, facts, and vectors are stored in Qdrant until you delete the indexed source.
                Original files are temporary and removed after indexing.
              </AlertDescription>
            </Alert>
            <ConsentField
              id="knowledge-consent"
              name="knowledge-consent"
              checked={knowledgeConsent}
              disabled={knowledgeBusy}
              onCheckedChange={setKnowledgeConsent}
            >
              I understand how reference files are processed and stored.
            </ConsentField>
            {knowledgeBusy && (
              <div
                className="flex flex-wrap items-center gap-3 rounded-lg border p-3 text-sm"
                role="status"
                aria-live="polite"
              >
                <Spinner aria-hidden="true" />
                <span>
                  {knowledgeJobId
                    ? 'Reference indexing is queued or running.'
                    : 'Updating the reference library…'}
                </span>
                {knowledgeJobId && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => cancelIndexing(knowledgeJobId)}
                  >
                    Cancel indexing
                  </Button>
                )}
              </div>
            )}
            {knowledgeEvents.length > 0 && (
              <ItemGroup className="divide-y" aria-live="polite">
                {knowledgeEvents.map((event, index) => (
                  <Item key={`${event.jobId}-${index}`} variant="muted" size="sm" role="listitem">
                    <ItemContent>
                      <ItemTitle className="wrap-break-word">{event.fileName}</ItemTitle>
                      <ItemDescription className="wrap-break-word">
                        {event.phase.replaceAll('-', ' ')}
                        {event.chunkCount !== undefined ? ` · ${event.chunkCount} chunks` : ''}
                        {event.factCount !== undefined ? ` · ${event.factCount} facts` : ''}
                        {event.message ? ` · ${event.message}` : ''}
                      </ItemDescription>
                    </ItemContent>
                  </Item>
                ))}
              </ItemGroup>
            )}
            {knowledgeError && (
              <Alert variant="destructive">
                <AlertTitle>Reference library error</AlertTitle>
                <AlertDescription>{knowledgeError}</AlertDescription>
              </Alert>
            )}
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Indexed sources</CardTitle>
              <CardDescription>Sources available to the translation workflow.</CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{knowledgeSources.length} indexed</Badge>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void refreshKnowledgeSources()}
                disabled={knowledgeLoading || knowledgeBusy}
              >
                <RefreshCw data-icon="inline-start" />
                {knowledgeLoading ? 'Refreshing…' : 'Refresh'}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="min-w-0">
            {knowledgeLoading && knowledgeSources.length === 0 ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
                <Spinner aria-hidden="true" />
                <span>Loading sources…</span>
              </div>
            ) : knowledgeSources.length === 0 ? (
              <Empty className="rounded-lg border border-dashed">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BookOpen aria-hidden="true" />
                  </EmptyMedia>
                  <EmptyTitle>No indexed sources yet</EmptyTitle>
                  <EmptyDescription>Add reference files to see them here.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              <ItemGroup className="divide-y">
                {knowledgeSources.map((source) => (
                  <Item key={source.sourceId} variant="outline" role="listitem">
                    <ItemContent className="min-w-0">
                      <ItemTitle className="max-w-full wrap-break-word">
                        {source.displayName}
                      </ItemTitle>
                      <ItemDescription>
                        {source.chunkCount} chunks · {source.factCount} graph facts
                      </ItemDescription>
                    </ItemContent>
                    <ItemActions>
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={knowledgeBusy}
                        onClick={() => void deleteKnowledgeSource(source)}
                      >
                        <Trash2 data-icon="inline-start" />
                        Delete
                      </Button>
                    </ItemActions>
                  </Item>
                ))}
              </ItemGroup>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
