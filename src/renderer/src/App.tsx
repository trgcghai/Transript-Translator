import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { Badge } from '@renderer/components/ui/badge'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import { ConnectionsTab } from '@renderer/components/connections-tab'
import { KnowledgeTab } from '@renderer/components/knowledge/knowledge-tab'
import { useKnowledgeLibrary } from '@renderer/hooks/use-knowledge-library'
import { SingleVideoPanel } from '@renderer/components/translation/single-video-panel'
import { useSingleVideoWorkflow } from '@renderer/hooks/use-single-video-workflow'
import { BatchVideoPanel } from '@renderer/components/translation/batch-video-panel'
import { useBatchVideoWorkflow } from '@renderer/hooks/use-batch-video-workflow'

function App(): React.JSX.Element {
  const singleVideo = useSingleVideoWorkflow()
  const batch = useBatchVideoWorkflow(singleVideo.setWorkflowError)
  const knowledge = useKnowledgeLibrary()
  const translateActive = singleVideo.busy || batch.batchQueueActive

  return (
    <Tabs
      defaultValue="translate"
      className="isolate flex h-dvh min-w-0 flex-col gap-0 overflow-hidden bg-background antialiased"
    >
      <header className="shrink-0 border-b bg-background px-4 py-3 sm:px-6">
        <TabsList className="h-10 w-fit max-w-full gap-1 p-1">
          <TabsTrigger
            value="translate"
            className="min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
          >
            Translate
            {translateActive && <Badge variant="secondary">Active</Badge>}
          </TabsTrigger>
          <TabsTrigger
            value="knowledge"
            className="min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
          >
            Knowledge
          </TabsTrigger>
          <TabsTrigger
            value="connections"
            className="min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
          >
            Connections
          </TabsTrigger>
        </TabsList>
      </header>
      <TabsContent value="connections" className="min-h-0 flex-1 overflow-hidden p-0">
        <ScrollArea className="h-full w-full">
          <div className="p-4 sm:p-6 lg:p-8">
            <ConnectionsTab />
          </div>
        </ScrollArea>
      </TabsContent>
      <TabsContent value="translate" className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <div className="mx-auto grid w-full max-w-5xl min-w-0 content-start gap-6">
          <div className="grid gap-1">
            <h1 className="text-2xl font-semibold tracking-tight">Translate videos</h1>
            <p className="text-sm text-muted-foreground">
              Choose a video workflow and prepare its output.
            </p>
          </div>
          <Tabs defaultValue="single" className="grid min-w-0 gap-4">
            <TabsList className="grid h-auto w-full max-w-2xl grid-cols-2 gap-3 bg-transparent p-0">
              <TabsTrigger
                value="single"
                className="h-auto min-h-20 flex-col items-start gap-1 whitespace-normal rounded-lg border p-4 text-left text-base data-[state=active]:border-ring data-[state=active]:bg-background data-[state=active]:text-foreground sm:text-sm"
              >
                <span className="font-medium">Single video</span>
                <span className="text-muted-foreground">
                  Translate one video with guided setup.
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="batch"
                className="h-auto min-h-20 flex-col items-start gap-1 whitespace-normal rounded-lg border p-4 text-left text-base data-[state=active]:border-ring data-[state=active]:bg-background data-[state=active]:text-foreground sm:text-sm"
              >
                <span className="font-medium">Folder batch</span>
                <span className="text-muted-foreground">
                  Review and process videos in a folder.
                </span>
              </TabsTrigger>
            </TabsList>
            <TabsContent value="batch" className="min-w-0">
              <BatchVideoPanel model={batch} />
            </TabsContent>
            <TabsContent value="single" className="min-w-0">
              <SingleVideoPanel model={singleVideo} batchQueueActive={batch.batchQueueActive} />
            </TabsContent>
          </Tabs>
        </div>
      </TabsContent>
      <TabsContent value="knowledge" className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        <KnowledgeTab model={knowledge} />
      </TabsContent>
    </Tabs>
  )
}

export default App
