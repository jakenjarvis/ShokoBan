# IF定義書: D-32 PwaInstallPolicy

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-32`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-config`
- **目標契約ファイル**: `src/domain/config/pwaInstallPolicy.contract.ts`
- **選択理由**: Android（Chrome / Edge / Samsung Internet / Firefox / アプリ内WebView）および iOS・iPadOS（Safari / Chrome / Firefox / アプリ内WebView）・デスクトップ環境における PWA インストール案内判定を、DOM / `window.navigator` / `beforeinstallprompt` イベント管理から分離し、純粋関数として網羅的に単体検証できるようにするため。
- **責務の要約**: 明示的に渡された環境スナップショット（`userAgent`, `maxTouchPoints`, `isStandalone`, `hasNativeInstallPrompt`）からプラットフォーム種別・ブラウザ種別を分類し、既インストール判定・ネイティブプロンプト利用可否・Android/iOS/iPadOS別マニュアル導入手順を判別共用体 `PwaInstallGuidance` として決定論的に解決する。
- **非責務 (Non-Responsibilities)**:
  - `window.navigator` / `window.matchMedia` の参照および `beforeinstallprompt` / `appinstalled` イベント購読（`src/hooks/usePWAInstall.ts` の責務）
  - インストールボタン・案内モーダルの描画およびモーダル開閉状態管理（`src/components/PwaInstallControl.tsx` の責務）
  - 金庫運用設定・Argon2id・フォントサイズ・BYO Firebase 設定検証（`D-30` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type PwaPlatformKind = 'android' | 'ios' | 'ipados' | 'desktop' | 'unknown';

export type PwaBrowserKind = 'chromium' | 'safari' | 'firefox' | 'in-app-webview' | 'other';

export interface PwaEnvironmentClassification {
  readonly platform: PwaPlatformKind;
  readonly browser: PwaBrowserKind;
}

export interface PwaEnvironmentSnapshot {
  readonly userAgent: string;
  readonly maxTouchPoints: number;
  readonly isStandalone: boolean;
  readonly hasNativeInstallPrompt: boolean;
}

export type PwaInstallGuidance =
  | {
      readonly status: 'installed';
      readonly platform: PwaPlatformKind;
    }
  | {
      readonly status: 'native-prompt';
      readonly platform: PwaPlatformKind;
      readonly browser: PwaBrowserKind;
      readonly buttonLabel: string;
      readonly guideTitle: string;
      readonly steps: readonly string[];
      readonly note: string;
    }
  | {
      readonly status: 'manual-guide';
      readonly platform: 'android' | 'ios' | 'ipados';
      readonly browser: PwaBrowserKind;
      readonly buttonLabel: string;
      readonly guideTitle: string;
      readonly steps: readonly string[];
      readonly note: string;
    }
  | {
      readonly status: 'unavailable';
      readonly platform: 'desktop' | 'unknown';
      readonly browser: PwaBrowserKind;
    };

export interface PwaInstallPolicy {
  classifyEnvironment(
    userAgent: string,
    maxTouchPoints: number,
  ): Result<PwaEnvironmentClassification>;
  resolveInstallGuidance(snapshot: PwaEnvironmentSnapshot): Result<PwaInstallGuidance>;
}
```
- **入力 (Inputs)**:
  - `userAgent`: ブラウザ UA 文字列（空文字許容、非文字列は拒否）。
  - `maxTouchPoints`: 端末の最大タッチ点数（`0` 以上の整数のみ許容）。
  - `snapshot`: 上記に加えて `isStandalone`（スタンドアロンPWA起動中か）および `hasNativeInstallPrompt`（ブラウザがネイティブインストールプロンプトを保持しているか）を含む環境スナップショット。
- **出力 (Outputs)**:
  - `classifyEnvironment`: `{ platform, browser }`。
  - `resolveInstallGuidance`: 判別共用体 `PwaInstallGuidance`（`installed` / `native-prompt` / `manual-guide` / `unavailable`）。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`:
    - `snapshot` が非オブジェクトまたは `null`（`field: 'snapshot'`）
    - `userAgent` が文字列以外（`field: 'userAgent'`）
    - `maxTouchPoints` が負数・非整数・`NaN`・`Infinity`（`field: 'maxTouchPoints'`）
    - `isStandalone` が真偽値以外（`field: 'isStandalone'`）
    - `hasNativeInstallPrompt` が真偽値以外（`field: 'hasNativeInstallPrompt'`）

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 呼び出し元（`usePWAInstall` / UI 層）が `navigator.userAgent`、`navigator.maxTouchPoints`、`matchMedia('(display-mode: standalone)')` / `navigator.standalone`、`beforeinstallprompt` 捕捉有無からスナップショットを収集して渡すこと。
- どの画面位置（デスクトップサイドバー、モバイル上部帯、初回/ロック画面）に表示するか、案内モーダルを開くか閉じるかは UI 層が決定する。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
1. **厳格入力検証**:
   - 非文字列 `userAgent`、負数/非整数/非有限 `maxTouchPoints`、非真偽値フラグ、非オブジェクト `snapshot` はすべて `INVALID_INPUT`（該当 `field` 付）で拒否する。
2. **決定論的プラットフォーム分類優先順位**:
   - **最優先除外**: `Windows Phone` を含む UA は互換トークン（`Android` / `like iPhone OS` 等）を含むため、`android` / `ios` / `ipados` と誤分類せず `unknown` とする。
   - `android`: `Android` を含む UA（`Linux` を併記する Android UA を確実に `android` と判定する）。
   - `ios`: `iPhone` または `iPod` を含む UA（`like Mac OS X` を併記し `maxTouchPoints > 1` を持つ実機 iPhone を確実に `ios` と判定するため、iPadOS ヒューリスティックより前に評価する）。
   - `ipados`: `iPad` を含む UA、または `Macintosh` を含み `maxTouchPoints > 1` である UA（iPadOS 13+ デスクトップモード UA 対応）。
   - `desktop`: `Windows NT` / `Macintosh` / `Mac OS X` / `Linux` / `CrOS` を含む UA（上記非該当時）。
   - `unknown`: 上記いずれにも該当しない UA（空文字含む）。
