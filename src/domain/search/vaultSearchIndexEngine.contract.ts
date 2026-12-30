/**
 * IF契約 D-06: VaultSearchIndexEngine
 * 参照IF定義書: docs/interfaces/D06-vault-search-index-engine.md
 * 所属抽象層: pure-logic-boundary (domain-search)
 */
import type { EntityKind, NameDisplayMode, Result } from '../common/contracts';

export interface SearchableDocument {
  readonly id: string;
  readonly entityKind: EntityKind;
  readonly caseId: string;
  readonly title: string;
  readonly bodyText: string;
  readonly tags: readonly string[];
  readonly softDeleted: boolean;
}

export interface VaultSearchIndex {
  readonly caseId: string;
  readonly indexMode: NameDisplayMode;
  readonly documents: readonly SearchableDocument[];
}

export interface SearchQueryOptions {
  readonly query: string;
  readonly includeSoftDeleted?: boolean;
  readonly filterKinds?: readonly EntityKind[];
  readonly limit?: number;
}

export interface SearchHit {
  readonly id: string;
  readonly entityKind: EntityKind;
  readonly displayTitle: string;
  readonly snippet: string;
  readonly score: number;
  readonly matchedExactId: boolean;
}

export type WorkspaceSectionId =
  | 'evidence'
  | 'timeline'
  | 'graph'
  | 'payments'
  | 'ai-law'
  | 'output'
  | 'library';

export type WorkspaceSubTabId =
  | 'originals'
  | 'documents'
  | 'chats'
  | 'timeline'
  | 'contexts'
  | 'deadlines'
  | 'actors'
  | 'claims'
  | 'agreements'
  | 'transactions'
  | 'laws';

export interface SearchFocusRoute {
  readonly section: WorkspaceSectionId;
  readonly subTab: WorkspaceSubTabId;
  readonly entityKind: EntityKind;
  readonly entityId: string;
}

export interface VaultSearchIndexEngine {
  buildSearchIndex(
    caseId: string,
    indexMode: NameDisplayMode,
    documents: readonly SearchableDocument[],
  ): Result<VaultSearchIndex>;
  querySearchIndex(
    index: VaultSearchIndex,
    options: SearchQueryOptions,
  ): Result<readonly SearchHit[]>;
  resolveFocusRoute(hit: Pick<SearchHit, 'id' | 'entityKind'>): Result<SearchFocusRoute>;
}
