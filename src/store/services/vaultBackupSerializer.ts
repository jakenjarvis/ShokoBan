/**
 * 実装 S-02: VaultBackupSerializer（Store層バックアップ契約・D-28 Rev.2 準拠）
 * 参照IF定義書: docs/interfaces/D28-vault-backup-serializer.md
 * データフォーマット正本: docs/DATA_FORMAT_SPEC.md (SemVer 1.0.0)
 * 所属抽象層: pure-logic-boundary (Domain Service)
 */
import { vaultBackupSerializer as domainVaultBackupSerializer } from '../../domain/backup/vaultBackupSerializer';
import { CURRENT_DATA_FORMAT_VERSION } from '../../domain/backup/vaultBackupSerializer.contract';
import type { CascadeEnvelope, Result } from '../../domain/contracts';
import type {
  CaseRecord,
  GlobalVaultPayload,
  VaultBackupBundlePreview,
  VaultKeyHeader,
} from '../contracts';
import type {
  StoreCanonicalVaultBackupBundle,
  StoreVaultBackupSerializerContract,
} from './vaultBackupSerializer.contract';

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mapDomainError(err: { readonly code: string; readonly message: string }): {
  readonly ok: false;
  readonly error: {
    readonly code: 'INVALID_INPUT' | 'CRYPTO_AUTH_FAILED';
    readonly message: string;
  };
} {
  return {
    ok: false,
    error: {
      code: err.code === 'AUTHENTICATION_FAILED' ? 'CRYPTO_AUTH_FAILED' : 'INVALID_INPUT',
      message: err.message,
    },
  };
}

function isValidVaultKeyHeader(value: unknown): value is VaultKeyHeader {
  if (!isPlainRecord(value)) {
    return false;
  }
  return (
    value.version === 1 &&
    typeof value.tenantUid === 'string' &&
    value.tenantUid.trim().length > 0 &&
    typeof value.operationMode === 'string' &&
    isPlainRecord(value.argon2Params) &&
    isPlainRecord(value.wrappedMvkByKek) &&
    isPlainRecord(value.wrappedMvkByRecovery) &&
    isPlainRecord(value.wrappedGlkByMvk) &&
    isPlainRecord(value.wrappedCaseKeysByMvk)
  );
}

