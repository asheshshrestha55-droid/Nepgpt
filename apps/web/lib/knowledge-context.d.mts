export type StoredKnowledgeDocument = { title?: string | null; category?: string | null; language?: string | null; content?: string | null; source_url?: string | null; };
export function formatStoredKnowledgeContext(documents: StoredKnowledgeDocument[]): string;
