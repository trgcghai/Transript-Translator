import { Tabs, TabsContent, TabsList, TabsTrigger } from '@renderer/components/ui/tabs'
import { BatchVideoPanel } from '@renderer/components/translation/batch-video-panel'
import { SingleVideoPanel } from '@renderer/components/translation/single-video-panel'
import type { BatchVideoWorkflowModel } from '@renderer/hooks/use-batch-video-workflow'
import type { SingleVideoWorkflowModel } from '@renderer/hooks/use-single-video-workflow'

export function TranslateTab({
  singleVideo,
  batch
}: {
  singleVideo: SingleVideoWorkflowModel
  batch: BatchVideoWorkflowModel
}): React.JSX.Element {
  return (
    <div className="mx-auto grid w-full max-w-6xl min-w-0 content-start gap-6">
      <div className="grid gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Translate videos</h1>
      </div>
      <Tabs defaultValue="single" className="grid min-w-0 gap-4">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-3 bg-transparent p-0">
          <TabsTrigger
            value="single"
            className="whitespace-normal rounded-lg border py-2 text-left text-base data-[state=active]:border-ring data-[state=active]:bg-background data-[state=active]:text-foreground sm:text-sm"
          >
            <span className="font-medium">Single video</span>
          </TabsTrigger>
          <TabsTrigger
            value="batch"
            className="whitespace-normal rounded-lg border py-2 text-left text-base data-[state=active]:border-ring data-[state=active]:bg-background data-[state=active]:text-foreground sm:text-sm"
          >
            <span className="font-medium">Folder batch</span>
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
  )
}
