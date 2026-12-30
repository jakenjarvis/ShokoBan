/**
 * Phase 4 (Red) テスト: D-18 OrgAndRelationChartEngine
 * SSOT: docs/interfaces/D18-org-and-relation-chart-engine.md
 * テスト設計: docs/test-designs/batch3-finance-timeline-graph-privacy.md (D18-C01..C03, D18-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import type { EntityKind } from '../../common/contracts';
import { orgAndRelationChartEngine } from '../orgAndRelationChartEngine';
import type { ActorNodeRecord, ActorRelationRecord } from '../orgAndRelationChartEngine.contract';

const VALID_ACTORS: readonly ActorNodeRecord[] = [
  {
    actorId: 'ACT-001',
    kind: 'organization',
    displayName: '相手方株式会社',
    parentOrgActorId: null,
  },
  { actorId: 'ACT-002', kind: 'organization', displayName: '管理部', parentOrgActorId: 'ACT-001' },
  {
    actorId: 'ACT-003',
    kind: 'person',
    displayName: '担当者A',
    roleTitle: '部長',
    parentOrgActorId: 'ACT-002',
  },
];

const VALID_RELATIONS: readonly ActorRelationRecord[] = [
  {
    relationId: 'REL-001',
    fromActorId: 'ACT-003',
    toActorId: 'ACT-001',
    relationType: '業務責任者',
    validFromYmd: '2024-04-01',
    validToYmd: '2026-03-31',
    basisEntityIds: ['E-001'],
  },
];

describe('D-18: OrgAndRelationChartEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D18-C01: auditOrgAndRelations は正常 3 階層組織と根拠付関係線で異常 0 件を返す', () => {
      // Act
      const result = orgAndRelationChartEngine.auditOrgAndRelations(VALID_ACTORS, VALID_RELATIONS);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.cyclicOrgActorIds).toEqual([]);
        expect(result.value.unsubstantiatedRelationIds).toEqual([]);
        expect(result.value.invalidPeriodRelationIds).toEqual([]);
      }
    });

    it('[Confirmation] D18-C02: generateChartExports は org-hierarchy / actor-network 両モードで決定論的 Mermaid と関係表を生成する', () => {
      // Act
      const orgExport = orgAndRelationChartEngine.generateChartExports(
        'org-hierarchy',
        VALID_ACTORS,
        VALID_RELATIONS,
      );
      const netExport = orgAndRelationChartEngine.generateChartExports(
        'actor-network',
        VALID_ACTORS,
        VALID_RELATIONS,
      );

      // Assert
      expect(orgExport.ok && netExport.ok).toBe(true);
      if (orgExport.ok && netExport.ok) {
        expect(orgExport.value.mermaidCode).toContain('graph');
        expect(orgExport.value.mermaidCode).toContain('ACT-001');
        expect(netExport.value.mermaidCode).toContain('REL-001');
        expect(netExport.value.markdownRelationTable).toContain('業務責任者');
      }
    });

    it('[Confirmation] D18-C03: aggregateActorDossier は指定人物の所属・関係線・種別別件数を集約返却する', () => {
      // Arrange
      const linked: Record<EntityKind, readonly string[]> = {
        evidence: ['E-001', 'E-002'],
        document: ['DOC-001'],
        message: ['MSG-20260401-0001'],
        agreement: [],
        transaction: ['TX-20260401-0001'],
        event: [],
        context: [],
        claim: [],
        actor: [],
        law: [],
        deadline: [],
      };

      // Act
      const result = orgAndRelationChartEngine.aggregateActorDossier(
        'ACT-003',
        VALID_ACTORS,
        VALID_RELATIONS,
        linked,
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.actor.actorId).toBe('ACT-003');
        expect(result.value.relatedRelations).toHaveLength(1);
        expect(result.value.linkedCounts.evidence).toBe(2);
        expect(result.value.linkedCounts.document).toBe(1);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・循環親子・根拠欠落・Mermaid注入・未知アクター', () => {
    it('[Falsification #7] D18-F01: 親子循環(A->B->C->A)・自己親・根拠空配列・期間逆転をすべて検出する', () => {
      // Arrange
      const cyclicActors: readonly ActorNodeRecord[] = [
        {
          actorId: 'ACT-001',
          kind: 'organization',
          displayName: 'A社',
          parentOrgActorId: 'ACT-003',
        },
        {
          actorId: 'ACT-002',
          kind: 'organization',
          displayName: 'B社',
          parentOrgActorId: 'ACT-001',
        },
        {
          actorId: 'ACT-003',
          kind: 'organization',
          displayName: 'C社',
          parentOrgActorId: 'ACT-002',
        },
        {
          actorId: 'ACT-004',
          kind: 'organization',
          displayName: '自己循環社',
          parentOrgActorId: 'ACT-004',
        },
      ];
      const badRelations: readonly ActorRelationRecord[] = [
        {
          relationId: 'REL-UNSUB',
          fromActorId: 'ACT-001',
          toActorId: 'ACT-002',
          relationType: '関連会社',
          basisEntityIds: [],
        },
        {
          relationId: 'REL-BADPERIOD',
          fromActorId: 'ACT-002',
          toActorId: 'ACT-003',
          relationType: '委託',
          validFromYmd: '2026-05-01',
          validToYmd: '2026-04-01',
          basisEntityIds: ['E-001'],
        },
      ];

      // Act
      const result = orgAndRelationChartEngine.auditOrgAndRelations(cyclicActors, badRelations);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.cyclicOrgActorIds).toEqual(
          expect.arrayContaining(['ACT-001', 'ACT-002', 'ACT-003', 'ACT-004']),
        );
        expect(result.value.unsubstantiatedRelationIds).toContain('REL-UNSUB');
        expect(result.value.invalidPeriodRelationIds).toContain('REL-BADPERIOD');
        expect(result.value.warnings.length).toBeGreaterThan(0);
      }
    });

    it('[Falsification #11] D18-F02: displayName 内の Mermaid 構文破壊文字や <script> を安全エスケープする', () => {
      // Arrange
      const dangerousActors: readonly ActorNodeRecord[] = [
        {
          actorId: 'ACT-001',
          kind: 'person',
          displayName: '攻撃者"]; --> <script>alert(1)</script>',
          parentOrgActorId: null,
        },
      ];

      // Act
      const result = orgAndRelationChartEngine.generateChartExports(
        'actor-network',
        dangerousActors,
        [],
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.mermaidCode).not.toContain('<script>');
        expect(result.value.mermaidCode).not.toContain('"]; -->');
      }
    });

    it('[Falsification #1/#7] D18-F03: 空 displayName・自己関係線は INVALID_INPUT、未知 actorId は NOT_FOUND を返す', () => {
      // Act
      const emptyName = orgAndRelationChartEngine.auditOrgAndRelations(
        [{ actorId: 'ACT-001', kind: 'person', displayName: '  ' }],
        [],
      );
      const selfRel = orgAndRelationChartEngine.auditOrgAndRelations(VALID_ACTORS, [
        {
          relationId: 'REL-SELF',
          fromActorId: 'ACT-001',
          toActorId: 'ACT-001',
          relationType: '自己参照',
          basisEntityIds: ['E-001'],
        },
      ]);
      const missingDossier = orgAndRelationChartEngine.aggregateActorDossier(
        'ACT-999',
        VALID_ACTORS,
        VALID_RELATIONS,
        {
          evidence: [],
          document: [],
          message: [],
          agreement: [],
          transaction: [],
          event: [],
          context: [],
          claim: [],
          actor: [],
          law: [],
          deadline: [],
        },
      );

      // Assert
      expect(emptyName.ok).toBe(false);
      if (!emptyName.ok) expect(emptyName.error.code).toBe('INVALID_INPUT');

      expect(selfRel.ok).toBe(false);
      if (!selfRel.ok) expect(selfRel.error.code).toBe('INVALID_INPUT');

      expect(missingDossier.ok).toBe(false);
      if (!missingDossier.ok) expect(missingDossier.error.code).toBe('NOT_FOUND');
    });

    it('[Confirmation] D18-C04: generateChartSvgMarkup は org-hierarchy / actor-network 両モードで決定論的単体 SVG（要裏付け破線含む）を生成する', () => {
      // Arrange
      const actors: readonly ActorNodeRecord[] = [
        {
          actorId: 'ACT-001',
          kind: 'organization',
          displayName: '株式会社甲',
          parentOrgActorId: null,
        },
        {
          actorId: 'ACT-002',
          kind: 'person',
          displayName: '山田太郎',
          roleTitle: '代表取締役',
          parentOrgActorId: 'ACT-001',
        },
        {
          actorId: 'ACT-003',
          kind: 'person',
          displayName: '佐藤花子',
          parentOrgActorId: null,
        },
      ];
      const relations: readonly ActorRelationRecord[] = [
        {
          relationId: 'REL-002',
          fromActorId: 'ACT-002',
          toActorId: 'ACT-003',
          relationType: '業務委託',
          validFromYmd: '2026-01-01',
          validToYmd: '2026-12-31',
          basisEntityIds: ['E-001'],
        },
        {
          relationId: 'REL-001',
          fromActorId: 'ACT-001',
          toActorId: 'ACT-003',
          relationType: '交渉窓口',
          basisEntityIds: [],
        },
      ];

      // Act
      const orgSvg = orgAndRelationChartEngine.generateChartSvgMarkup(
        'org-hierarchy',
        actors,
        relations,
      );
      const netSvg = orgAndRelationChartEngine.generateChartSvgMarkup(
        'actor-network',
        actors,
        relations,
      );

      // Assert
      expect(orgSvg.ok && netSvg.ok).toBe(true);
      if (orgSvg.ok && netSvg.ok) {
        expect(orgSvg.value.svgMarkup).toContain('xmlns="http://www.w3.org/2000/svg"');
        expect(orgSvg.value.widthPx).toBeGreaterThanOrEqual(760);
        expect(orgSvg.value.heightPx).toBeGreaterThanOrEqual(320);
        expect(orgSvg.value.svgMarkup).toContain('株式会社甲');
        expect(orgSvg.value.svgMarkup).toContain('山田太郎');
        expect(orgSvg.value.svgMarkup).toContain('<line ');

        expect(netSvg.value.svgMarkup).toContain('xmlns="http://www.w3.org/2000/svg"');
        expect(netSvg.value.svgMarkup).toContain('stroke-dasharray="5,4"');
        expect(netSvg.value.svgMarkup).toContain('[要裏付け]');
        expect(netSvg.value.svgMarkup).toContain('[E-001]');
        expect(netSvg.value.svgMarkup).toContain('2026-01-01〜2026-12-31');
        expect(netSvg.value.svgMarkup.indexOf('交渉窓口')).toBeLessThan(
          netSvg.value.svgMarkup.indexOf('業務委託'),
        );
      }
    });

    it('[Confirmation] D18-C05: generateChartSvgMarkup は親子循環および未存在端点関係線を含む入力でも無限再帰・例外なく決定論 SVG を返す', () => {
      // Arrange
      const cyclicActors: readonly ActorNodeRecord[] = [
        {
          actorId: 'ACT-001',
          kind: 'organization',
          displayName: '循環組織A',
          parentOrgActorId: 'ACT-002',
        },
        {
          actorId: 'ACT-002',
          kind: 'organization',
          displayName: '循環組織B',
          parentOrgActorId: 'ACT-001',
        },
      ];
      const danglingRelations: readonly ActorRelationRecord[] = [
        {
          relationId: 'REL-999',
          fromActorId: 'ACT-001',
          toActorId: 'ACT-MISSING',
          relationType: '未存在参照',
          basisEntityIds: ['E-001'],
        },
      ];

      // Act
      const orgRes = orgAndRelationChartEngine.generateChartSvgMarkup(
        'org-hierarchy',
        cyclicActors,
        danglingRelations,
      );
      const netRes = orgAndRelationChartEngine.generateChartSvgMarkup(
        'actor-network',
        cyclicActors,
        danglingRelations,
      );

      // Assert
      expect(orgRes.ok && netRes.ok).toBe(true);
      if (orgRes.ok && netRes.ok) {
        expect(orgRes.value.svgMarkup).toContain('循環組織A');
        expect(orgRes.value.svgMarkup).toContain('循環組織B');
        expect(netRes.value.svgMarkup).not.toContain('未存在参照');
      }
    });

    it.each([
      ['空 actors', [], []],
      [
        '重複 actorId',
        [
          { actorId: 'ACT-001', kind: 'person' as const, displayName: '重複1' },
          { actorId: 'ACT-001', kind: 'person' as const, displayName: '重複2' },
        ],
        [],
      ],
      [
        '空白 displayName',
        [{ actorId: 'ACT-001', kind: 'person' as const, displayName: '  ' }],
        [],
      ],
      [
        '自己関係線',
        [{ actorId: 'ACT-001', kind: 'person' as const, displayName: '山田' }],
        [
          {
            relationId: 'REL-1',
            fromActorId: 'ACT-001',
            toActorId: 'ACT-001',
            relationType: '自己',
            basisEntityIds: [],
          },
        ],
      ],
    ])(
      '[Falsification #1/#4] D18-F03-SVG: generateChartSvgMarkup は不正入力 (%s) を INVALID_INPUT で拒否する',
      (_label, actors, relations) => {
        // Act
        const result = orgAndRelationChartEngine.generateChartSvgMarkup(
          'actor-network',
          actors,
          relations,
        );

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #11] D18-F04: generateChartSvgMarkup は <script> や属性注入文字を完全 XML エスケープする', () => {
      // Arrange
      const xssActors: readonly ActorNodeRecord[] = [
        {
          actorId: 'ACT-001',
          kind: 'person',
          displayName: '<script>alert(1)</script>',
          roleTitle: '" onload="evil()',
        },
        {
          actorId: 'ACT-002',
          kind: 'person',
          displayName: "A & B 'test'",
        },
      ];
      const xssRelations: readonly ActorRelationRecord[] = [
        {
          relationId: 'REL-XSS',
          fromActorId: 'ACT-001',
          toActorId: 'ACT-002',
          relationType: '<img src=x onerror=alert(1)>',
          basisEntityIds: ['E-001&"<>'],
        },
      ];

      // Act
      const result = orgAndRelationChartEngine.generateChartSvgMarkup(
        'actor-network',
        xssActors,
        xssRelations,
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.svgMarkup).not.toContain('<script');
        expect(result.value.svgMarkup).not.toContain('<img');
        expect(result.value.svgMarkup).not.toContain('" onload="');
        expect(result.value.svgMarkup).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(result.value.svgMarkup).toContain('&amp;');
      }
    });

    it('[Confirmation] Wave5 D18-C06: computeChartLayout(org-hierarchy) は階層深さ別トップダウン行配置・同階層actorId昇順・orgエッジを生成する', () => {
      // Arrange
      const actors: readonly ActorNodeRecord[] = [
        {
          actorId: 'ACT-004',
          kind: 'person',
          displayName: '担当者Z',
          roleTitle: '課長',
          parentOrgActorId: 'ACT-002',
        },
        {
          actorId: 'ACT-003',
          kind: 'organization',
          displayName: '営業部',
          parentOrgActorId: 'ACT-001',
        },
        {
          actorId: 'ACT-002',
          kind: 'organization',
          displayName: '管理部',
          parentOrgActorId: 'ACT-001',
        },
        {
          actorId: 'ACT-001',
          kind: 'organization',
          displayName: '本社',
          parentOrgActorId: null,
        },
      ];

      // Act
      const res = orgAndRelationChartEngine.computeChartLayout('org-hierarchy', actors, []);

      // Assert
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.mode).toBe('org-hierarchy');
      expect(res.value.widthPx).toBeGreaterThanOrEqual(760);
      expect(res.value.heightPx).toBeGreaterThanOrEqual(320);
      expect(Number.isInteger(res.value.widthPx)).toBe(true);
      expect(Number.isInteger(res.value.heightPx)).toBe(true);

      const byId = new Map(res.value.nodes.map((n) => [n.actorId, n]));
      expect(byId.get('ACT-001')?.depth).toBe(0);
      expect(byId.get('ACT-002')?.depth).toBe(1);
      expect(byId.get('ACT-003')?.depth).toBe(1);
      expect(byId.get('ACT-004')?.depth).toBe(2);
      expect(byId.get('ACT-002')?.column).toBe(0);
      expect(byId.get('ACT-003')?.column).toBe(1);
      expect(byId.get('ACT-001')!.y).toBeLessThan(byId.get('ACT-002')!.y);
      expect(byId.get('ACT-002')!.y).toBeLessThan(byId.get('ACT-004')!.y);
      expect(res.value.edges.map((e) => e.edgeId)).toEqual([
        'org:ACT-001->ACT-002',
        'org:ACT-001->ACT-003',
        'org:ACT-002->ACT-004',
      ]);
      expect(
        res.value.edges.every((e) => e.label === '所属' && e.isSubstantiated && !e.isDashed),
      ).toBe(true);
    });

    it('[Confirmation] Wave5 D18-C07: computeChartLayout(actor-network) は階層型と異なる円周座標系・要裏付け破線・3パターン＋省略 periodLabel を返す', () => {
      // Arrange
      const actors: readonly ActorNodeRecord[] = [
        { actorId: 'ACT-001', kind: 'organization', displayName: '甲社', parentOrgActorId: null },
        { actorId: 'ACT-002', kind: 'person', displayName: '乙氏', parentOrgActorId: 'ACT-001' },
        { actorId: 'ACT-003', kind: 'person', displayName: '丙氏', parentOrgActorId: 'ACT-002' },
        { actorId: 'ACT-004', kind: 'person', displayName: '丁氏', parentOrgActorId: 'ACT-001' },
      ];
      const relations: readonly ActorRelationRecord[] = [
        {
          relationId: 'REL-004',
          fromActorId: 'ACT-004',
          toActorId: 'ACT-001',
          relationType: '期間なし',
          basisEntityIds: [],
        },
        {
          relationId: 'REL-003',
          fromActorId: 'ACT-003',
          toActorId: 'ACT-004',
          relationType: '終了のみ',
          validToYmd: '2026-03-31',
          basisEntityIds: ['E-002'],
        },
        {
          relationId: 'REL-002',
          fromActorId: 'ACT-002',
          toActorId: 'ACT-003',
          relationType: '開始のみ',
          validFromYmd: '2025-04-01',
          basisEntityIds: ['E-001'],
        },
        {
          relationId: 'REL-001',
          fromActorId: 'ACT-001',
          toActorId: 'ACT-002',
          relationType: '両端あり',
          validFromYmd: '2024-04-01',
          validToYmd: '2025-03-31',
          basisEntityIds: ['E-001'],
        },
      ];

      // Act
      const orgRes = orgAndRelationChartEngine.computeChartLayout(
        'org-hierarchy',
        actors,
        relations,
      );
      const netRes = orgAndRelationChartEngine.computeChartLayout(
        'actor-network',
        actors,
        relations,
      );

      // Assert
      expect(orgRes.ok && netRes.ok).toBe(true);
      if (!orgRes.ok || !netRes.ok) return;
      expect(netRes.value.nodes.every((n) => n.depth === 0)).toBe(true);
      expect(netRes.value.nodes.map((n) => n.actorId)).toEqual([
        'ACT-001',
        'ACT-002',
        'ACT-003',
        'ACT-004',
      ]);
      // 階層型とネットワーク型で座標系が明確に異なる
      expect(netRes.value.nodes.map((n) => `${n.x},${n.y}`)).not.toEqual(
        orgRes.value.nodes.map((n) => `${n.x},${n.y}`),
      );

      expect(netRes.value.edges.map((e) => e.edgeId)).toEqual([
        'REL-001',
        'REL-002',
        'REL-003',
        'REL-004',
      ]);
      expect(netRes.value.edges[0]?.periodLabel).toBe('2024-04-01〜2025-03-31');
      expect(netRes.value.edges[1]?.periodLabel).toBe('2025-04-01〜');
      expect(netRes.value.edges[2]?.periodLabel).toBe('〜2026-03-31');
      expect(netRes.value.edges[3]?.periodLabel).toBeUndefined();
      expect(netRes.value.edges[3]?.isSubstantiated).toBe(false);
      expect(netRes.value.edges[3]?.isDashed).toBe(true);
    });

    it('[Confirmation] Wave5 D18-C08: computeChartLayout(org-hierarchy) は存在しない親・自己親・2ノード循環を安全に depth=0 へフォールバックする', () => {
      // Arrange
      const actors: readonly ActorNodeRecord[] = [
        {
          actorId: 'ACT-001',
          kind: 'organization',
          displayName: '循環A',
          parentOrgActorId: 'ACT-002',
        },
        {
          actorId: 'ACT-002',
          kind: 'organization',
          displayName: '循環B',
          parentOrgActorId: 'ACT-001',
        },
        {
          actorId: 'ACT-003',
          kind: 'organization',
          displayName: '自己親',
          parentOrgActorId: 'ACT-003',
        },
        {
          actorId: 'ACT-004',
          kind: 'person',
          displayName: '孤立親参照',
          parentOrgActorId: 'ACT-999',
        },
      ];

      // Act
      const res = orgAndRelationChartEngine.computeChartLayout('org-hierarchy', actors, []);

      // Assert
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value.nodes.every((n) => n.depth === 0)).toBe(true);
      expect(
        res.value.edges.some((e) => e.fromActorId === 'ACT-003' && e.toActorId === 'ACT-003'),
      ).toBe(false);
      expect(res.value.edges.some((e) => e.fromActorId === 'ACT-999')).toBe(false);
    });

    it.each([
      ['空 actors', 'org-hierarchy', [], []],
      [
        '重複 actorId',
        'org-hierarchy',
        [
          { actorId: 'ACT-001', kind: 'person' as const, displayName: 'A' },
          { actorId: 'ACT-001', kind: 'person' as const, displayName: 'B' },
        ],
        [],
      ],
      [
        '空白 displayName',
        'actor-network',
        [{ actorId: 'ACT-001', kind: 'person' as const, displayName: '  ' }],
        [],
      ],
      [
        '自己関係線',
        'actor-network',
        [{ actorId: 'ACT-001', kind: 'person' as const, displayName: 'A' }],
        [
          {
            relationId: 'REL-1',
            fromActorId: 'ACT-001',
            toActorId: 'ACT-001',
            relationType: '自己',
            basisEntityIds: [],
          },
        ],
      ],
      [
        '未知 mode',
        'radial-invalid' as 'org-hierarchy',
        [{ actorId: 'ACT-001', kind: 'person' as const, displayName: 'A' }],
        [],
      ],
    ] as const)(
      '[Falsification #1/#3/#4] Wave5 D18-F05: computeChartLayout は不正入力 (%s) を INVALID_INPUT で拒否する',
      (_label, mode, actors, relations) => {
        // Act
        const res = orgAndRelationChartEngine.computeChartLayout(mode, actors, relations);

        // Assert
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #1/#2] Wave5 D18-F06: computeChartLayout は未存在端点関係線を除外し、12ノード配置でも全ノードをキャンバス境界内に内包する', () => {
      // Arrange
      const manyActors: ActorNodeRecord[] = Array.from({ length: 12 }, (_, idx) => ({
        actorId: `ACT-${String(idx + 1).padStart(3, '0')}`,
        kind: idx === 0 ? 'organization' : 'person',
        displayName: `人物${idx + 1}`,
        parentOrgActorId: idx === 0 ? null : idx <= 4 ? 'ACT-001' : 'ACT-002',
      }));
      const relations: readonly ActorRelationRecord[] = [
        {
          relationId: 'REL-DANGLING',
          fromActorId: 'ACT-001',
          toActorId: 'ACT-MISSING',
          relationType: '不正端点',
          basisEntityIds: ['E-001'],
        },
      ];

      // Act
      const orgRes = orgAndRelationChartEngine.computeChartLayout(
        'org-hierarchy',
        manyActors,
        relations,
      );
      const netRes = orgAndRelationChartEngine.computeChartLayout(
        'actor-network',
        manyActors,
        relations,
      );

      // Assert
      expect(orgRes.ok && netRes.ok).toBe(true);
      if (!orgRes.ok || !netRes.ok) return;
      expect(netRes.value.edges).toHaveLength(0);
      for (const layout of [orgRes.value, netRes.value]) {
        expect(layout.widthPx).toBeGreaterThanOrEqual(760);
        expect(layout.heightPx).toBeGreaterThanOrEqual(320);
        for (const node of layout.nodes) {
          expect(node.x).toBeGreaterThanOrEqual(0);
          expect(node.y).toBeGreaterThanOrEqual(0);
          expect(node.x + node.width).toBeLessThanOrEqual(layout.widthPx);
          expect(node.y + node.height).toBeLessThanOrEqual(layout.heightPx);
        }
      }
    });
  });
});
