# IF定義書: O-05 WorkspaceUiFeedbackOrchestrator

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `O-05`
- **所属抽象層**: `orchestrator`
- **プロジェクトサブ層**: `orchestrators`
- **目標契約ファイル**: `src/orchestrators/workspaceUiFeedbackOrchestrator.contract.ts`
- **選択理由**: 常設バックグラウンド進捗キュー・アプリ内確認モーダル・ライブ仮名 5 大実名漏洩ガード適用・サムネイル一時解除状態・3段階フォントサイズ/テーマという全画面横断の UX/安全フィードバックを一元調停するため。
- **責務の要約**: 全非同期処理のバックグラウンド進捗キューおよび例外安全ラッパー（`runTrackedTask`・仮名自動マスク付）、確認モーダル制御（`window.confirm` 代替）、ライブ仮名モード状態と 5大実名漏洩ガード（`D-20`）の起動条件判定、3段階フォントサイズ（14/16/19px）およびテーマ状態、デスクトップ主要 CTA・モバイルボトムシート登録ドロワーのクイック登録アクション状態を調停する。
- **非責務 (Non-Responsibilities)**:
  - 仮名置換・無条件漏洩シールド判定ロジックそのものの実装（`D-19`, `D-20` へ委譲）
  - 事案データ変更・暗号化・外部通信
  - `window.alert` / `window.confirm` / `window.open` の使用（全面禁止）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type QuickActionKind =
  | 'upload-evidence'
  | 'new-document'
  | 'import-chat'
  | 'add-timeline-event'
  | 'add-transaction'
  | 'new-case';

export type QuickActionDestination =
  | {
      readonly kind: 'navigate';
      readonly section: WorkspaceSectionId;
      readonly subTab: WorkspaceSubTabId | null;
    }
  | {
      readonly kind: 'open-modal';
      readonly modal: 'new-case';
    };

export interface QuickActionDescriptor {
  readonly kind: QuickActionKind;
  readonly label: string;
  readonly description: string;
  readonly destination: QuickActionDestination;
}

export interface BackgroundTaskItem {
  readonly taskId: string;
  readonly displayLabel: string; // ライブ仮名時は D-20 で自動マスク済
  readonly percent: number | null; // null = indeterminate
  readonly processedCount?: number;
  readonly totalCount?: number;
  readonly status: 'running' | 'completed' | 'failed';
  readonly errorSummary?: string;
}

export interface ConfirmDialogRequest {
  readonly title: string;
  readonly description: string;
  readonly confirmLabel: string;
  readonly tone: 'primary' | 'danger';
  readonly onConfirm: () => Promise<void> | void;
}

export interface WorkspaceUiFeedbackState {
  readonly displayMode: NameDisplayMode;
  readonly fontSize: FontSizePreset;
  readonly rootFontPx: RootFontSizePx;
  readonly theme: ThemeMode;
  readonly activeTasks: readonly BackgroundTaskItem[];
  readonly pendingConfirmDialog: ConfirmDialogRequest | null;
  readonly safeDocumentTitle: string;
  readonly temporarilyRevealedEvidenceIds: readonly string[];
  readonly quickActionSheetOpen: boolean;
  readonly pendingQuickAction: QuickActionKind | null;
}

export type TrackedTaskProgressReporter = (
  percent: number | null,
  counts?: { readonly processed: number; readonly total: number },
  rawStepLabel?: string,
) => void;

