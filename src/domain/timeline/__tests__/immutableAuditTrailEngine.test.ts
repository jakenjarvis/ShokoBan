/**
 * Phase 4 (Red) テスト: D-15 ImmutableAuditTrailEngine
 * SSOT: docs/interfaces/D15-immutable-audit-trail-engine.md
 * テスト設計: docs/test-designs/batch3-finance-timeline-graph-privacy.md (D15-C01..C02, D15-F01..F02)
 */
import { describe, expect, it } from 'vitest';
import { immutableAuditTrailEngine } from '../immutableAuditTrailEngine';
import type { ImmutableAuditEntry } from '../immutableAuditTrailEngine.contract';

describe('D-15: ImmutableAuditTrailEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D15-C01: createInitialEntry と appendAuditEntry はハッシュ連鎖・非破壊追記・差分抽出を維持する', () => {
      // Arrange
      const initRes = immutableAuditTrailEngine.createInitialEntry({
        initialFields: { title: '電話での返金約束', note: '15時頃に受電' },
        createdAtIso: '2026-04-01T06:00:00.000Z',
      });
      expect(initRes.ok).toBe(true);
      if (!initRes.ok) return;

      const trailV1: readonly ImmutableAuditEntry[] = [initRes.value];

      // Act
      const v2Res = immutableAuditTrailEngine.appendAuditEntry({
        existingTrail: trailV1,
        action: 'append-note',
        beforeFields: { title: '電話での返金約束', note: '15時頃に受電' },
        afterFields: { title: '電話での返金約束', note: '15時頃に受電（録音E-001あり）' },
        editedAtIso: '2026-04-02T06:00:00.000Z',
        reason: '録音ID追記',
      });
      expect(v2Res.ok).toBe(true);
      if (!v2Res.ok) return;

      const v3Res = immutableAuditTrailEngine.appendAuditEntry({
        existingTrail: v2Res.value,
        action: 'edit-fact',
        beforeFields: { title: '電話での返金約束', note: '15時頃に受電（録音E-001あり）' },
        afterFields: { title: '電話での全額返金約束', note: '15時頃に受電（録音E-001あり）' },
        editedAtIso: '2026-04-03T06:00:00.000Z',
        reason: '録音文字起こし確認に基づく表現精緻化',
      });

      // Assert
      expect(trailV1).toHaveLength(1);
      expect(v3Res.ok).toBe(true);
      if (v3Res.ok) {
        expect(v3Res.value).toHaveLength(3);
        expect(v3Res.value[0]?.revision).toBe(1);
        expect(v3Res.value[0]?.prevEntryHashSha256).toBeNull();
        expect(v3Res.value[1]?.revision).toBe(2);
        expect(v3Res.value[1]?.prevEntryHashSha256).toBe(v3Res.value[0]?.entryHashSha256);
        expect(v3Res.value[2]?.revision).toBe(3);
        expect(v3Res.value[2]?.prevEntryHashSha256).toBe(v3Res.value[1]?.entryHashSha256);
        expect(v3Res.value[2]?.diffs).toHaveLength(1);
        expect(v3Res.value[2]?.diffs[0]?.field).toBe('title');
      }
    });

    it('[Confirmation] D15-C02: verifyTrailIntegrity と formatSummaryForBrief は正常 3 版履歴の完全性とサマリを生成する', () => {
      // Arrange
      const initRes = immutableAuditTrailEngine.createInitialEntry({
        initialFields: { summary: '初版記述' },
        createdAtIso: '2026-04-01T00:00:00.000Z',
      });
      expect(initRes.ok).toBe(true);
      if (!initRes.ok) return;

      const v2 = immutableAuditTrailEngine.appendAuditEntry({
        existingTrail: [initRes.value],
        action: 'append-note',
        beforeFields: { summary: '初版記述' },
        afterFields: { summary: '初版記述＋補足' },
        editedAtIso: '2026-04-02T00:00:00.000Z',
        reason: '補足追加',
      });
      expect(v2.ok).toBe(true);
      if (!v2.ok) return;

      const v3 = immutableAuditTrailEngine.appendAuditEntry({
        existingTrail: v2.value,
        action: 'edit-fact',
        beforeFields: { summary: '初版記述＋補足' },
        afterFields: { summary: '改訂後記述' },
        editedAtIso: '2026-04-03T00:00:00.000Z',
        reason: '領収書照合による修正',
      });
      expect(v3.ok).toBe(true);
      if (!v3.ok) return;

      // Act
      const verified = immutableAuditTrailEngine.verifyTrailIntegrity(v3.value);
      const summary = immutableAuditTrailEngine.formatSummaryForBrief(v3.value);

      // Assert
      expect(verified.ok && summary.ok).toBe(true);
      if (verified.ok && summary.ok) {
        expect(verified.value.valid).toBe(true);
        expect(verified.value.brokenAtRevision).toBeNull();
        expect(summary.value).toContain('領収書照合による修正');
      }
    });
  });

  describe('[Falsification] 破壊的テスト・空白理由・無変更追記・改ざん検知・時系列逆転', () => {
    it('[Falsification #1] D15-F01: edit-fact の空理由・無変更差分・不正ISO時刻は INVALID_INPUT を返す', () => {
      // Arrange
      const initRes = immutableAuditTrailEngine.createInitialEntry({
        initialFields: { summary: '原本' },
        createdAtIso: '2026-04-01T00:00:00.000Z',
      });
      expect(initRes.ok).toBe(true);
      if (!initRes.ok) return;

      // Act
      const emptyReason = immutableAuditTrailEngine.appendAuditEntry({
        existingTrail: [initRes.value],
        action: 'edit-fact',
        beforeFields: { summary: '原本' },
        afterFields: { summary: '変更後' },
        editedAtIso: '2026-04-02T00:00:00.000Z',
        reason: '   ',
      });
      const noDiff = immutableAuditTrailEngine.appendAuditEntry({
        existingTrail: [initRes.value],
        action: 'edit-fact',
        beforeFields: { summary: '原本' },
        afterFields: { summary: '原本' },
        editedAtIso: '2026-04-02T00:00:00.000Z',
        reason: '変更なし試行',
      });
      const badIso = immutableAuditTrailEngine.createInitialEntry({
        initialFields: { summary: '原本' },
        createdAtIso: 'not-an-iso',
      });

      // Assert
      for (const failure of [emptyReason, noDiff, badIso]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Falsification #7/#11] D15-F02: 中間エントリ改ざんを brokenAtRevision=2 で検知し、時系列逆転追記は INVARIANT_VIOLATION を返す', () => {
      // Arrange
      const initRes = immutableAuditTrailEngine.createInitialEntry({
        initialFields: { text: 'v1' },
        createdAtIso: '2026-04-01T00:00:00.000Z',
      });
      expect(initRes.ok).toBe(true);
      if (!initRes.ok) return;

      const v2Res = immutableAuditTrailEngine.appendAuditEntry({
        existingTrail: [initRes.value],
        action: 'edit-fact',
        beforeFields: { text: 'v1' },
        afterFields: { text: 'v2' },
        editedAtIso: '2026-04-02T00:00:00.000Z',
        reason: '改訂2',
      });
      expect(v2Res.ok).toBe(true);
      if (!v2Res.ok) return;

      const tamperedTrail: ImmutableAuditEntry[] = v2Res.value.map((entry: ImmutableAuditEntry) =>
        entry.revision === 2
          ? {
              ...entry,
              diffs: [{ field: 'text', beforeValue: 'v1', afterValue: 'v2_tampered' }],
            }
          : entry,
      );

      // Act
      const verifyTampered = immutableAuditTrailEngine.verifyTrailIntegrity(tamperedTrail);
      const timeReversal = immutableAuditTrailEngine.appendAuditEntry({
        existingTrail: v2Res.value,
        action: 'edit-fact',
        beforeFields: { text: 'v2' },
        afterFields: { text: 'v3' },
        editedAtIso: '2026-04-01T12:00:00.000Z',
        reason: '過去時刻への逆転追記',
      });

      // Assert
      expect(verifyTampered.ok).toBe(true);
      if (verifyTampered.ok) {
        expect(verifyTampered.value.valid).toBe(false);
        expect(verifyTampered.value.brokenAtRevision).toBe(2);
      }
      expect(timeReversal.ok).toBe(false);
      if (!timeReversal.ok) {
        expect(timeReversal.error.code).toBe('INVARIANT_VIOLATION');
      }
    });
  });
});
