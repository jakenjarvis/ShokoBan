/**
 * 実装 D-07: EvidenceIntegrityEngine
 * 参照IF定義書: docs/interfaces/D07-evidence-integrity-engine.md
 * 所属抽象層: pure-logic-boundary (domain-evidence)
 */
import type { Result } from '../common/contracts';
import { dualHashDigestEngine } from '../crypto/dualHashDigestEngine';
import type {
  BatchReverificationItem,
  BatchReverificationReport,
  EvidenceIntegrityEngine,
  EvidenceIntegrityRecord,
} from './evidenceIntegrityEngine.contract';

const SHA256_LOWER_HEX_RE = /^[0-9a-f]{64}$/;

export const evidenceIntegrityEngine: EvidenceIntegrityEngine = {
  detectDuplicateBySha256(candidateSha256: string, existing: readonly EvidenceIntegrityRecord[]) {
    if (typeof candidateSha256 !== 'string' || !SHA256_LOWER_HEX_RE.test(candidateSha256)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '候補SHA-256は64桁の小文字16進文字列である必要があります。',
        },
      };
    }

    const matchedEvidenceIds: string[] = [];
    for (const record of existing) {
      if (
        dualHashDigestEngine.constantTimeEqualHex(record.originalHashes.sha256, candidateSha256)
      ) {
        matchedEvidenceIds.push(record.evidenceId);
      }
    }

    return {
      ok: true,
      value: {
        isDuplicate: matchedEvidenceIds.length > 0,
        matchedEvidenceIds,
      },
    };
  },

  evaluateBatchReverification(
    items: readonly BatchReverificationItem[],
    verifiedAtIso: string,
  ): Result<BatchReverificationReport> {
    if (typeof verifiedAtIso !== 'string' || verifiedAtIso.trim().length === 0) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '検証日時ISO文字列は必須です。' },
      };
    }

    const passedIds: string[] = [];
    const corruptedIds: string[] = [];
    const missingIds: string[] = [];

    for (const item of items) {
      if (typeof item.evidenceId !== 'string' || item.evidenceId.trim().length === 0) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'evidenceIdが空です。' },
        };
      }
      const expectedCheck = dualHashDigestEngine.validateDigestFormat(item.expected);
      if (!expectedCheck.ok) {
        return expectedCheck;
      }

      if (item.actual === null) {
        missingIds.push(item.evidenceId);
        continue;
      }

      const actualCheck = dualHashDigestEngine.validateDigestFormat(item.actual);
      if (!actualCheck.ok) {
        return actualCheck;
      }

      const sha256Equal = dualHashDigestEngine.constantTimeEqualHex(
        expectedCheck.value.sha256,
        actualCheck.value.sha256,
      );
      const sha512Equal = dualHashDigestEngine.constantTimeEqualHex(
        expectedCheck.value.sha512,
        actualCheck.value.sha512,
      );

      if (sha256Equal && sha512Equal) {
        passedIds.push(item.evidenceId);
      } else {
        corruptedIds.push(item.evidenceId);
      }
    }

    return {
      ok: true,
      value: {
        verifiedAtIso,
        totalCount: items.length,
        passedIds,
        corruptedIds,
        missingIds,
        allIntact: corruptedIds.length === 0 && missingIds.length === 0,
      },
    };
  },

  assessPasswordProtectedPdf(isEncryptedPdf: boolean, fileName: string) {
    if (typeof fileName !== 'string' || fileName.trim().length === 0) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'ファイル名は必須です。' },
      };
    }

    if (isEncryptedPdf) {
      return {
        ok: true,
        value: {
          blockedForMints: true,
          warningMessage: `${fileName} はパスワード保護されたPDFです。裁判所（mints）へ提出する前にパスワード解除を行ってください。`,
        },
      };
    }

    return {
      ok: true,
      value: {
        blockedForMints: false,
        warningMessage: null,
      },
    };
  },

  transitionTrashState(
    record: EvidenceIntegrityRecord,
    targetSoftDeleted: boolean,
    changedAtIso: string,
  ) {
    if (
      typeof record.evidenceId !== 'string' ||
      record.evidenceId.trim().length === 0 ||
      typeof changedAtIso !== 'string' ||
      changedAtIso.trim().length === 0
    ) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'evidenceIdおよび変更日時は必須です。' },
      };
    }

    const hashCheck = dualHashDigestEngine.validateDigestFormat(record.originalHashes);
    if (!hashCheck.ok) {
      return {
        ok: false,
        error: {
          code: 'INVARIANT_VIOLATION',
          message: '原本二重ハッシュが不正なため状態遷移を実行できません。',
        },
      };
    }

    if (record.softDeleted === targetSoftDeleted) {
      return {
        ok: true,
        value: {
          nextRecord: {
            ...record,
            originalHashes: { ...hashCheck.value },
          },
          changed: false,
        },
      };
    }

    return {
      ok: true,
      value: {
        nextRecord: {
          ...record,
          originalHashes: { ...hashCheck.value },
          softDeleted: targetSoftDeleted,
        },
        changed: true,
      },
    };
  },
};
