import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { useSingleVideoWorkflow } from '../use-single-video-workflow'

function SingleTargetProbe(): React.JSX.Element {
  const { targetLanguage } = useSingleVideoWorkflow()
  return createElement('p', null, targetLanguage)
}

describe('useSingleVideoWorkflow', () => {
  it('starts with Vietnamese as the target language', () => {
    expect(renderToStaticMarkup(createElement(SingleTargetProbe))).toContain('Vietnamese')
  })
})