export const vaultBackupSerializer: StoreVaultBackupSerializerContract = {
  coreSerializer: domainVaultBackupSerializer,

  assembleCanonicalBundle(params: {
    readonly header: VaultKeyHeader;
    readonly encryptedGlobal: CascadeEnvelope;
    readonly encryptedCases: Readonly<Record<string, CascadeEnvelope>>;
    readonly encryptedBlobs?: Readonly<Record<string, CascadeEnvelope>>;
    readonly exportedAtIso: string;
  }): Result<StoreCanonicalVaultBackupBundle> {
    if (!isValidVaultKeyHeader(params.header)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '金庫鍵ヘッダ（VaultKeyHeader）の必須項目が不足しています。',
        },
      };
    }

    const validated = domainVaultBackupSerializer.validateCanonicalBundle({
      exportedAtIso: params.exportedAtIso,
      header: params.header as unknown as Readonly<Record<string, unknown>>,
      encryptedGlobal: params.encryptedGlobal,
      encryptedCases: params.encryptedCases,
      encryptedBlobs: params.encryptedBlobs ?? {},
    });
    if (!validated.ok) {
      return mapDomainError(validated.error);
    }

    return {
      ok: true,
      value: {
        exportedAtIso: validated.value.exportedAtIso,
        header: params.header,
        encryptedGlobal: validated.value.encryptedGlobal as CascadeEnvelope,
        encryptedCases: validated.value.encryptedCases as Readonly<Record<string, CascadeEnvelope>>,
        encryptedBlobs: validated.value.encryptedBlobs as Readonly<Record<string, CascadeEnvelope>>,
      },
    };
  },

  validateCanonicalBundle(raw: unknown): Result<StoreCanonicalVaultBackupBundle> {
    const validated = domainVaultBackupSerializer.validateCanonicalBundle(raw);
    if (!validated.ok) {
      return mapDomainError(validated.error);
    }
    if (!isValidVaultKeyHeader(validated.value.header)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'バックアップ束内の VaultKeyHeader が契約を満たしていません。',
        },
      };
    }

    return {
      ok: true,
      value: {
        exportedAtIso: validated.value.exportedAtIso,
        header: validated.value.header,
        encryptedGlobal: validated.value.encryptedGlobal as CascadeEnvelope,
        encryptedCases: validated.value.encryptedCases as Readonly<Record<string, CascadeEnvelope>>,
        encryptedBlobs: validated.value.encryptedBlobs as Readonly<Record<string, CascadeEnvelope>>,
      },
    };
  },

  collectReferencedBlobKeysFromVault(params: {
    readonly globalPayload: GlobalVaultPayload | null;
    readonly cases: readonly CaseRecord[];
  }): readonly string[] {
    const globalBlobKeys: (string | null | undefined)[] = [];
    if (params.globalPayload) {
      for (const ev of params.globalPayload.evidences ?? []) {
        globalBlobKeys.push(ev.storageBlobKey);
      }
      for (const doc of params.globalPayload.documents ?? []) {
        globalBlobKeys.push(doc.officeBlobKey);
      }
    }

    const caseBlobKeysByCaseId: Record<string, (string | null | undefined)[]> = {};
    for (const c of params.cases ?? []) {
      const keys: (string | null | undefined)[] = [];
      for (const ev of c.evidences ?? []) {
        keys.push(ev.storageBlobKey);
      }
      for (const doc of c.documents ?? []) {
        keys.push(doc.officeBlobKey);
      }
      caseBlobKeysByCaseId[c.id] = keys;
    }

    return domainVaultBackupSerializer.collectReferencedBlobKeys({
      globalBlobKeys,
      caseBlobKeysByCaseId,
    });
  },

  computeBackupBundlePreview(params: {
    readonly globalPayload: GlobalVaultPayload | null;
    readonly cases: readonly CaseRecord[];
  }): VaultBackupBundlePreview {
    const uniqueKeys = this.collectReferencedBlobKeysFromVault(params);
    const bytesByKey = new Map<string, number>();

    if (params.globalPayload) {
      for (const ev of params.globalPayload.evidences ?? []) {
        const key = ev.storageBlobKey?.trim();
        if (key && !bytesByKey.has(key)) {
          bytesByKey.set(key, Math.max(0, ev.sizeBytes || 0));
        }
      }
      for (const doc of params.globalPayload.documents ?? []) {
        const key = doc.officeBlobKey?.trim();
        if (key && !bytesByKey.has(key)) {
          bytesByKey.set(key, Math.max(0, doc.officeFileSizeBytes || 0));
        }
      }
    }
    for (const c of params.cases ?? []) {
      for (const ev of c.evidences ?? []) {
        const key = ev.storageBlobKey?.trim();
        if (key && !bytesByKey.has(key)) {
          bytesByKey.set(key, Math.max(0, ev.sizeBytes || 0));
        }
      }
      for (const doc of c.documents ?? []) {
        const key = doc.officeBlobKey?.trim();
        if (key && !bytesByKey.has(key)) {
          bytesByKey.set(key, Math.max(0, doc.officeFileSizeBytes || 0));
        }
      }
    }

    let totalEncryptedBlobBytes = 0;
    for (const key of uniqueKeys) {
      totalEncryptedBlobBytes += bytesByKey.get(key) ?? 0;
    }

    return {
      formatVersion: CURRENT_DATA_FORMAT_VERSION,
      exportedAtIso: '',
      caseCount: params.cases?.length ?? 0,
      blobCount: uniqueKeys.length,
      totalEncryptedBlobBytes,
      missingBlobCount: 0,
      missingBlobKeys: [],
    };
  },
};
