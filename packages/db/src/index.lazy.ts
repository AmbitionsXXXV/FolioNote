// Browser-safe stub: db is server-only, accessing any property throws at runtime.
export {
  entryExternalLinks,
  entryExternalLinksRelations,
  externalConnections,
  externalConnectionsRelations
} from "./schema/connections"
export {
  jpArticles,
  jpArticlesRelations,
  jpLexicons,
  jpLexiconsRelations,
  jpLexiconEntries,
  jpLexiconEntriesRelations,
  jpStudyPlans,
  jpStudyState
} from "./schema/japanese-library"
// The type import below is erased at compile time and produces no runtime code.
type DbType = ReturnType<typeof import("drizzle-orm/node-postgres").drizzle>

export const db = new Proxy({} as DbType, {
  get(_target, prop) {
    throw new Error(
      `Cannot access db.${String(prop)} on the client. Database operations are server-only.`
    )
  }
}) as DbType

export {
  aiCatalogSync,
  aiChatSessions,
  aiChatSessionsRelations,
  aiModels,
  aiModelsRelations,
  aiProviders,
  aiProvidersRelations,
  userAiModelSettings,
  userAiModelSettingsRelations,
  userAiProviderSettings,
  userAiProviderSettingsRelations
} from "./schema/ai"
// Re-export schema for external use
export {
  account,
  accountRelations,
  session,
  sessionRelations,
  user,
  userRelations,
  verification
} from "./schema/auth"
export {
  attachments,
  attachmentsRelations,
  dailyLogs,
  dailyLogsRelations,
  entries,
  entriesRelations,
  entryChunks,
  entryChunksRelations,
  entryColumns,
  entryCollaborators,
  entryCollaboratorsRelations,
  entryReviewState,
  entryReviewStateRelations,
  entryShares,
  entrySharesRelations,
  entrySources,
  entrySourcesRelations,
  entrySyncState,
  entrySyncStateRelations,
  entryTags,
  entryTagsRelations,
  reviewEvents,
  reviewEventsRelations,
  searchHistory,
  searchHistoryRelations,
  sources,
  sourcesRelations,
  tags,
  tagsRelations
} from "./schema/entries"
export type { DailyActivityCounts, EntryRow } from "./schema/entries"
export {
  learningActivities,
  learningActivitiesRelations,
  userMilestones,
  userMilestonesRelations,
  userStreaks,
  userStreaksRelations
} from "./schema/learning"
export { savedPassages, savedPassagesRelations } from "./schema/saved-passages"
export type { PassageLine, PassageWord } from "./schema/saved-passages"
export {
  studyMaterials,
  studyMaterialsRelations,
  studySegments,
  studySegmentsRelations
} from "./schema/study-materials"
export { entryLinks, entryLinksRelations } from "./schema/graph"
export {
  jpGrammar,
  jpKanji,
  jpVocab,
  jpVocabExamples,
  jpVocabExamplesRelations,
  jpVocabRelations
} from "./schema/japanese"
