# IF定義書: A-01 ClientBootstrapAndErrorBoundary

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `A-01`
- **所属抽象層**: `survival-arbiter`
- **プロジェクトサブ層**: `client-bootstrap`
- **目標契約ファイル**: `src/app/clientBootstrap.contract.ts`（実装: `src/main.tsx`, `src/App.tsx`）
- **選択理由**: ブラウザ実行環境の最上位エントリポイントであり、React ツリー全体で捕捉されなかった致命例外を受け止めて安全に復旧導線を提供する生存調停責務を担うため。
- **責務の要約**: PWA クライアントを起動し、未捕捉の致命例外を React Error Boundary で捕捉して安全な復旧導線を表示する。
- **非責務 (Non-Responsibilities)**:
  - 業務フロー判定・運用モード遷移制御（`O-01〜O-07` の責務）
  - 暗号演算・復号データ保持・ストレージ I/O
  - エラー画面への復号平文・鍵・API キーの出力

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface ClientBootstrapConfig {
  readonly rootElementId: string;
  readonly guestShareQueryParam: string; // default: "share"
}

export interface FatalRecoveryAction {
  readonly kind: 'reload-safe' | 'lock-and-clear-ram' | 'export-diagnostics-redacted';
}

export interface ClientErrorBoundaryProps {
  readonly onFatalCaptured?: (sanitizedErrorCode: string) => void;
  readonly onRecoveryAction: (action: FatalRecoveryAction) => void;
}

export interface ClientBootstrapBoundary {
  mount(config: ClientBootstrapConfig): void;
}
```
- **入力 (Inputs)**: マウント対象 DOM ルート ID、ゲスト共有 URL クエリパラメータ名、復旧アクションコールバック。
- **出力 (Outputs)**: マウント済み React アプリケーションルート。致命例外時は実名・鍵情報を一切含まない復旧 UI を描画。
- **想定内エラー (Result Errors)**: 生存調停層のため言語標準例外（React Error Boundary / `root` DOM 要素欠損時の起動時致命エラー）を捕捉・隔離する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- HTML ドキュメントに `rootElementId` に対応する要素が配置されていること。
- ブラウザが ES Modules および Web Crypto 実行環境を提供していること。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- `document.getElementById(rootElementId)` が `null` の場合は非 null アサーションで墜落させず明示的エラーを表示する。
- Error Boundary 捕捉時に画面・コンソールへ平文証跡・鍵・PII を出力しない。
- URL の `#key=` フラグメントをログや外部通信へ送信しない。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `VaultOrchestratorRuntime`（`VaultOrchestratorRuntimeFactory` により `O-01〜O-07`＋`B-06` をライブ組成し、`bindContextPorts` による動的コンテキスト接続および冪等 `dispose()` での即時 `o01Session.lockVaultImmediately()` Zeroize＋`cryptoWorker.terminateWorker()` による Worker 終了を提供）、`VaultProvider`（500行未満の薄い合成ルート）、UI Shell。
- **交換境界**: PWA フレームワーク（React / Vite）やクライアントホスティング起動方式を変更する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: `App.tsx` 内に認証分岐・検索ロジック・暗号復号を直接記述する案、および 8,499 行の単一 `vaultStore.tsx` 上で旧 `src/domain/*.ts` と `src/orchestrators/*` を二重並存させる案。
- **棄却理由**: 生存調停層へ業務調停やドメイン計算が混入すると、致命例外からの隔離とテスト可能性が失われるため。また二重構造を解消し、実稼働 UI が必ず `VaultOrchestratorRuntime` 経由で `O-01〜O-07`・`B-01〜B-14`・`D-01〜D-34` を単一経路で利用する構成へ統一した。
- **Wave 8 Phase 1 改定（REQ-086）**: `VaultOrchestratorRuntime` 組成契約および 7 ドメインスライス分解ルートとの接続を明文化。
- **Wave 8 Phase 3 リファクタリング（F-03 対応）**: `VaultOrchestratorRuntimeFactory`、`bindContextPorts`、`firebaseGateway > firebaseSdk > browserFirebaseSdkPort` 解決優先順位、DOM 非依存の既定フォールバックコンテキスト、および `dispose()` 冪等性・即時 RAM 鍵 Zeroize 契約を確定同期。
- **Wave 8 差し戻し Phase 3（F-04・F-05 修正）**: `vaultOrchestratorRuntime.contract.ts` の型インポート名（`CaseWorkspaceSessionPort`・`AiAndLegalContextPort`）および `dispose()` 契約記述の `B-01` 正規メソッド名（`cryptoWorker.terminateWorker()`）を完全同期。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- **Wave 8 ステータス**: Phase 1〜8 全工程完了（Phase 2 最終再監査 Pass → Phase 4〜8 全検証ゲート通過・確定 SSOT）。
