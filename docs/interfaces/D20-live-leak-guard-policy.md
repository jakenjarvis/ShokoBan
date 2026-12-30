# IF定義書: D-20 LiveLeakGuardPolicy

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-20`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-privacy`
- **目標契約ファイル**: `src/domain/privacy/liveLeakGuardPolicy.contract.ts`
- **選択理由**: ライブ仮名表示時の 5 大実名漏洩ガード（①タブタイトル、②進捗・エラー文言、③未黒塗りサムネイル、④URL、⑤残存 PII 警告）を UI 各地への散在から解放し、単一ポリシー部品として完全検証するため。
- **責務の要約**: ライブ仮名表示時の 5大実名漏洩ガード（①中立タブタイトル生成、②進捗・エラー文言マスク、③未黒塗り画像/PDF サムネイルぼかし判定、④URL 非含有検証、⑤残存 PII 警告統合）を判定・適用する。
- **非責務 (Non-Responsibilities)**:
  - `document.title` や `window.location` の直接操作（`O-05`, UI 層の責務）
  - 仮名置換辞書の合成（`D-19` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface ThumbnailShieldDecision {
  readonly mustBlur: boolean;
  readonly reason: string | null;
}

export interface UrlLeakAuditResult {
  readonly safe: boolean;
  readonly leakedTerms: readonly string[];
}

export interface LiveLeakGuardPolicy {
  resolveNeutralDocumentTitle(): string;
  sanitizeOperationalText(
    rawText: string,
    mergedRules: readonly PseudonymRule[],
  ): Result<string>;
  evaluateThumbnailShield(input: {
    readonly mimeType: string;
    readonly hasBurnedInRedactionPreview: boolean;
  }): ThumbnailShieldDecision;
  auditUrlForLeak(urlOrPath: string, sensitiveTerms: readonly string[]): UrlLeakAuditResult;
}
```
- **入力 (Inputs)**: 進捗/エラー文言、合成済仮名ルール、サムネイル MIME 種別および焼き込みプレビュー有無、URL 文字列・機密語一覧。
- **出力 (Outputs)**: 固定中立タブタイトル、マスク済運用文言、サムネイルぼかし要否、URL 漏洩監査結果。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 不正な仮名ルール配列（`D-19` 伝播）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- ライブ仮名表示トグルが ON であるか、および特定サムネイルのユーザー明示解除が行われたか（呼び出し元 `O-05` が判定し、仮名モード ON かつ未解除のときにのみ本ポリシーのシールド結果を適用する）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- **ガード①**: `resolveNeutralDocumentTitle()` は常に事案名・実名を一切含まない固定中立文字列（`証拠番（ShokoBan）— 仮名表示保護中`）を返す。
- **ガード②**: `sanitizeOperationalText` は外部フラグによるバイパスを一切持たず、進捗メッセージ・エラー文言・拡張子前ファイル名に含まれる実名および未登録 PII パターンを必ず伏字化する。
- **ガード③**: `evaluateThumbnailShield` は画像（`image/*`）または PDF（`application/pdf`）かつ未黒塗り（`hasBurnedInRedactionPreview === false`）の場合に必ず `mustBlur === true` とする。
- **ガード④**: `auditUrlForLeak` は URL パス・クエリ・フラグメントに事案名・実名が URL エンコード済（1重・2重エンコード含む）を含めて混入していないか検証する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-19`（`PseudonymMappingEngine`）。
- **交換境界**: 第6ガード（例：画面録画検知・クリップボード保護ポリシー）を追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 旧 `S-03 (ProgressMaskingPolicy)` のように進捗文言マスクだけ部品化し、残り4ガードを UI 各コンポーネントへ分散記述する案。② Phase 1 初版の `livePseudonymMode: boolean` および `userExplicitlyRevealed: boolean` を下位メソッド引数へ渡す案。
- **棄却理由**: 5大実名漏洩ガードは単一プライバシー保護ポリシーであるため `D-20` へ統合した。さらに Phase 2 監査で、モード切替やユーザー明示解除は外部 UI コンテキストであり下位ポリシーへ渡すと誤ったバイパスとテスト組合せ増加を招くため、外部フラグ 4 個を除去し `O-05` 側へ完全に押し戻した。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- [1]〜[10] すべて **Pass**（確定 SSOT）。
