export const KNOWLEDGE_ENTITY_TYPES = [
  'Term',
  'Character',
  'Place',
  'StyleRule',
  'Concept'
] as const
export const KNOWLEDGE_PREDICATES = [
  'translates_as',
  'alias_of',
  'refers_to',
  'uses_formality',
  'related_to',
  'applies_to'
] as const

export type KnowledgeEntityType = (typeof KNOWLEDGE_ENTITY_TYPES)[number]
export type KnowledgePredicate = (typeof KNOWLEDGE_PREDICATES)[number]

export interface KnowledgeFact {
  subject: string
  subjectType: KnowledgeEntityType
  predicate: KnowledgePredicate
  object: string
  objectType: KnowledgeEntityType
  confidence: number
  evidence: string
}
