/**
 * S-04: VaultKeyLifecycleService（正規 D-01 / D-03 直結版 + Legacy V1 復号互換）
 * 参照IF定義書: docs/interfaces/S04-vault-key-lifecycle-service.md
 * 所属抽象層: pure-logic-boundary (Domain Service)
 */
import type {
  AadContext as CanonicalAadContext,
  CascadeEnvelope as CanonicalCascadeEnvelope,
  CsprngPort,
} from '../../domain/common/contracts';
import {
  type AadContext,
  type Argon2Params,
  CANONICAL_CIPHER_SUITE_VERSION,
  type DataScope,
  type OperationMode,
  type RandomPort,
  type Result,
  type WrappedKeyRecord,
} from '../../domain/contracts';
import { cascadeAeadCipher } from '../../domain/crypto/cascadeAeadCipher';
import {
  KEY_WRAP_BLOCK_SIZE_BYTES as KEY_WRAP_BLOCK_SIZE,
  LEGACY_V1_CIPHER_SUITE,
  type LegacyV1AadContext,
  type LegacyV1CascadeEnvelope,
} from '../../domain/crypto/cascadeAeadCipher.contract';
import { keyHierarchyEngine } from '../../domain/crypto/keyHierarchyEngine';
import type { VaultKeyHeader } from '../contracts';
import type {
  UnlockedKeyMaterial,
  VaultKeyLifecycleServiceContract,
} from './vaultKeyLifecycleService.contract';

const KEY_LENGTH_BYTES = 32;
const LEGACY_BASE32_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function toCsprng(rng: RandomPort): CsprngPort {
  return {
    randomBytes(length: number): Uint8Array {
      return rng.getBytes(length);
    },
  };
}

function toCanonicalAad(ctx: AadContext): CanonicalAadContext {
  return {
    tenantUid: ctx.tenantUid,
    scope: ctx.scope,
    caseId: ctx.caseId,
    recordType: ctx.entityType,
    recordId: ctx.entityId,
    keyVersion: ctx.version,
  };
}

function toLegacyV1Aad(ctx: AadContext): LegacyV1AadContext {
  return {
    suite: LEGACY_V1_CIPHER_SUITE,
    tenantUid: ctx.tenantUid,
    scope: ctx.scope,
    caseId: ctx.caseId,
    entityType: ctx.entityType,
    entityId: ctx.entityId,
    version: ctx.version,
  };
}

function wrapKeyWithCanonicalD01(
  childKey: Uint8Array,
  parentKey: Uint8Array,
  context: AadContext,
  rng: RandomPort,
): Result<WrappedKeyRecord> {
  if (childKey.length !== KEY_LENGTH_BYTES || parentKey.length !== KEY_LENGTH_BYTES) {
    return {
      ok: false,
      error: {
        code: 'CRYPTO_INVALID_KEY',
        message: 'ラップ対象鍵・親鍵ともに32バイト必要です。',
      },
    };
  }
  const enc = cascadeAeadCipher.encryptCascade(
    childKey,
    parentKey,
    toCanonicalAad(context),
    toCsprng(rng),
    { blockSize: KEY_WRAP_BLOCK_SIZE },
  );
  if (!enc.ok) {
    return {
      ok: false,
      error: { code: 'CRYPTO_AUTH_FAILED', message: enc.error.message },
    };
  }
  return {
    ok: true,
    value: {
      keyId: context.entityId,
      envelope: enc.value,
    },
  };
}

