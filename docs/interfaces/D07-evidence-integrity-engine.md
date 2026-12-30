# IF定義書: D-07 EvidenceIntegrityEngine

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-07`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-evidence`
- **目標契約ファイル**: `src/domain/evidence/evidenceIntegrityEngine.contract.ts`
- **選択理由**: 客観証跡（`E-`）の原本不変性・重複検知・一括再検証・パスワード保護 PDF 評価・ゴミ箱状態遷移を外部 I/O なしで厳密に保証するため。
- **責務の要約**: 客観証跡（`E-`）の原本不変性（SHA-256/512 重複検知・一括再検証判定）、パスワード保護 PDF 警告評価、およびゴミ箱論理削除/復元状態遷移を検証・記録する。
- **非責務 (Non-Responsibilities)**:
  - バイナリ読込・PDF 暗号化辞書解析（`B-09` の責務）
  - ハッシュ値自体の計算（`D-02` の責務）
  - 黒塗り・赤枠・ラスタライズ焼き込みレシピ判定（`D-08` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface EvidenceIntegrityRecord {
  readonly evidenceId: string;
  readonly originalHashes: DualHashDigest;
  readonly isPasswordProtectedPdf: boolean;
  readonly softDeleted: boolean;
  readonly lastVerifiedAtIso: string | null;
}

export interface BatchReverificationItem {
  readonly evidenceId: string;
  readonly expected: DualHashDigest;
  readonly actual: DualHashDigest | null; // null = missing blob
}

export interface BatchReverificationReport {
  readonly verifiedAtIso: string;
  readonly totalCount: number;
  readonly passedIds: readonly string[];
  readonly corruptedIds: readonly string[];
  readonly missingIds: readonly string[];
  readonly allIntact: boolean;
}

export interface EvidenceIntegrityEngine {
  detectDuplicateBySha256(
    candidateSha256: string,
    existing: readonly EvidenceIntegrityRecord[],
  ): Result<{ readonly isDuplicate: boolean; readonly matchedEvidenceIds: readonly string[] }>;
  evaluateBatchReverification(
    items: readonly BatchReverificationItem[],
    verifiedAtIso: string,
  ): Result<BatchReverificationReport>;
  assessPasswordProtectedPdf(
    isEncryptedPdf: boolean,
    fileName: string,
  ): Result<{ readonly blockedForMints: boolean; readonly warningMessage: string | null }>;
  transitionTrashState(
    record: EvidenceIntegrityRecord,
    targetSoftDeleted: boolean,
    changedAtIso: string,
  ): Result<{ readonly nextRecord: EvidenceIntegrityRecord; readonly changed: boolean }>;
}
```
- **入力 (Inputs)**: 候補 SHA-256、既存証跡一覧、再検証結果一覧、注入済 ISO 時刻、PDF 保護検出フラグ。
- **出力 (Outputs)**: 重複検知結果、一括再検証レポート、パスワード保護 PDF 警告評価、状態遷移後レコード。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: SHA-256 形式不正、空 `verifiedAtIso`、不正 `evidenceId`。
  - `INVARIANT_VIOLATION`: 原本ハッシュの上書き試行。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ユーザーがゴミ箱移動・復元を確認モーダルで承認したこと。
- 一括再検証時に全対象 Blob が `B-02〜B-06` から取得・ハッシュ再計算済みであること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 原本ハッシュ（`originalHashes`）はいかなる状態遷移でも不変とする。
- `corruptedIds.length > 0 || missingIds.length > 0` の場合は必ず `allIntact === false` とする。
- パスワード保護 PDF は mints 提出不可警告（解除案内）を必ず生成する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-02`（ハッシュ形式検証・定数時間比較）。
- **交換境界**: 認定タイムスタンプ（RFC 3161）検証等を原本完全性モデルへ追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 旧 `D-09 (evidenceIntegrity)` のように原本ハッシュ検証と黒塗り加工レシピを同一部品に混在させる案。
- **棄却理由**: 原本不変性の保全監査と提出用加工レシピは変更理由・対象概念が異なるため、`D-07` と `D-08` へ分離した。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
