/**
 * IF契約 S-02: VaultBackupSerializer（Store層バックアップ契約・D-28 Rev.2 準拠）
 * 参照IF定義書: docs/interfaces/D28-vault-backup-serializer.md
 * データフォーマット正本: docs/DATA_FORMAT_SPEC.md (SemVer 1.0.0)
 * 所属抽象層: pure-logic-boundary (Domain Service)
 */
import type {
  CanonicalVaultBackupBundle,
  VaultBackupSerializer,
} from '../../domain/backup/vaultBackupSerializer.contract';
import type { CascadeEnvelope, Result } from '../../domain/contracts';
import type {
  CaseRecord,
  GlobalVaultPayload,
  VaultBackupBundlePreview,
  VaultKeyHeader,
} from '../contracts';

export type StoreCanonicalVaultBackupBundle = CanonicalVaultBackupBundle<VaultKeyHeader>;

export interface StoreVaultBackupSerializerContract {
  /**
   * 現行データフォーマット版（docs/DATA_FORMAT_SPEC.md SemVer 1.0.0）用の正規化済みバックアップ束を組み立てる。
   * 旧 JSON (v1/v2) 形式は廃止。
   * 想定エラー: INVALID_INPUT（必須構造欠落・プロトタイプ汚染キー検出時）
   */
  assembleCanonicalBundle(params: {
    readonly header: VaultKeyHeader;
    readonly encryptedGlobal: CascadeEnvelope;
    readonly encryptedCases: Readonly<Record<string, CascadeEnvelope>>;
    readonly encryptedBlobs?: Readonly<Record<string, CascadeEnvelope>>;
    readonly exportedAtIso: string;
  }): Result<StoreCanonicalVaultBackupBundle>;

  /**
   * 正規化済みバックアップ束の構造・VaultKeyHeader 必須項目・プロトタイプ汚染キーを検証する。
   * （D-28 純粋フレーミング検証へ委譲し、B-16 互換コンテナコーデックへ渡す前段の Store 層検証を担う）
   * 想定エラー: INVALID_INPUT（構造不正・必須欠落・プロトタイプ汚染キー検出時）
   */
  validateCanonicalBundle(raw: unknown): Result<StoreCanonicalVaultBackupBundle>;

  /**
   * 共通領域および全事案が参照する原本・Office Blob キー一覧を重複排除して列挙する。
   */
  collectReferencedBlobKeysFromVault(params: {
    readonly globalPayload: GlobalVaultPayload | null;
    readonly cases: readonly CaseRecord[];
  }): readonly string[];

  /**
   * バックアップ画面事前表示用の同梱サマリ（現行フォーマット SemVer・事案数・原本/Officeファイル数・推定合計サイズ）を算出する。
   * REQ-137: 推定合計サイズには原本証跡（EvidenceRecord.sizeBytes）に加え、Office文書（WorkingDocumentRecord.officeFileSizeBytes）も加算する。
   */
  computeBackupBundlePreview(params: {
    readonly globalPayload: GlobalVaultPayload | null;
    readonly cases: readonly CaseRecord[];
  }): VaultBackupBundlePreview;

  /** 下位 D-28 純粋フレーミングエンジンへの参照（互換・直接検証用） */
  readonly coreSerializer: VaultBackupSerializer;
}