function unwrapKeyWithCanonicalOrLegacyD01(
  wrapped: WrappedKeyRecord,
  parentKey: Uint8Array,
  expectedContext: AadContext,
): Result<Uint8Array> {
  const dec =
    wrapped.envelope.suite === LEGACY_V1_CIPHER_SUITE
      ? cascadeAeadCipher.decryptLegacyV1Envelope(
          wrapped.envelope as LegacyV1CascadeEnvelope,
          parentKey,
          toLegacyV1Aad(expectedContext),
        )
      : cascadeAeadCipher.decryptCascade(
          wrapped.envelope as CanonicalCascadeEnvelope,
          parentKey,
          toCanonicalAad(expectedContext),
        );
  if (!dec.ok) {
    return {
      ok: false,
      error: { code: 'CRYPTO_AUTH_FAILED', message: dec.error.message },
    };
  }
  if (dec.value.length !== KEY_LENGTH_BYTES) {
    cascadeAeadCipher.zeroize(dec.value);
    return {
      ok: false,
      error: { code: 'CRYPTO_INVALID_KEY', message: 'アンラップ後の鍵長が不正です。' },
    };
  }
  return { ok: true, value: dec.value };
}

function decodeLegacyBase32RecoveryKey(formatted: string): Result<Uint8Array> {
  const clean = formatted.trim().toUpperCase().replace(/^SKB-/, '').replace(/[\s-]/g, '');
  if (!clean) {
    return { ok: false, error: { code: 'INVALID_INPUT', message: 'リカバリーキーが空です。' } };
  }
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i += 1) {
    const idx = LEGACY_BASE32_ALPHABET.indexOf(clean[i]);
    if (idx === -1) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'リカバリーキーに無効な文字が含まれています。' },
      };
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const bytes = new Uint8Array(out);
  if (bytes.length !== KEY_LENGTH_BYTES) {
    return {
      ok: false,
      error: { code: 'CRYPTO_INVALID_KEY', message: 'リカバリーキーの長さが不正です。' },
    };
  }
  return { ok: true, value: bytes };
}

