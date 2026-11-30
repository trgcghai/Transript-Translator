import { ChatOpenAI, OpenAIEmbeddings } from '@langchain/openai'
import type { ServiceConfig } from './config'

function getProviderConfig(config: ServiceConfig): { baseURL: string; apiKey: string } {
  if (!config.ninerouterBaseUrl || !config.ninerouterApiKey) {
    throw new Error('9router API configuration is required')
  }

  return { baseURL: config.ninerouterBaseUrl.replace(/\/+$/, ''), apiKey: config.ninerouterApiKey }
}

export function createEmbeddingModel(config: ServiceConfig): OpenAIEmbeddings {
  if (!config.ninerouterEmbeddingModel) {
    throw new Error('NINEROUTER_EMBEDDING_MODEL is required for knowledge workflows')
  }

  const provider = getProviderConfig(config)
  return new OpenAIEmbeddings({
    apiKey: provider.apiKey,
    configuration: { baseURL: provider.baseURL },
    model: config.ninerouterEmbeddingModel,
    batchSize: 64
  })
}

export function createKnowledgeChatModel(config: ServiceConfig): ChatOpenAI {
  if (!config.ninerouterModel) {
    throw new Error('NINEROUTER_MODEL is required for knowledge workflows')
  }

  const provider = getProviderConfig(config)
  return new ChatOpenAI({
    apiKey: provider.apiKey,
    configuration: { baseURL: provider.baseURL },
    model: config.ninerouterModel
  })
}
