/**
 * 実装 D-15: ImmutableAuditTrailEngine
 * 参照IF定義書: docs/interfaces/D15-immutable-audit-trail-engine.md
 * 所属抽象層: pure-logic-boundary (domain-timeline)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import { dualHashDigestEngine } from '../crypto/dualHashDigestEngine';
import type {
  AuditFieldDiff,
  ImmutableAuditEntry,
  ImmutableAuditTrailEngine,
} from './immutableAuditTrailEngine.contract';

const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const TEXT_ENCODER = new TextEncoder();

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

function isValidIsoTimestamp(value: string): boolean {
  if (!ISO_TIMESTAMP_PATTERN.test(value)) {
    return false;
  }
  return !Number.isNaN(Date.parse(value));
}

function computeEntryHashSha256(payload: {
  readonly revision: number;
  readonly action: ImmutableAuditEntry['action'];
  readonly editedAtIso: string;
  readonly reason: string;
  readonly diffs: readonly AuditFieldDiff[];
  readonly prevEntryHashSha256: string | null;
}): Result<string> {
  const canonical = JSON.stringify({
    revision: payload.revision,
    action: payload.action,
    editedAtIso: payload.editedAtIso,
    reason: payload.reason,
    diffs: payload.diffs.map((diff) => ({
      field: diff.field,
      beforeValue: diff.beforeValue,
      afterValue: diff.afterValue,
    })),
    prevEntryHashSha256: payload.prevEntryHashSha256,
  });
  const digest = dualHashDigestEngine.computeDualHash(TEXT_ENCODER.encode(canonical));
  if (!digest.ok) {
    return digest;
  }
  return ok(digest.value.sha256);
}

function computeFieldDiffs(
  beforeFields: Readonly<Record<string, string | null>>,
  afterFields: Readonly<Record<string, string | null>>,
): readonly AuditFieldDiff[] {
  const allKeys = [...new Set([...Object.keys(beforeFields), ...Object.keys(afterFields)])].sort(
    (a, b) => a.localeCompare(b),
  );
  const diffs: AuditFieldDiff[] = [];

  for (const field of allKeys) {
    const beforeValue = beforeFields[field] ?? null;
    const afterValue = afterFields[field] ?? null;
    if (beforeValue !== afterValue) {
      diffs.push({ field, beforeValue, afterValue });
    }
  }

  return diffs;
}

export const immutableAuditTrailEngine: ImmutableAuditTrailEngine = {
  createInitialEntry(input): Result<ImmutableAuditEntry> {
    if (!isValidIsoTimestamp(input.createdAtIso)) {
      return err('INVALID_INPUT', '作成日時 (createdAtIso) が有効な ISO-8601 形式ではありません。');
    }
    const keys = Object.keys(input.initialFields).sort((a, b) => a.localeCompare(b));
    const diffs: AuditFieldDiff[] = keys.map((field) => ({
      field,
      beforeValue: null,
      afterValue: input.initialFields[field] ?? null,
    }));
    const reason = (input.reason ?? '初回作成').trim() || '初回作成';

    const hashRes = computeEntryHashSha256({
      revision: 1,
      action: 'create',
      editedAtIso: input.createdAtIso,
      reason,
      diffs,
      prevEntryHashSha256: null,
    });
    if (!hashRes.ok) {
      return hashRes;
    }

    return ok({
      revision: 1,
      action: 'create',
      editedAtIso: input.createdAtIso,
      reason,
      diffs,
      entryHashSha256: hashRes.value,
      prevEntryHashSha256: null,
    });
  },

  appendAuditEntry(input): Result<readonly ImmutableAuditEntry[]> {
    if (!isValidIsoTimestamp(input.editedAtIso)) {
      return err('INVALID_INPUT', '編集日時 (editedAtIso) が有効な ISO-8601 形式ではありません。');
    }
    const trimmedReason = input.reason.trim();
    if (input.action === 'edit-fact' && trimmedReason.length === 0) {
      return err('INVALID_INPUT', '事実の修正 (edit-fact) には編集理由の記載が必須です。');
    }

    const diffs = computeFieldDiffs(input.beforeFields, input.afterFields);
    if (diffs.length === 0) {
      return err('INVALID_INPUT', '変更差分が存在しないため監査エントリを追記できません。');
    }

    if (input.existingTrail.length === 0) {
      return err('INVARIANT_VIOLATION', '既存監査履歴が空のため追記できません。');
    }

    const integrity = this.verifyTrailIntegrity(input.existingTrail);
    if (!integrity.ok || !integrity.value.valid) {
      return err('INVARIANT_VIOLATION', '既存監査履歴のハッシュ連鎖または版番号が不整合です。');
    }

    const lastEntry = input.existingTrail[input.existingTrail.length - 1];
    if (!lastEntry) {
      return err('INVARIANT_VIOLATION', '直前の監査エントリを取得できません。');
    }

    if (Date.parse(input.editedAtIso) < Date.parse(lastEntry.editedAtIso)) {
      return err(
        'INVARIANT_VIOLATION',
        '編集日時が直前の監査エントリより過去になっているため追記できません。',
      );
    }

    const nextRevision = lastEntry.revision + 1;
    const effectiveReason = trimmedReason.length > 0 ? trimmedReason : 'メモ追記';
    const hashRes = computeEntryHashSha256({
      revision: nextRevision,
      action: input.action,
      editedAtIso: input.editedAtIso,
      reason: effectiveReason,
      diffs,
      prevEntryHashSha256: lastEntry.entryHashSha256,
    });
    if (!hashRes.ok) {
      return hashRes;
    }

    const nextEntry: ImmutableAuditEntry = {
      revision: nextRevision,
      action: input.action,
      editedAtIso: input.editedAtIso,
      reason: effectiveReason,
      diffs,
      entryHashSha256: hashRes.value,
      prevEntryHashSha256: lastEntry.entryHashSha256,
    };

    return ok([...input.existingTrail, nextEntry]);
  },

  verifyTrailIntegrity(trail) {
    if (trail.length === 0) {
      return ok({ valid: false, brokenAtRevision: 1 });
    }

    for (let index = 0; index < trail.length; index += 1) {
      const entry = trail[index];
      const expectedRevision = index + 1;
      if (!entry || entry.revision !== expectedRevision) {
        return ok({ valid: false, brokenAtRevision: expectedRevision });
      }
      if (!isValidIsoTimestamp(entry.editedAtIso)) {
        return ok({ valid: false, brokenAtRevision: expectedRevision });
      }

      const prevEntry = index > 0 ? trail[index - 1] : null;
      const expectedPrevHash = prevEntry ? prevEntry.entryHashSha256 : null;
      if (entry.prevEntryHashSha256 !== expectedPrevHash) {
        return ok({ valid: false, brokenAtRevision: expectedRevision });
      }

      if (prevEntry && Date.parse(entry.editedAtIso) < Date.parse(prevEntry.editedAtIso)) {
        return ok({ valid: false, brokenAtRevision: expectedRevision });
      }

      const recomputed = computeEntryHashSha256({
        revision: entry.revision,
        action: entry.action,
        editedAtIso: entry.editedAtIso,
        reason: entry.reason,
        diffs: entry.diffs,
        prevEntryHashSha256: entry.prevEntryHashSha256,
      });
      if (
        !recomputed.ok ||
        !dualHashDigestEngine.constantTimeEqualHex(entry.entryHashSha256, recomputed.value)
      ) {
        return ok({ valid: false, brokenAtRevision: expectedRevision });
      }
    }

    return ok({ valid: true, brokenAtRevision: null });
  },

  formatSummaryForBrief(trail): Result<string> {
    if (trail.length === 0) {
      return err('INVALID_INPUT', '監査履歴が空のため経緯書用サマリを生成できません。');
    }
    const integrity = this.verifyTrailIntegrity(trail);
    if (!integrity.ok || !integrity.value.valid) {
      return err('INVARIANT_VIOLATION', 'ハッシュ連鎖が破損した履歴からサマリは生成できません。');
    }

    const lines = trail.map((entry) => {
      const changedFields = entry.diffs.map((diff) => diff.field).join(', ');
      return `v${entry.revision} (${entry.editedAtIso}) [${entry.action}] 理由: ${entry.reason} / 対象項目: ${changedFields}`;
    });

    return ok(lines.join('\n'));
  },
};
