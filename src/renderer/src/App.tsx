import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { ScrollArea } from '@renderer/components/ui/scroll-area'
import { ConnectionsTab } from '@renderer/components/connections-tab'
import { KnowledgeTab } from '@renderer/components/knowledge/knowledge-tab'
import { useKnowledgeLibrary } from '@renderer/hooks/use-knowledge-library'
import { useSingleVideoWorkflow } from '@renderer/hooks/use-single-video-workflow'
import { useBatchVideoWorkflow } from '@renderer/hooks/use-batch-video-workflow'
import { TranslateTab } from '@renderer/components/translation/translate-tab'
import { Dot } from 'lucide-react'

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
            className="relative min-w-0 px-3 py-2 data-[state=active]:bg-background data-[state=active]:text-foreground"
          >
            Translate
            {translateActive && (
              <Dot className="size-12 animate-pulse text-green-500 absolute -right-6 -top-6" />
            )}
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
      <TabsContent value="translate" className="min-h-0 flex-1 overflow-hidden p-0">
        <ScrollArea className="h-full w-full">
          <div className="p-4 sm:p-6 lg:p-8">
            <TranslateTab singleVideo={singleVideo} batch={batch} />
          </div>
        </ScrollArea>
      </TabsContent>
      <TabsContent value="knowledge" className="min-h-0 flex-1 overflow-hidden p-0">
        <ScrollArea className="h-full w-full">
          <div className="p-4 sm:p-6 lg:p-8">
            <KnowledgeTab model={knowledge} />
          </div>
        </ScrollArea>
      </TabsContent>
    </Tabs>
  )
}

export default App
