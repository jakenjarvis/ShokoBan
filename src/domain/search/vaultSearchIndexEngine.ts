/**
 * 実装 D-06: VaultSearchIndexEngine
 * 参照IF定義書: docs/interfaces/D06-vault-search-index-engine.md
 * 所属抽象層: pure-logic-boundary (domain-search)
 */
import type { EntityKind, NameDisplayMode, Result } from '../common/contracts';
import type {
  SearchableDocument,
  SearchFocusRoute,
  SearchHit,
  SearchQueryOptions,
  VaultSearchIndex,
  VaultSearchIndexEngine,
  WorkspaceSectionId,
  WorkspaceSubTabId,
} from './vaultSearchIndexEngine.contract';

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const SNIPPET_RADIUS = 40;

const FOCUS_ROUTE_BY_KIND: Readonly<
  Record<EntityKind, { readonly section: WorkspaceSectionId; readonly subTab: WorkspaceSubTabId }>
> = {
  evidence: { section: 'evidence', subTab: 'originals' },
  document: { section: 'evidence', subTab: 'documents' },
  message: { section: 'evidence', subTab: 'chats' },
  event: { section: 'timeline', subTab: 'timeline' },
  context: { section: 'timeline', subTab: 'contexts' },
  deadline: { section: 'timeline', subTab: 'deadlines' },
  actor: { section: 'timeline', subTab: 'actors' },
  claim: { section: 'graph', subTab: 'claims' },
  agreement: { section: 'payments', subTab: 'agreements' },
  transaction: { section: 'payments', subTab: 'transactions' },
  law: { section: 'ai-law', subTab: 'laws' },
};

function normalizeText(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim();
}

function extractSnippet(text: string, normalizedToken: string): string {
  if (!text) return '';
  const normalized = text.normalize('NFKC').toLowerCase();
  const idx = normalized.indexOf(normalizedToken);
  if (idx === -1) {
    return text.slice(0, SNIPPET_RADIUS * 2);
  }
  const start = Math.max(0, idx - SNIPPET_RADIUS);
  const end = Math.min(text.length, idx + normalizedToken.length + SNIPPET_RADIUS);
  return text.slice(start, end);
}

export const vaultSearchIndexEngine: VaultSearchIndexEngine = {
  buildSearchIndex(
    caseId: string,
    indexMode: NameDisplayMode,
    documents: readonly SearchableDocument[],
  ): Result<VaultSearchIndex> {
    if (typeof caseId !== 'string' || caseId.trim().length === 0) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'caseIdは空にできません。' },
      };
    }
    if (indexMode !== 'real-name' && indexMode !== 'pseudonym') {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'indexModeが不正です。' },
      };
    }

    for (const doc of documents) {
      if (doc.caseId !== caseId) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '別事案のドキュメントが検索インデックスに混入しています。',
          },
        };
      }
    }

    return {
      ok: true,
      value: {
        caseId,
        indexMode,
        documents: [...documents],
      },
    };
  },

  querySearchIndex(
    index: VaultSearchIndex,
    options: SearchQueryOptions,
  ): Result<readonly SearchHit[]> {
    const limit = options.limit ?? DEFAULT_LIMIT;
    if (!Number.isInteger(limit) || limit <= 0 || limit > MAX_LIMIT) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'limitは1〜200の整数で指定してください。',
        },
      };
    }

    const normalizedQuery = normalizeText(options.query ?? '');
    if (normalizedQuery.length === 0) {
      return { ok: true, value: [] };
    }

    const tokens = normalizedQuery.split(/\s+/).filter((t) => t.length > 0);
    const kindSet =
      options.filterKinds && options.filterKinds.length > 0 ? new Set(options.filterKinds) : null;
    const includeSoftDeleted = options.includeSoftDeleted === true;

    const hits: SearchHit[] = [];

    for (const doc of index.documents) {
      if (!includeSoftDeleted && doc.softDeleted) {
        continue;
      }
      if (kindSet && !kindSet.has(doc.entityKind)) {
        continue;
      }

      const normId = normalizeText(doc.id);
      const normTitle = normalizeText(doc.title);
      const normBody = normalizeText(doc.bodyText);
      const normTags = doc.tags.map((tag) => normalizeText(tag));
      const combined = `${normId} ${normTitle} ${normTags.join(' ')} ${normBody}`;

      if (!tokens.every((token) => combined.includes(token))) {
        continue;
      }

      const matchedExactId =
        normId === normalizedQuery ||
        normalizedQuery.startsWith(`${normId}#`) ||
        normalizedQuery.startsWith(`${normId}@`);

      let score = 0;
      if (matchedExactId) {
        score += 1000;
      } else if (normId.includes(normalizedQuery)) {
        score += 400;
      }

      for (const token of tokens) {
        if (normId.includes(token)) score += 120;
        if (normTitle.includes(token)) score += 200;
        if (normTags.some((tag) => tag.includes(token))) score += 100;
        if (normBody.includes(token)) score += 50;
      }

      hits.push({
        id: doc.id,
        entityKind: doc.entityKind,
        displayTitle: doc.title,
        snippet: extractSnippet(doc.bodyText || doc.title, tokens[0]),
        score,
        matchedExactId,
      });
    }

    hits.sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      return left.id.localeCompare(right.id);
    });

    return { ok: true, value: hits.slice(0, limit) };
  },

  resolveFocusRoute(hit: Pick<SearchHit, 'id' | 'entityKind'>): Result<SearchFocusRoute> {
    if (!hit || typeof hit.id !== 'string') {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', field: 'id', message: '検索ヒットIDが不正です。' },
      };
    }

    const entityId = hit.id.trim();
    if (entityId.length === 0) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', field: 'id', message: '検索ヒットIDは空にできません。' },
      };
    }

    if (typeof hit.entityKind !== 'string' || !Object.hasOwn(FOCUS_ROUTE_BY_KIND, hit.entityKind)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          field: 'entityKind',
          message: '未知のエンティティ種別が指定されました。',
        },
      };
    }

    const route = FOCUS_ROUTE_BY_KIND[hit.entityKind];
    return {
      ok: true,
      value: {
        section: route.section,
        subTab: route.subTab,
        entityKind: hit.entityKind,
        entityId,
      },
    };
  },
};