3. **決定論的ブラウザ分類優先順位**:
   - `in-app-webview`: 代表的アプリ内ブラウザ/WebView 識別子（`Line/`, `FBAN`, `FBAV`, `Instagram`, `MicroMessenger`, `Twitter`, `Slack`, `TikTok`, `;\s*wv[;)]`）を含む UA、または `ios`/`ipados` 上で `AppleWebKit` を含み `Safari/` および `CriOS`/`FxiOS`/`EdgiOS`/`OPiOS` を含まない UA。
   - `firefox`: `Firefox/` または `FxiOS/` を含み `Seamonkey/` を含まない UA。
   - `chromium`: `Chrome/` / `CriOS/` / `Edg/` / `EdgA/` / `EdgiOS/` / `SamsungBrowser/` / `OPR/` / `OPiOS/` / `Brave` を含む UA。
   - `safari`: 上記非該当で `Safari/` を含む UA。
   - `other`: 上記いずれにも該当しない UA。
4. **案内ステータス解決優先順位（不正状態の型レベル排除）**:
   - 最優先: `isStandalone === true` のときは、`hasNativeInstallPrompt` の値にかかわらず必ず `{ status: 'installed', platform }` を返す。
   - 第2優先: `isStandalone === false` かつ `hasNativeInstallPrompt === true` のときは `{ status: 'native-prompt', platform, browser, buttonLabel, guideTitle, steps, note }` を返す（プロンプト却下・再操作時のためのフォールバック手順として、`android`/`ios`/`ipados` は各 OS/ブラウザ別手順を、`desktop`/`unknown` はアドレスバー右端のインストールアイコンまたはブラウザメニューの「インストール」を選ぶ手順を併載する）。
   - 第3優先: `isStandalone === false` かつ `hasNativeInstallPrompt === false` で、`platform` が `'android' | 'ios' | 'ipados'` のときは必ず `{ status: 'manual-guide', platform, browser, buttonLabel, guideTitle, steps, note }` を返す：
     - **Android (`chromium`)**: ブラウザメニュー（`⋮` 等）から「アプリをインストール」または「ホーム画面に追加」を選ぶ手順。
     - **Android (`firefox`)**: Firefox メニュー（`⋮`）から「インストール」または「ホーム画面に追加」を選ぶ手順。
     - **Android (`in-app-webview` / `other`)**: Chrome 等の標準ブラウザで開き直したうえでメニューからインストールする手順。
     - **iOS / iPadOS (`safari`)**: Safari の共有ボタンから「ホーム画面に追加」→「追加」を選ぶ手順。
     - **iOS / iPadOS (`in-app-webview` / `chromium` / `firefox` / `other`)**: Safari で開いて共有ボタンから「ホーム画面に追加」を選ぶ手順（Chrome/Edge 等の共有メニュー案内を含む）。
   - 第4優先: `isStandalone === false` かつ `hasNativeInstallPrompt === false` で、`platform` が `'desktop' | 'unknown'` のときは `{ status: 'unavailable', platform, browser }` を返す。
5. **案内文言の非空保証**:
   - `status === 'native-prompt'` および `status === 'manual-guide'` の返却値では、`buttonLabel` / `guideTitle` / `note` がすべて非空文字列であり、`steps` は 2 件以上の非空手順配列であることを保証する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし（完全純粋・ゼロ I/O）。
- **交換境界**: 将来的な OS 仕様変更（iPadOS/Android 新ブラウザ、新 WebView 識別子、文言多言語化等）時に本部品のみ改修・差し替え可能。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**:
  1. `D-30 VaultConfigPolicy` へ PWA インストール案内判定を追加する案。
  2. `src/hooks/usePWAInstall.ts` や `AppShell.tsx` 内に直接 UA 正規表現分岐と手順文言をハードコードする案。
- **棄却理由**:
  1. `D-30` は金庫暗号・安全下限・運用モード設定の責務であり、OS/ブラウザ別 PWA 導入案内とは変更理由もドメイン概念も異なる（`RESPONSIBILITY_ALLOCATION.md` §5・§13）。
  2. Hook/UI 内へ直接記述すると、DOM や `beforeinstallprompt` モックなしでは Android / iOS / iPadOS / WebView / Firefox / standalone の組み合わせを網羅検証できなくなるため、独立した純粋ポリシー部品 `D-32` として分離した。
- **Phase 3 リファクタリング記録（F-01〜F-04）**:
  - `F-01`: 実機 iPhone UA（`iPhone; CPU iPhone OS ... like Mac OS X` ＋ `maxTouchPoints > 1`）が iPadOS へ誤分類されないよう、`ios` 判定を `ipados` ヒューリスティックより前に移動し、iPadOS デスクトップモード判定を `Macintosh` ＋ `maxTouchPoints > 1` に限定した。
  - `F-02`: Android WebView 検出パターンを `;\s*wv[;)]` へ厳密化した。
  - `F-03`: 互換トークン（`Android` / `like iPhone OS`）を含む `Windows Phone` UA を最優先で `unknown` へ隔離する規約を追加した。
  - `F-04`: `desktop` / `unknown` の `native-prompt` フォールバック手順仕様を明文化した。

## 6. Phase 2 完了ゲート（IF設計・監査 QUICK CHECK）
- **ステータス**: Phase 2 再監査 10/10 Pass 確定・Phase 8 検証済。
