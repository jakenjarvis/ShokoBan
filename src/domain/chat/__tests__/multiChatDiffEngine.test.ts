/**
 * Phase 4 (Red) テスト: D-11 MultiChatDiffEngine
 * SSOT: docs/interfaces/D11-multi-chat-diff-engine.md
 * テスト設計: docs/test-designs/batch2-identity-evidence-docs-chat.md (D11-C01..C03, D11-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import { multiChatDiffEngine } from '../multiChatDiffEngine';
import type { ChatPlatformKind, ParsedChatMessage } from '../multiChatDiffEngine.contract';

const PLATFORM_SAMPLES: ReadonlyArray<readonly [ChatPlatformKind, string]> = [
  ['line', '2026/04/01(水)\n10:30\t山田太郎\t敷金を返還してください'],
  ['sms', '2026-04-01 10:30:00,山田太郎,敷金を返還してください'],
  ['google-chat', '[2026-04-01 10:30:00] 山田太郎: 敷金を返還してください'],
  ['slack', '2026-04-01 10:30:00 | 山田太郎 | 敷金を返還してください'],
  ['discord', '[2026-04-01 10:30:00] 山田太郎: 敷金を返還してください'],
  ['email', 'Date: 2026-04-01 10:30:00\nFrom: 山田太郎\nBody: 敷金を返還してください'],
  ['generic-csv', 'timestamp,sender,body\n2026-04-01 10:30:00,山田太郎,敷金を返還してください'],
];

describe('D-11: MultiChatDiffEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it.each(PLATFORM_SAMPLES)(
      '[Confirmation] D11-C01: parseTranscript は %s ログを JST(+540) から UTC ISO へ正規化する',
      (platform, rawText) => {
        // Act
        const result = multiChatDiffEngine.parseTranscript(rawText, platform, 540);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toHaveLength(1);
          expect(result.value[0]?.occurredAtIso).toBe('2026-04-01T01:30:00.000Z');
          expect(result.value[0]?.senderRawName).toBe('山田太郎');
          expect(result.value[0]?.bodyText).toBe('敷金を返還してください');
          expect(result.value[0]?.sameSecondOrdinal).toBe(0);
          expect(result.value[0]?.contentFingerprint).toMatch(/^[0-9a-f]{64}$/);
        }
      },
    );

    it('[Confirmation] D11-C02: 同一秒に同一話者が「はい」を2連投しても sameSecondOrdinal で重複誤削除せず新規分のみ抽出する', () => {
      // Arrange
      const initialLog = [
        'timestamp,sender,body',
        '2026-04-01 10:00:00,佐藤花子,はい',
        '2026-04-01 10:00:00,佐藤花子,はい',
      ].join('\n');
      const appendedLog = [initialLog, '2026-04-01 10:01:00,佐藤花子,明日振り込みます'].join('\n');

      const parsedInitial = multiChatDiffEngine.parseTranscript(initialLog, 'generic-csv', 540);
      const parsedAppended = multiChatDiffEngine.parseTranscript(appendedLog, 'generic-csv', 540);
      expect(parsedInitial.ok).toBe(true);
      expect(parsedAppended.ok).toBe(true);
      if (!parsedInitial.ok || !parsedAppended.ok) return;

      expect(parsedInitial.value[0]?.sameSecondOrdinal).toBe(0);
      expect(parsedInitial.value[1]?.sameSecondOrdinal).toBe(1);

      const existing = parsedInitial.value.map((msg: ParsedChatMessage, idx: number) => ({
        ...msg,
        messageId: `MSG-20260401-000${idx + 1}`,
      }));

      // Act
      const diffRes = multiChatDiffEngine.diffAgainstExisting(existing, parsedAppended.value, [
        { actorId: 'ACT-001', namesAndAliases: ['佐藤花子'] },
      ]);

      // Assert
      expect(diffRes.ok).toBe(true);
      if (diffRes.ok) {
        expect(diffRes.value.skippedDuplicateCount).toBe(2);
        expect(diffRes.value.newMessages).toHaveLength(1);
        expect(diffRes.value.newMessages[0]?.bodyText).toBe('明日振り込みます');
        expect(diffRes.value.tamperedCandidates).toEqual([]);
        expect(diffRes.value.deletedCandidates).toEqual([]);
        expect(diffRes.value.aliasSuggestions[0]?.suggestedActorId).toBe('ACT-001');
      }
    });

    it('[Confirmation] D11-C03: 範囲内既存発言の書き換えと消去を tamperedCandidates / deletedCandidates として検知する', () => {
      // Arrange
      const originalLog = [
        'timestamp,sender,body',
        '2026-04-01 10:00:00,相手方,全額返金します',
        '2026-04-01 10:05:00,相手方,証拠メッセージ',
        '2026-04-01 10:10:00,相手方,承知しました',
      ].join('\n');
      const reimportedLog = [
        'timestamp,sender,body',
        '2026-04-01 10:00:00,相手方,返金義務はありません',
        '2026-04-01 10:10:00,相手方,承知しました',
      ].join('\n');

      const parsedOrig = multiChatDiffEngine.parseTranscript(originalLog, 'generic-csv', 540);
      const parsedNew = multiChatDiffEngine.parseTranscript(reimportedLog, 'generic-csv', 540);
      expect(parsedOrig.ok).toBe(true);
      expect(parsedNew.ok).toBe(true);
      if (!parsedOrig.ok || !parsedNew.ok) return;

      const existing = parsedOrig.value.map((msg: ParsedChatMessage, idx: number) => ({
        ...msg,
        messageId: `MSG-20260401-000${idx + 1}`,
      }));

      // Act
      const diffRes = multiChatDiffEngine.diffAgainstExisting(existing, parsedNew.value, []);

      // Assert
      expect(diffRes.ok).toBe(true);
      if (diffRes.ok) {
        expect(diffRes.value.tamperedCandidates).toHaveLength(1);
        expect(diffRes.value.tamperedCandidates[0]?.existingMessageId).toBe('MSG-20260401-0001');
        expect(diffRes.value.deletedCandidates).toHaveLength(1);
        expect(diffRes.value.deletedCandidates[0]?.existingMessageId).toBe('MSG-20260401-0002');
      }
    });
  });

  describe('[Falsification] 破壊的テスト・TZ範囲外・破損ログ・時間範囲外保護', () => {
    it.each([
      ['空テキスト', '', 540],
      ['TZ下限割れ (-721)', '2026/04/01(水)\n10:00\tA\tHi', -721],
      ['TZ上限超過 (841)', '2026/04/01(水)\n10:00\tA\tHi', 841],
    ])(
      '[Falsification #1/#2] D11-F01: 異常入力 (%s) は INVALID_INPUT を返す',
      (_label, rawText, offset) => {
        // Act
        const result = multiChatDiffEngine.parseTranscript(rawText, 'line', offset);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #3] D11-F02: 解釈不能なログは UNSUPPORTED_FORMAT を返し、BOM付・複数行発言は欠落なくパースする', () => {
      // Act
      const garbage = multiChatDiffEngine.parseTranscript(
        'totally broken text without dates',
        'line',
        540,
      );
      const bomAndMultiline = multiChatDiffEngine.parseTranscript(
        '\uFEFF2026/04/01(水)\n10:00\t山田\t1行目\n2行目の続き',
        'line',
        540,
      );

      // Assert
      expect(garbage.ok).toBe(false);
      if (!garbage.ok) {
        expect(garbage.error.code).toBe('UNSUPPORTED_FORMAT');
      }
      expect(bomAndMultiline.ok).toBe(true);
      if (bomAndMultiline.ok) {
        expect(bomAndMultiline.value).toHaveLength(1);
        expect(bomAndMultiline.value[0]?.bodyText).toContain('2行目の続き');
      }
    });

    it('[Falsification #4] D11-F03: 新ログ時間範囲より前の既存発言を deletedCandidates と誤認しない', () => {
      // Arrange
      const oldLog = 'timestamp,sender,body\n2026-03-01 09:00:00,A,古い発言';
      const newerLog = 'timestamp,sender,body\n2026-04-01 10:00:00,A,新しい発言';
      const parsedOld = multiChatDiffEngine.parseTranscript(oldLog, 'generic-csv', 540);
      const parsedNew = multiChatDiffEngine.parseTranscript(newerLog, 'generic-csv', 540);
      expect(parsedOld.ok).toBe(true);
      expect(parsedNew.ok).toBe(true);
      if (!parsedOld.ok || !parsedNew.ok) return;

      const existing = parsedOld.value.map((msg: ParsedChatMessage) => ({
        ...msg,
        messageId: 'MSG-20260301-0001',
      }));

      // Act
      const diffRes = multiChatDiffEngine.diffAgainstExisting(existing, parsedNew.value, []);

      // Assert
      expect(diffRes.ok).toBe(true);
      if (diffRes.ok) {
        expect(diffRes.value.deletedCandidates).toEqual([]);
        expect(diffRes.value.newMessages).toHaveLength(1);
      }
    });
  });

  describe('[v1.6] 拡充12種チャット媒体（teams/x-dm/instagram-dm/csv/other含む）正規化契約', () => {
    const expandedPlatforms: ReadonlyArray<readonly [ChatPlatformKind, string]> = [
      ['teams', '[2026-04-01 10:30:00] 山田太郎: 納品確認をお願いします'],
      ['x-dm', '[2026-04-01 10:30:00] 山田太郎: DMにてご連絡します'],
      ['instagram-dm', '[2026-04-01 10:30:00] 山田太郎: DMを確認しました'],
      ['csv', 'timestamp,sender,body\n2026-04-01 10:30:00,山田太郎,CSV経由メッセージ'],
      ['other', '[2026-04-01 10:30:00] 山田太郎: その他媒体メッセージ'],
    ];

    it.each(expandedPlatforms)(
      '[Confirmation] D11-C04: parseTranscript は新規追加媒体 %s を UTC ISO へ正規化する',
      (platform, rawText) => {
        // Act
        const result = multiChatDiffEngine.parseTranscript(rawText, platform, 540);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toHaveLength(1);
          expect(result.value[0]?.occurredAtIso).toBe('2026-04-01T01:30:00.000Z');
          expect(result.value[0]?.senderRawName).toBe('山田太郎');
        }
      },
    );

    it('[Falsification #3] D11-F04: 規定外のチャット媒体文字列は INVALID_INPUT で拒否する', () => {
      // Act
      const result = multiChatDiffEngine.parseTranscript(
        '[2026-04-01 10:30:00] 山田太郎: テスト',
        'unknown-messenger' as unknown as ChatPlatformKind,
        540,
      );

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('INVALID_INPUT');
      }
    });
  });
});
