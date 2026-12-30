/**
 * Phase 4 (Red) テスト: D-06 VaultSearchIndexEngine
 * SSOT: docs/interfaces/D06-vault-search-index-engine.md
 * テスト設計: docs/test-designs/batch2-identity-evidence-docs-chat.md (D06-C01..C03, D06-F01..F04)
 */
import { describe, expect, it } from 'vitest';
import { vaultSearchIndexEngine } from '../vaultSearchIndexEngine';
import type { SearchableDocument, SearchHit } from '../vaultSearchIndexEngine.contract';

function makeDoc(overrides: Partial<SearchableDocument> = {}): SearchableDocument {
  return {
    id: 'E-001',
    entityKind: 'evidence',
    caseId: 'case_a',
    title: '賃貸借契約書',
    bodyText: '敷金30万円の返還条件について記載。',
    tags: ['契約', '敷金'],
    softDeleted: false,
    ...overrides,
  };
}

describe('D-06: VaultSearchIndexEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D06-C01: 全角/半角・大文字小文字をNFKC正規化し、ID完全一致を最優先スコアで返す', () => {
      // Arrange
      const docs: readonly SearchableDocument[] = [
        makeDoc({
          id: 'DOC-001',
          entityKind: 'document',
          title: 'E-001に関する主張メモ',
          bodyText: '参照のみ',
        }),
        makeDoc({
          id: 'E-001',
          entityKind: 'evidence',
          title: '賃貸借契約書ＡＢＣ',
          bodyText: '本文テキスト',
        }),
      ];
      const built = vaultSearchIndexEngine.buildSearchIndex('case_a', 'real-name', docs);
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }

      // Act
      const exactIdHits = vaultSearchIndexEngine.querySearchIndex(built.value, {
        query: 'ｅ－００１',
      });
      const nfkcHits = vaultSearchIndexEngine.querySearchIndex(built.value, {
        query: 'abc',
      });

      // Assert
      expect(built.value.indexMode).toBe('real-name');
      expect(exactIdHits.ok).toBe(true);
      expect(nfkcHits.ok).toBe(true);
      if (exactIdHits.ok && nfkcHits.ok) {
        expect(exactIdHits.value[0]?.id).toBe('E-001');
        expect(exactIdHits.value[0]?.matchedExactId).toBe(true);
        expect(nfkcHits.value.some((hit: SearchHit) => hit.id === 'E-001')).toBe(true);
      }
    });

    it('[Confirmation] D06-C02: filterKinds と limit で対象種別・件数上限を厳密に絞り込む', () => {
      // Arrange
      const docs: readonly SearchableDocument[] = [
        makeDoc({ id: 'E-001', entityKind: 'evidence', title: '請求書1' }),
        makeDoc({ id: 'DOC-001', entityKind: 'document', title: '請求書案' }),
        makeDoc({ id: 'MSG-20260401-0001', entityKind: 'message', title: '請求書の送付連絡' }),
      ];
      const built = vaultSearchIndexEngine.buildSearchIndex('case_a', 'real-name', docs);
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }

      // Act
      const result = vaultSearchIndexEngine.querySearchIndex(built.value, {
        query: '請求書',
        filterKinds: ['evidence', 'document'],
        limit: 1,
      });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(1);
        expect(['evidence', 'document']).toContain(result.value[0]?.entityKind);
      }
    });

    it('[Confirmation] D06-C03: pseudonym モードのインデックスは仮名ヒットのみ返し元実名を一切保持しない', () => {
      // Arrange
      const pseudonymDocs: readonly SearchableDocument[] = [
        makeDoc({
          id: 'ACT-001',
          entityKind: 'actor',
          title: '仮名A（大家）',
          bodyText: '仮名Aは仮名Bへ催告書を送付した。',
        }),
      ];
      const built = vaultSearchIndexEngine.buildSearchIndex('case_a', 'pseudonym', pseudonymDocs);
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }

      // Act
      const pseudoHit = vaultSearchIndexEngine.querySearchIndex(built.value, { query: '仮名A' });
      const realNameHit = vaultSearchIndexEngine.querySearchIndex(built.value, {
        query: '山田太郎',
      });

      // Assert
      expect(built.value.indexMode).toBe('pseudonym');
      expect(pseudoHit.ok).toBe(true);
      expect(realNameHit.ok).toBe(true);
      if (pseudoHit.ok && realNameHit.ok) {
        expect(pseudoHit.value).toHaveLength(1);
        expect(realNameHit.value).toHaveLength(0);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・事案隔離・境界値・大量件数', () => {
    it.each([0, -1, 201])(
      '[Falsification #1/#2] D06-F01: 不正 limit (%i) は querySearchIndex で INVALID_INPUT を返す',
      (invalidLimit) => {
        // Arrange
        const built = vaultSearchIndexEngine.buildSearchIndex('case_a', 'real-name', [makeDoc()]);
        expect(built.ok).toBe(true);
        if (!built.ok) {
          return;
        }

        // Act
        const result = vaultSearchIndexEngine.querySearchIndex(built.value, {
          query: '契約',
          limit: invalidLimit,
        });

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #1] D06-F01: 空の caseId は buildSearchIndex で INVALID_INPUT を返す', () => {
      // Act
      const result = vaultSearchIndexEngine.buildSearchIndex('   ', 'real-name', []);

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #11] D06-F02: 別事案 case_b のドキュメントが 1 件でも混入した場合 INVALID_INPUT で構築を拒否する', () => {
      // Arrange
      const mixedDocs: readonly SearchableDocument[] = [
        makeDoc({ id: 'E-001', caseId: 'case_a' }),
        makeDoc({ id: 'E-002', caseId: 'case_b' }),
      ];

      // Act
      const result = vaultSearchIndexEngine.buildSearchIndex('case_a', 'real-name', mixedDocs);

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #1] D06-F03: 空白のみのクエリはエラーにせず空配列を返す', () => {
      // Arrange
      const built = vaultSearchIndexEngine.buildSearchIndex('case_a', 'real-name', [makeDoc()]);
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }

      // Act
      const result = vaultSearchIndexEngine.querySearchIndex(built.value, { query: '   ' });

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toEqual([]);
      }
    });

    it('[Falsification #10] D06-F04: 1,000 件ドキュメントに対し limit=50 で決定論的に上位 50 件を返す', () => {
      // Arrange
      const docs: SearchableDocument[] = Array.from({ length: 1000 }, (_, index) =>
        makeDoc({
          id: `E-${String(index + 1).padStart(4, '0')}`,
          title: `証拠資料_${index + 1}`,
          bodyText: '共通キーワードを含む証跡本文',
        }),
      );
      const built = vaultSearchIndexEngine.buildSearchIndex('case_a', 'real-name', docs);
      expect(built.ok).toBe(true);
      if (!built.ok) {
        return;
      }

      // Act
      const first = vaultSearchIndexEngine.querySearchIndex(built.value, {
        query: '共通キーワード',
        limit: 50,
      });
      const second = vaultSearchIndexEngine.querySearchIndex(built.value, {
        query: '共通キーワード',
        limit: 50,
      });

      // Assert
      expect(first.ok).toBe(true);
      expect(second.ok).toBe(true);
      if (first.ok && second.ok) {
        expect(first.value).toHaveLength(50);
        expect(first.value).toEqual(second.value);
      }
    });

    it.each([
      ['evidence', '  E-001  ', 'evidence', 'originals', 'E-001'],
      ['document', 'DOC-001', 'evidence', 'documents', 'DOC-001'],
      ['message', 'MSG-20260401-0001', 'evidence', 'chats', 'MSG-20260401-0001'],
      ['event', 'EVT-20260401-0001', 'timeline', 'timeline', 'EVT-20260401-0001'],
      ['deadline', 'DDL-20260501-001', 'timeline', 'deadlines', 'DDL-20260501-001'],
      ['actor', 'ACT-001', 'timeline', 'actors', 'ACT-001'],
      ['claim', 'CLM-001', 'graph', 'claims', 'CLM-001'],
      ['agreement', 'AGR-001', 'payments', 'agreements', 'AGR-001'],
      ['transaction', 'TX-20260401-0001', 'payments', 'transactions', 'TX-20260401-0001'],
      ['law', 'LAW-001', 'ai-law', 'laws', 'LAW-001'],
    ] as const)(
      '[Confirmation] Wave5 D06-C04: resolveFocusRoute は %s を %s/%s へ写像し前後空白をトリムする',
      (entityKind, rawId, expectedSection, expectedSubTab, expectedId) => {
        // Act
        const result = vaultSearchIndexEngine.resolveFocusRoute({
          id: rawId,
          entityKind,
        });

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toEqual({
            section: expectedSection,
            subTab: expectedSubTab,
            entityKind,
            entityId: expectedId,
          });
        }
      },
    );

    it('[Confirmation] Wave5 D06-C05: AGR/CLM/DDL を含む全 10 種エンティティ混在インデックスで横断検索・ID完全一致が機能する', () => {
      // Arrange
      const allKindDocs: readonly SearchableDocument[] = [
        makeDoc({ id: 'E-001', entityKind: 'evidence', title: '原本契約', bodyText: '横断語' }),
        makeDoc({ id: 'DOC-001', entityKind: 'document', title: '作成書面', bodyText: '横断語' }),
        makeDoc({
          id: 'MSG-20260401-0001',
          entityKind: 'message',
          title: '連絡履歴',
          bodyText: '横断語',
        }),
        makeDoc({
          id: 'AGR-001',
          entityKind: 'agreement',
          title: '業務委託基本契約',
          bodyText: '横断語',
        }),
        makeDoc({
          id: 'TX-20260401-0001',
          entityKind: 'transaction',
          title: '振込入出金',
          bodyText: '横断語',
        }),
        makeDoc({
          id: 'EVT-20260401-0001',
          entityKind: 'event',
          title: '催告送付出来事',
          bodyText: '横断語',
        }),
        makeDoc({ id: 'CLM-001', entityKind: 'claim', title: '未払報酬主張', bodyText: '横断語' }),
        makeDoc({ id: 'ACT-001', entityKind: 'actor', title: '相手方担当者', bodyText: '横断語' }),
        makeDoc({ id: 'LAW-001', entityKind: 'law', title: '民法415条', bodyText: '横断語' }),
        makeDoc({
          id: 'DDL-20260501-001',
          entityKind: 'deadline',
          title: '消滅時効期限',
          bodyText: '横断語',
        }),
      ];
      const built = vaultSearchIndexEngine.buildSearchIndex('case_a', 'real-name', allKindDocs);
      expect(built.ok).toBe(true);
      if (!built.ok) return;

      // Act
      const keywordHits = vaultSearchIndexEngine.querySearchIndex(built.value, { query: '横断語' });
      const exactAgr = vaultSearchIndexEngine.querySearchIndex(built.value, { query: 'agr-001' });
      const exactClm = vaultSearchIndexEngine.querySearchIndex(built.value, { query: 'CLM-001' });
      const exactDdl = vaultSearchIndexEngine.querySearchIndex(built.value, {
        query: 'DDL-20260501-001',
      });

      // Assert
      expect(keywordHits.ok && exactAgr.ok && exactClm.ok && exactDdl.ok).toBe(true);
      if (keywordHits.ok && exactAgr.ok && exactClm.ok && exactDdl.ok) {
        expect(keywordHits.value).toHaveLength(10);
        expect(exactAgr.value[0]?.id).toBe('AGR-001');
        expect(exactAgr.value[0]?.matchedExactId).toBe(true);
        expect(exactClm.value[0]?.id).toBe('CLM-001');
        expect(exactClm.value[0]?.matchedExactId).toBe(true);
        expect(exactDdl.value[0]?.id).toBe('DDL-20260501-001');
        expect(exactDdl.value[0]?.matchedExactId).toBe(true);
      }
    });

    it.each([
      ['空 id', { id: '', entityKind: 'evidence' as const }],
      ['空白のみ id', { id: '   ', entityKind: 'claim' as const }],
      [
        '未知 entityKind',
        { id: 'X-001', entityKind: 'unknown-kind' as unknown as SearchableDocument['entityKind'] },
      ],
    ])(
      '[Falsification #1/#3] Wave5 D06-F05: resolveFocusRoute は不正入力 (%s) を INVALID_INPUT で拒否する',
      (_label, input) => {
        // Act
        const result = vaultSearchIndexEngine.resolveFocusRoute(input);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );
  });

  describe('[v1.9] REQ-151 context 種別の横断検索とフォーカス遷移', () => {
    it('[Confirmation] D06-C05: kind=context が検索ヒットし resolveFocusRoute が timeline/contexts を返す', () => {
      const idx = vaultSearchIndexEngine.buildSearchIndex('case_a', 'real-name', [
        makeDoc({
          id: 'CTX-001',
          entityKind: 'context',
          title: '築30年木造物件',
          bodyText: '配管老朽化が背景事情。',
        }),
      ]);
      expect(idx.ok).toBe(true);
      if (!idx.ok) return;

      const hits = vaultSearchIndexEngine.querySearchIndex(idx.value, { query: '老朽化' });
      expect(hits.ok).toBe(true);
      if (!hits.ok) return;
      expect(hits.value[0]?.id).toBe('CTX-001');

      const route = vaultSearchIndexEngine.resolveFocusRoute({
        id: 'CTX-001',
        entityKind: 'context',
      });
      expect(route).toEqual({
        ok: true,
        value: {
          section: 'timeline',
          subTab: 'contexts',
          entityKind: 'context',
          entityId: 'CTX-001',
        },
      });
    });

    it('[Falsification] D06-F05: 未知 kind または空 id は INVALID_INPUT を返す', () => {
      const badKind = vaultSearchIndexEngine.resolveFocusRoute({
        id: 'X-001',
        entityKind: 'unknown-kind' as never,
      });
      expect(badKind.ok).toBe(false);
      if (!badKind.ok) expect(badKind.error.code).toBe('INVALID_INPUT');

      const emptyId = vaultSearchIndexEngine.resolveFocusRoute({
        id: '   ',
        entityKind: 'context',
      });
      expect(emptyId.ok).toBe(false);
      if (!emptyId.ok) expect(emptyId.error.code).toBe('INVALID_INPUT');
    });
  });
});