export const vaultKeyLifecycleService: VaultKeyLifecycleServiceContract = {
  buildAad(
    tenantUid: string,
    scope: DataScope,
    caseId: string,
    entityType: string,
    entityId: string,
    version = 1,
  ): AadContext {
    return {
      tenantUid,
      scope,
      caseId: scope === 'global' ? 'GLOBAL' : caseId,
      entityType,
      entityId,
      version,
      suite: CANONICAL_CIPHER_SUITE_VERSION,
    };
  },

  initializeKeyHierarchy(params: {
    readonly tenantUid: string;
    readonly operationMode: OperationMode;
    readonly initialCaseId: string;
    readonly kek: Uint8Array;
    readonly usedArgon2Params: Argon2Params;
    readonly nowIso: string;
    readonly rng: RandomPort;
  }): Result<{
    readonly header: VaultKeyHeader;
    readonly recoveryKey: string;
    readonly keyMaterial: UnlockedKeyMaterial;
  }> {
    if (!params.tenantUid.trim() || !params.initialCaseId.trim()) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'tenantUid または initialCaseId が空です。' },
      };
    }
    if (params.kek.byteLength !== KEY_LENGTH_BYTES) {
      return {
        ok: false,
        error: { code: 'CRYPTO_INVALID_KEY', message: 'KEKは32バイトである必要があります。' },
      };
    }

    const mvk = params.rng.getBytes(KEY_LENGTH_BYTES);
    const recoveryRaw = params.rng.getBytes(KEY_LENGTH_BYTES);
    const glk = params.rng.getBytes(KEY_LENGTH_BYTES);
    const ck = params.rng.getBytes(KEY_LENGTH_BYTES);

    const recEnc = keyHierarchyEngine.encodeRecoveryKey(recoveryRaw);
    if (!recEnc.ok) {
      cascadeAeadCipher.zeroize(mvk);
      cascadeAeadCipher.zeroize(recoveryRaw);
      cascadeAeadCipher.zeroize(glk);
      cascadeAeadCipher.zeroize(ck);
      return {
        ok: false,
        error: { code: 'CRYPTO_INVALID_KEY', message: recEnc.error.message },
      };
    }
    const recoveryWordsText = recEnc.value.join(' ');

    const wrapMvkByKek = wrapKeyWithCanonicalD01(
      mvk,
      params.kek,
      this.buildAad(params.tenantUid, 'global', 'GLOBAL', 'mvk', 'kek'),
      params.rng,
    );
    const wrapMvkByRec = wrapKeyWithCanonicalD01(
      mvk,
      recoveryRaw,
      this.buildAad(params.tenantUid, 'global', 'GLOBAL', 'mvk', 'recovery'),
      params.rng,
    );
    // リカバリー生鍵はラップ直後に必ずゼロ消去する
    cascadeAeadCipher.zeroize(recoveryRaw);

    const wrapGlk = wrapKeyWithCanonicalD01(
      glk,
      mvk,
      this.buildAad(params.tenantUid, 'global', 'GLOBAL', 'glk', 'main'),
      params.rng,
    );
    const wrapCk = wrapKeyWithCanonicalD01(
      ck,
      mvk,
      this.buildAad(params.tenantUid, 'case', params.initialCaseId, 'ck', params.initialCaseId),
      params.rng,
    );

    if (!wrapMvkByKek.ok || !wrapMvkByRec.ok || !wrapGlk.ok || !wrapCk.ok) {
      cascadeAeadCipher.zeroize(mvk);
      cascadeAeadCipher.zeroize(glk);
      cascadeAeadCipher.zeroize(ck);
      return {
        ok: false,
        error: { code: 'CRYPTO_AUTH_FAILED', message: '3層鍵階層のラップに失敗しました。' },
      };
    }

    const header: VaultKeyHeader = {
      version: 1,
      tenantUid: params.tenantUid,
      operationMode: params.operationMode,
      argon2Params: params.usedArgon2Params,
      wrappedMvkByKek: wrapMvkByKek.value,
      wrappedMvkByRecovery: wrapMvkByRec.value,
      wrappedGlkByMvk: wrapGlk.value,
      wrappedCaseKeysByMvk: { [params.initialCaseId]: wrapCk.value },
      headerRevision: 1,
      kdfGeneration: 1,
      shreddedCaseIds: [],
      createdAtIso: params.nowIso,
      updatedAtIso: params.nowIso,
    };

    return {
      ok: true,
      value: {
        header,
        recoveryKey: recoveryWordsText,
        keyMaterial: {
          mvk,
          glk,
          caseKeys: new Map([[params.initialCaseId, ck]]),
        },
      },
    };
  },

  unlockKeyHierarchyWithKek(header: VaultKeyHeader, kek: Uint8Array): Result<UnlockedKeyMaterial> {
    if (kek.byteLength !== KEY_LENGTH_BYTES) {
      return {
        ok: false,
        error: { code: 'CRYPTO_INVALID_KEY', message: 'KEKは32バイトである必要があります。' },
      };
    }

    const mvkRes = unwrapKeyWithCanonicalOrLegacyD01(
      header.wrappedMvkByKek,
      kek,
      this.buildAad(header.tenantUid, 'global', 'GLOBAL', 'mvk', 'kek'),
    );
    if (!mvkRes.ok) {
      return {
        ok: false,
        error: { code: 'CRYPTO_AUTH_FAILED', message: 'パスフレーズが正しくありません。' },
      };
    }

    const glkRes = unwrapKeyWithCanonicalOrLegacyD01(
      header.wrappedGlkByMvk,
      mvkRes.value,
      this.buildAad(header.tenantUid, 'global', 'GLOBAL', 'glk', 'main'),
    );
    if (!glkRes.ok) {
      cascadeAeadCipher.zeroize(mvkRes.value);
      return glkRes;
    }

    const caseKeys = new Map<string, Uint8Array>();
    for (const [cid, wrappedCk] of Object.entries(header.wrappedCaseKeysByMvk)) {
      const ckRes = unwrapKeyWithCanonicalOrLegacyD01(
        wrappedCk,
        mvkRes.value,
        this.buildAad(header.tenantUid, 'case', cid, 'ck', cid),
      );
      if (!ckRes.ok) {
        // 部分鍵漏洩ゼロ保証: 途中まで復号したすべての鍵を確実にZeroize
        cascadeAeadCipher.zeroize(mvkRes.value);
        cascadeAeadCipher.zeroize(glkRes.value);
        for (const partialCk of caseKeys.values()) {
          cascadeAeadCipher.zeroize(partialCk);
        }
        caseKeys.clear();
        return ckRes;
      }
      caseKeys.set(cid, ckRes.value);
    }

    return {
      ok: true,
      value: {
        mvk: mvkRes.value,
        glk: glkRes.value,
        caseKeys,
      },
    };
  },

  rewrapMvkWithNewKek(params: {
    readonly header: VaultKeyHeader;
    readonly mvk: Uint8Array;
    readonly newKek: Uint8Array;
    readonly newArgon2Params: Argon2Params;
    readonly nowIso: string;
    readonly rng: RandomPort;
  }): Result<VaultKeyHeader> {
    if (
      params.mvk.byteLength !== KEY_LENGTH_BYTES ||
      params.newKek.byteLength !== KEY_LENGTH_BYTES
    ) {
      return {
        ok: false,
        error: {
          code: 'CRYPTO_INVALID_KEY',
          message: 'MVKおよび新KEKは32バイトである必要があります。',
        },
      };
    }
    const rewrapped = wrapKeyWithCanonicalD01(
      params.mvk,
      params.newKek,
      this.buildAad(params.header.tenantUid, 'global', 'GLOBAL', 'mvk', 'kek'),
      params.rng,
    );
    if (!rewrapped.ok) return rewrapped;

    const prevHeaderRevision =
      typeof params.header.headerRevision === 'number' &&
      Number.isInteger(params.header.headerRevision) &&
      params.header.headerRevision >= 1
        ? params.header.headerRevision
        : 1;
    const prevKdfGeneration =
      typeof params.header.kdfGeneration === 'number' &&
      Number.isInteger(params.header.kdfGeneration) &&
      params.header.kdfGeneration >= 1
        ? params.header.kdfGeneration
        : 1;

    return {
      ok: true,
      value: {
        ...params.header,
        argon2Params: params.newArgon2Params,
        wrappedMvkByKek: rewrapped.value,
        headerRevision: prevHeaderRevision + 1,
        kdfGeneration: prevKdfGeneration + 1,
        shreddedCaseIds: [...(params.header.shreddedCaseIds ?? [])],
        updatedAtIso: params.nowIso,
      },
    };
  },

  decodeRecoveryKeyWithLegacyFallback(formatted: string): Result<Uint8Array> {
    if (typeof formatted !== 'string' || formatted.trim().length === 0) {
      return {
        ok: false,
        error: {
          code: 'CRYPTO_INVALID_KEY',
          message: 'リカバリーキー／共有鍵が空です。',
        },
      };
    }

    const trimmed = formatted.trim();
    const wordsRes = keyHierarchyEngine.decodeRecoveryKey(trimmed);
    if (wordsRes.ok) {
      return { ok: true, value: wordsRes.value };
    }

    const legacyRes = decodeLegacyBase32RecoveryKey(trimmed);
    if (legacyRes.ok) {
      return legacyRes;
    }

    return {
      ok: false,
      error: {
        code: 'CRYPTO_INVALID_KEY',
        message: 'リカバリーキー（24語または旧 SKB- 形式）の書式またはチェックサムが不正です。',
      },
    };
  },

  zeroizeKeyMaterial(material: UnlockedKeyMaterial): void {
    cascadeAeadCipher.zeroize(material.mvk);
    cascadeAeadCipher.zeroize(material.glk);
    for (const ck of material.caseKeys.values()) {
      cascadeAeadCipher.zeroize(ck);
    }
    material.caseKeys.clear();
  },
};
