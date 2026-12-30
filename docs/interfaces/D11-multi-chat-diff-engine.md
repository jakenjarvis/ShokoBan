# IF定義書: D-11 MultiChatDiffEngine (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-11`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-chat`
- **目標契約ファイル**: `src/domain/chat/multiChatDiffEngine.contract.ts`
- **選択理由**: 複数チャット媒体のログ解析・同一秒連投保護・改変/削除検知・名寄せ候補抽出をファイル I/O から分離し決定論的に検証するため。
- **責務の要約**: LINE・SMS・Google Chat・Slack・Discord・メール・CSV のログをタイムゾーン明示正規化し、同一秒連投保護アンカーによる重複除外・新規差分抽出・改変/削除検知・人物エイリアス名寄せ候補生成を行う。
- **非責務 (Non-Responsibilities)**:
  - ファイル読込・文字コード I/O・クラウド保存
  - 人物マスタ（`ACT-`）の自動上書き（候補生成のみ、確定はユーザー/オーケストレータ）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type ChatPlatformKind =
  | 'line'
  | 'sms'
  | 'google-chat'
  | 'slack'
  | 'discord'
  | 'teams'
  | 'x-dm'
  | 'instagram-dm'
  | 'email'
  | 'csv'
  | 'generic-csv'
  | 'other';

export interface ParsedChatMessage {
  readonly occurredAtIso: string; // TZ正規化済 ISO-8601
  readonly sameSecondOrdinal: number; // 同一秒連投保護用 0-indexed 連番
  readonly senderRawName: string;
  readonly bodyText: string;
  readonly contentFingerprint: string;
}

export interface ChatDiffReport {
  readonly newMessages: readonly ParsedChatMessage[];
  readonly skippedDuplicateCount: number;
  readonly tamperedCandidates: readonly { readonly existingMessageId: string; readonly beforeText: string; readonly incomingText: string }[];
  readonly deletedCandidates: readonly { readonly existingMessageId: string; readonly occurredAtIso: string; readonly bodyText: string }[];
  readonly aliasSuggestions: readonly { readonly senderRawName: string; readonly suggestedActorId: string | null }[];
}

export interface MultiChatDiffEngine {
  parseTranscript(
    rawText: string,
    platform: ChatPlatformKind,
    sourceTimeZoneOffsetMinutes: number, // 例: +540 (JST)
  ): Result<readonly ParsedChatMessage[]>;
  diffAgainstExisting(
    existingMessages: readonly (ParsedChatMessage & { readonly messageId: string })[],
    incomingMessages: readonly ParsedChatMessage[],
    knownActors: readonly { readonly actorId: string; readonly namesAndAliases: readonly string[] }[],
  ): Result<ChatDiffReport>;
}
```
- **入力 (Inputs)**: 生ログ文字列、媒体種別、タイムゾーンオフセット（分）、既存 `MSG-` 一覧、既知人物エイリアス一覧。
- **出力 (Outputs)**: 正規化発言一覧、重複除外・新規抽出・改変/削除検知・名寄せ候補レポート。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空テキスト、オフセット範囲外（`-720..840` 外）、必須日付/発言列欠落。
  - `UNSUPPORTED_FORMAT`: 指定媒体の構文として1件も解釈不能なログ。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 取込対象媒体およびログ基準タイムゾーン（例：JST `+540`）が呼び出し元から明示指定されること。
- 検出された改変/削除候補をどのように記録するか（ユーザー確認）。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 同一秒に同一話者が複数回連投した同一文言（例：「はい」「はい」）を重複と誤認せず `sameSecondOrdinal` により厳密保護する。
- 取込ログの時間範囲（`minIncomingIso..maxIncomingIso`）内に存在した既存発言が新ログから消滅した場合は `deletedCandidates` として検知する。
- タイムスタンプ一致かつ本文不一致の既存発言は `tamperedCandidates` として検知し、既存原本発言を上書きしない。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-02`（発言フィンガープリント算出）。
- **交換境界**: 媒体ごとのパーサーを個別プラグインへ分離または新規チャット形式（Teams / WhatsApp 等）を追加する場合に交換・拡張する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ブラウザのローカルタイムゾーンに暗黙依存して日付文字列を解釈する案。
- **棄却理由**: 端末 TZ 差異により海外・UTC 環境で発言時刻がズレ、裁判証跡の時系列整合が破壊されるため、`sourceTimeZoneOffsetMinutes` の明示注入を必須契約とした。

- **v1.6 Rev.2 Phase 1 改定（REQ-112）**: 実務で多用される `teams` / `x-dm` / `instagram-dm` / `csv` / `other` を `ChatPlatformKind` へ拡充（汎用タイムスタンプ行パーサー／CSV フォールバックで解釈）。

## 6. ステータス（v1.6 Rev.2）
- **現在フェーズ**: v1.6 Rev.2 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