export interface WorkspaceUiFeedbackOrchestrator {
  getState(): WorkspaceUiFeedbackState;
  setNameDisplayMode(mode: NameDisplayMode, activeCaseTitle?: string, mergedRules?: readonly PseudonymRule[]): void;
  evaluateThumbnailShield(evidenceId: string, mimeType: string, hasBurnedInRedactionPreview: boolean): ThumbnailShieldDecision;
  revealThumbnailTemporarily(evidenceId: string): void;
  setFontSize(preset: FontSizePreset): Result<void>;
  setTheme(theme: ThemeMode): void;
  beginTask(taskId: string, rawLabel: string): void;
  updateTaskProgress(
    taskId: string,
    percent: number | null,
    counts?: { readonly processed: number; readonly total: number },
    rawLabel?: string,
  ): void;
  finishTask(taskId: string, outcome: { readonly ok: true } | { readonly ok: false; readonly rawErrorMessage: string }): void;
  runTrackedTask<T>(
    rawLabel: string,
    executor: (reportProgress: TrackedTaskProgressReporter) => Promise<Result<T>>,
  ): Promise<Result<T>>;
  dismissFinishedTasks(): void;
  requestConfirmation(req: ConfirmDialogRequest): void;
  dismissConfirmation(): void;
  listQuickActions(): readonly QuickActionDescriptor[];
  openQuickActionSheet(): void;
  closeQuickActionSheet(): void;
  triggerQuickAction(kind: QuickActionKind): void;
  consumePendingQuickAction(): QuickActionKind | null;
}
```
- **入力 (Inputs)**: 実名/仮名モード切替（`NameDisplayMode`）、サムネイル一時解除要求、文字サイズ/テーマ設定（`ThemeMode`）、タスク進捗更新・追跡対象非同期クロージャ、確認モーダル要求、クイック登録アクション種別（`QuickActionKind`）。
- **出力 (Outputs)**: 仮名保護済 UI フィードバック状態（常設進捗バー・モーダル・タブタイトル・サムネイルぼかし判定・ルートフォントサイズ `14 | 16 | 19`・デスクトップ 1 主要 CTA / モバイルボトムシート登録ドロワー状態）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 規定 3 段階以外のフォントサイズ指定（`D-30.validateFontSizePreset` 検証）。
  - `EXTERNAL_IO_ERROR`: `runTrackedTask` 内の `executor` が予期せぬ例外を throw した際に境界捕捉して正規化返却（生エラーメッセージは仮名モード時に `D-20` でマスク）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（本オーケストレータが判定する条件）
- 現在の `displayMode` が `'pseudonym'` か `'real-name'` か（`D-20` へ外部コンテキスト boolean を渡さず、`O-05` 側で起動有無を判定する）。
- 対象証跡 ID が `temporarilyRevealedEvidenceIds` に含まれているか（`displayMode` 切替時に必ずリセット）。
- 実行中の非同期タスク数、確認モーダル表示有無、およびクイック登録ドロワー開閉状態。

### 3.2 内部不変条件（連携で保証する条件）
- `displayMode === 'pseudonym'` 中に登録・更新・失敗した全タスクの `displayLabel` と `errorSummary` は、状態へ格納する前に必ず `D-20.sanitizeOperationalText(rawText, mergedRules)` を通過させる（生実名の進捗/エラー露出ゼロ）。
- `displayMode === 'pseudonym'` 時は必ず `D-20.resolveNeutralDocumentTitle()` を `safeDocumentTitle` に適用し、`'real-name'` 時のみ `activeCaseTitle` を反映する。
- `setFontSize` およびコンストラクタ初期値 `initialFontSize` は `D-30.validateFontSizePreset` に委譲し、`fontSize` と `rootFontPx`（`14 | 16 | 19`）を常に一致させる（コンストラクタに不正/未指定の `initialFontSize` が渡された場合は安全既定値 `'medium-16'` / `16` へフォールバックする）。
- `runTrackedTask` は決定論的単調増加 `taskId` を採番し、空・空白のみの `rawLabel` は既定値 `'処理中'` へ正規化したうえで開始する。正常終了（`ok: true`）・ドメインエラー（`ok: false`）・予期せぬ例外（`throw`）のいずれの経路でも必ず `finishTask` を呼び出し、無限スピナー（`'running'` 放置）を絶対に発生させない。予期せぬ例外捕捉時は `code: 'EXTERNAL_IO_ERROR'` へ正規化し、**`task.errorSummary` と返却する `Result.error.message` の双方**を `displayMode === 'pseudonym'` 下で `D-20.sanitizeOperationalText` によりマスクする（空文字時は `'予期せぬエラーが発生しました。'`）。
- `dismissFinishedTasks` は `'completed'` および `'failed'` タスクのみを除去し、実行中（`'running'`）タスクを絶対に消去しない。
- `listQuickActions()` は `D-06` 正規型（`WorkspaceSectionId` / `WorkspaceSubTabId`）を用いた決定論的な 6 項目（`upload-evidence` → `evidence/originals`、`new-document` → `evidence/documents`、`import-chat` → `evidence/chats`、`add-timeline-event` → `timeline/timeline`、`add-transaction` → `payments/transactions`、`new-case` → `open-modal: 'new-case'`）を返す。
- `triggerQuickAction(kind)` は `pendingQuickAction = kind` を設定すると同時に `quickActionSheetOpen = false` へ遷移し、`consumePendingQuickAction()` は読み取りと同時に `null` へリセットする（二重発火防止）。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-06`（ナビゲーション先正規型 `WorkspaceSectionId` / `WorkspaceSubTabId` 参照）, `D-19`, `D-20`, `D-30`。
- **交換境界**: UI 状態管理ストア（React Context / Zustand / Jotai）やトースト通知表現を変更する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: 進捗バーや確認モーダル状態を `AppShell.tsx` や各画面のローカル `useState` へ分散させる案、Phase 1 で `livePseudonymMode` boolean をそのまま `D-20` へ引き渡していた設計、およびモバイルボトムシート登録ドロワーとデスクトップ主要 CTA を別々の状態管理にする案。
- **棄却理由**: 画面切替時の進捗消失・仮名マスク漏れを防ぐため `O-05` へ集約した。さらに Phase 2 リファクタリングで `D-20` を無条件の純粋プライバシー保護部品へ引き締めたのに合わせ、`displayMode: NameDisplayMode` およびサムネイル一時解除判定の外部コンテキスト管理を `O-05` へ正規配置し、`ThemeMode` も共通契約型へ統一した。
- **Wave 7 Phase 1 改定（REQ-079, REQ-080, REQ-081, REQ-083）**: デスクトップトップバー 1 主要 CTA とモバイルボトムシート登録ドロワーの単一制御モデル（`QuickActionKind` / `openQuickActionSheet` / `triggerQuickAction` / `consumePendingQuickAction`）、`D-30.validateFontSizePreset` への直結による `rootFontPx` 同期、および例外安全・無限スピナー防止の `runTrackedTask` / `dismissFinishedTasks` を契約追加。
- **Wave 7 Phase 3 リファクタリング記録（F-03）**: `QuickActionDescriptor.targetTab` の Dialect Drift を解消して `D-06` 正規型に基づく判別共用体 `QuickActionDestination` へ統一し、`runTrackedTask` 予期せぬ例外時の `Result.error.message` 仮名マスク保証・空 `rawLabel` 既定値・`initialFontSize` 安全フォールバック・§1/§4 同期を厳密化。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- **Wave 7 ステータス**: Phase 2 再監査 10/10 Pass 確定・Phase 8 検証済。
