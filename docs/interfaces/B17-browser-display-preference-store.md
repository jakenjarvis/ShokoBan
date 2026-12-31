# IF定義書: B-17 BrowserDisplayPreferenceStore (Rev.1)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `B-17`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `adapters-storage`
- **対象要件**: `REQ-189`
- **目標契約ファイル**: `src/adapters/storage/browserDisplayPreferenceStore.contract.ts`
- **選択理由**: 未解錠時および起動直後のフラッシュ防止に必要な非機密 2 項目（`darkMode` / `fontSize`）の同期ローカル保存（ブラウザ `localStorage`）について、プライベートブラウジング制限・容量超過・破損 JSON・非ブラウザ環境例外を `B-02`（非同期 IndexedDB）や UI/ストアから隔離し、単一外部技術境界として型安全 `Result` 変換・単体検証可能にするため。
- **責務の要約**: `D-30` の正本キー（`DISPLAY_PREFERENCE_STORAGE_KEY`）および厳密 2 項目シリアライザ／パーサを用い、非機密表示プリファレンス（`darkMode`・`fontSize`）のみを同期 Key-Value ストレージ（既定はブラウザ `localStorage`）へ読み書き・消去する。
- **非責務 (Non-Responsibilities)**:
  - 事案名・パスフレーズ・暗号鍵・個人名 PII・暗号化チャンクの保存（絶対禁止）
  - 暗号化金庫（`GlobalVaultPayload`）との優先順位解決・同期タイミング制御（`vaultStore` / `useSessionSlice` / `useSyncSlice` の責務）
  - `document.documentElement` へのクラス・CSS 変数適用（`useUiFeedbackSlice` の責務）
  - IndexedDB の非同期暗号化保存（`B-02` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export interface KeyValueStoragePort {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface BrowserDisplayPreferenceStoreDeps {
  readonly storage?: KeyValueStoragePort | null;
  readonly storageKey?: string;
}

export interface BrowserDisplayPreferenceStore {
  load(): Result<LocalDisplayPreferences | null>;
  loadOrDefault(): LocalDisplayPreferences;
  save(prefs: LocalDisplayPreferences): Result<void>;
  clear(): Result<void>;
}
```
- **入力 (Inputs)**: 任意注入の同期 `KeyValueStoragePort`（省略時は利用可能な `globalThis.localStorage` を安全解決）、任意 `storageKey`（省略時は `D-30` `DISPLAY_PREFERENCE_STORAGE_KEY`）、保存対象の `LocalDisplayPreferences`（`{ darkMode: boolean; fontSize: 'sm' | 'md' | 'lg' }`）。
- **出力 (Outputs)**:
  - `load()`: キー未存在時は `ok(null)`、有効保存時は正規化済 `ok({ darkMode, fontSize })`。
  - `loadOrDefault()`: 例外を一切投げずに有効保存値または `DEFAULT_LOCAL_DISPLAY_PREFERENCES`（`{ darkMode: false, fontSize: 'md' }`）の新規コピーを返却。
  - `save(prefs)`: `ok(undefined)`。
  - `clear()`: `ok(undefined)`。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空/空白のみの `storageKey`（`field: 'storageKey'`）、`save` 時の不正 `LocalDisplayPreferences`（`D-30` の `field: 'preferences' | 'darkMode' | 'fontSize'` を透過）、`load` 時の空文字 `""` を含む破損 JSON・非 boolean `darkMode`・不正 `fontSize`・プロトタイプ汚染・1024 文字超過（`D-30` の `field` を透過）。
  - `QUOTA_EXCEEDED`: ストレージ書込時の `QuotaExceededError`（`DOMException` または同種エラー）。
  - `EXTERNAL_IO_ERROR`: ストレージ非対応（`storage === null` / SSR / ブラウザ制限）、`SecurityError`、その他読書き/削除時の外部例外。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 未解錠時の表示設定変更、新規金庫作成時の初期値継承、既存金庫解錠時の暗号化設定からの同期の順序・優先順位判断は呼び出し元（`vaultStore` / `useSessionSlice` / `useSyncSlice`）が行うこと。
- ブラウザ `document.documentElement` への `dark` クラス・`--app-font-size` 反映は UI フィードバック層が行うこと。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- **ゼロ PII / 非機密 2 項目厳格限定**: `save(prefs)` は必ず `D-30.serializeLocalDisplayPreferences(prefs)` を経由し、実行時に入力オブジェクトへ余剰・機密プロパティが付与されていても `darkMode` と `fontSize` の 2 項目以外は 1 バイトもストレージへ書き込まない。
- **単一キー隔離 ＆ `storageKey` 境界**: `storageKey` が明示指定された場合はトリム後非空であることを検証し、空または空白のみの場合はストレージへ触れず `load` / `save` / `clear` で `err('INVALID_INPUT', ..., 'storageKey')` を返し、`loadOrDefault()` は安全既定値（`DEFAULT_LOCAL_DISPLAY_PREFERENCES` の新規コピー）を返す。有効時は正本定数 `DISPLAY_PREFERENCE_STORAGE_KEY`（または明示指定キー）のみへアクセスし、他のローカルストレージキーへ一切干渉しない。
- **例外ゼロ境界**: `localStorage` アクセス時の `SecurityError`・`QuotaExceededError`・未定義環境エラーをすべて捕捉し、`load`/`save`/`clear` は型安全 `Result`、`loadOrDefault` は安全既定値へ変換する（未捕捉例外ゼロ）。
- **読込時サニタイズ ＆ `null` 対 `""` の厳密区別**: `load()` は `storage.getItem(key) === null`（未保存）のときのみ `ok(null)` を返す。`getItem(key)` が空文字 `""` を含む非 `null` 文字列を返した場合は必ず `D-30.parseLocalDisplayPreferencesJson` を経由し、破損 JSON・空文字・プロトタイプ汚染ペイロードを `INVALID_INPUT` で拒否する（`loadOrDefault()` は `load()` の非 `ok` または `null` すべてで既定値の新規コピーを返却）。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-30`（`VaultConfigPolicy`・`DISPLAY_PREFERENCE_STORAGE_KEY`・`DEFAULT_LOCAL_DISPLAY_PREFERENCES`）。
- **交換境界**: 将来的にデスクトップ版（Electron/Tauri 設定ファイル）やブラウザ拡張ストレージへ表示設定保存先を切り替える場合に本アダプタのみ交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① `vaultStore.tsx` / `useSyncSlice.ts` 内で直接 `window.localStorage.getItem/setItem` と `JSON.parse/stringify` を直書きする案。② `B-02`（`IndexedDbVaultStore`）へ `localStorage` 操作を混在させる案。
- **棄却理由**: ① では `SecurityError`/`QuotaExceededError`/破損値・PII 非保存保証の境界テストがグローバルモック依存となり脆弱化する。② は非同期 IndexedDB と同期 `localStorage` の異種技術が 1 部品へ混在し、起動直後の同期初期化（白画面チラつき防止）も損なう。1 外部技術＝1 境界アダプタ原則に基づき `B-17` として独立設計し、検証・正規化ロジックは `D-30` Rev.6 へ委譲した。
- **v2.6 Phase 3 リファクタリング記録（F-02 解消）**: 明示空 `storageKey` の `INVALID_INPUT`（`field: 'storageKey'`）および `loadOrDefault()` の安全既定値フォールバック、ならびに `getItem(key) === null`（未保存 `ok(null)`）と `getItem(key) === ''`（空文字破損 `INVALID_INPUT`）の厳密な境界を明文化した。

## 6. ステータス（v2.6 Rev.1）
- **現在フェーズ**: v2.6 Rev.1 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
