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
            <span className="text-muted-foreground">Translate one video with guided setup.</span>
          </TabsTrigger>
          <TabsTrigger
            value="batch"
            className="h-auto min-h-20 flex-col items-start gap-1 whitespace-normal rounded-lg border p-4 text-left text-base data-[state=active]:border-ring data-[state=active]:bg-background data-[state=active]:text-foreground sm:text-sm"
          >
            <span className="font-medium">Folder batch</span>
            <span className="text-muted-foreground">Review and process videos in a folder.</span>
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
