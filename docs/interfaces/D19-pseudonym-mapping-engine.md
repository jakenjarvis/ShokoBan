# IF定義書: D-19 PseudonymMappingEngine (Rev.2)

> 共通型定義: [`00-common-contracts.md`](./00-common-contracts.md) / 責務原本: [`docs/RESPONSIBILITY_DESIGN.md`](../RESPONSIBILITY_DESIGN.md)

## 1. 基本属性
- **部品ID**: `D-19`
- **所属抽象層**: `pure-logic-boundary`
- **プロジェクトサブ層**: `domain-privacy`
- **目標契約ファイル**: `src/domain/privacy/pseudonymMappingEngine.contract.ts`
- **選択理由**: 共通/事案 PII 辞書の優先合成・最長一致単一パス置換・AI 往復トークン復元・残存 PII 検知・共通⇄事案および事案A⇄事案B の仮名ルール移設/複製/編集の整合性は、実名漏洩を防ぐ最優先セキュリティ純粋ロジックであるため。
- **責務の要約**: 共通/事案 PII 辞書と人物マスタ（事案側優先）を合成し、最長一致単一パス置換・AI 送受信トークン往復復元・残存 PII 警告検知、共通⇄事案および事案A⇄事案B 間の仮名ルール移設/独立複製、およびルール安全更新（重複・空文字拒否）を行う。
- **非責務 (Non-Responsibilities)**:
  - BYO-AI 通信（`B-08` の責務）
  - タブタイトル・サムネイルぼかし・URL 監査などライブ画面 5大ガード判定（`D-20` の責務）

## 2. 契約 (Contract)
### 2.1 シグネチャ
```ts
export type PseudonymRuleCategory =
  | 'unset'
  | 'person'
  | 'org'
  | 'address'
  | 'phone'
  | 'email'
  | 'bank'
  | 'bank-account'
  | 'account-id'
  | 'property-vehicle'
  | 'case-ref'
  | 'other';

export interface PseudonymRule {
  readonly id: string;
  readonly sourceText: string; // 実名・口座番号・住所等（非空）
  readonly replacementText: string; // 例: "相手方A", "[銀行口座1]"
  readonly category: PseudonymRuleCategory;
  readonly scope: VaultScope;
}

export interface ResidualPiiWarning {
  readonly kind: 'phone' | 'email' | 'bank-account' | 'postal-code' | 'my-number-like';
  readonly maskedPreview: string;
  readonly index: number;
}

export interface AiRoundTripTokenSession {
  readonly maskedPrompt: string;
  readonly tokenToOriginalMap: Readonly<Record<string, string>>;
  readonly residualWarnings: readonly ResidualPiiWarning[];
}

export interface ActorOverrideInput {
  readonly actorId: string;
  readonly realName: string;
  readonly globalAliasName: string;
  readonly globalRoleLabel: string;
  readonly caseAliasNameOverride?: string;
  readonly caseRoleLabelOverride?: string;
}

export interface ResolvedActorPresentation {
  readonly actorId: string;
  readonly effectiveAliasName: string;
  readonly effectiveRoleLabel: string;
  readonly hasAliasOverride: boolean;
  readonly hasRoleOverride: boolean;
}

export type PseudonymRuleMigrationInput =
  | {
      readonly direction: 'global-to-case' | 'case-to-global';
      readonly mode: 'move';
      readonly ruleId: string;
      readonly globalRules: readonly PseudonymRule[];
      readonly caseRules: readonly PseudonymRule[];
    }
  | {
      readonly direction: 'global-to-case' | 'case-to-global';
      readonly mode: 'independent-copy';
      readonly ruleId: string;
      readonly globalRules: readonly PseudonymRule[];
      readonly caseRules: readonly PseudonymRule[];
      readonly allocatedCopyRuleId: string; // 非空・global/case 双方の既存 ID と非衝突
    };

export interface PseudonymRuleMigrationOutcome {
  readonly nextGlobalRules: readonly PseudonymRule[];
  readonly nextCaseRules: readonly PseudonymRule[];
  readonly migratedRule: PseudonymRule;
  readonly mode: 'move' | 'independent-copy';
}

export type CaseToCasePseudonymRuleMigrationInput =
  | {
      readonly mode: 'move';
      readonly ruleId: string;
      readonly sourceCaseRules: readonly PseudonymRule[];
      readonly targetCaseRules: readonly PseudonymRule[];
    }
  | {
      readonly mode: 'independent-copy';
      readonly ruleId: string;
      readonly sourceCaseRules: readonly PseudonymRule[];
      readonly targetCaseRules: readonly PseudonymRule[];
      readonly allocatedCopyRuleId: string; // 非空・source/target 双方の既存 ID と非衝突
    };

export interface CaseToCasePseudonymRuleMigrationOutcome {
  readonly nextSourceCaseRules: readonly PseudonymRule[];
  readonly nextTargetCaseRules: readonly PseudonymRule[];
  readonly migratedRule: PseudonymRule;
  readonly mode: 'move' | 'independent-copy';
}

export interface PseudonymRulePatch {
  readonly sourceText?: string;
  readonly replacementText?: string;
  readonly category?: PseudonymRuleCategory;
}

export interface PseudonymMappingEngine {
  mergeRules(
    globalRules: readonly PseudonymRule[],
    caseRules: readonly PseudonymRule[],
  ): Result<readonly PseudonymRule[]>;
  applyPseudonyms(
    inputText: string,
    mergedRules: readonly PseudonymRule[],
  ): Result<{ readonly outputText: string; readonly replacementCount: number; readonly residualWarnings: readonly ResidualPiiWarning[] }>;
  tokenizeForAiRoundTrip(
    inputText: string,
    mergedRules: readonly PseudonymRule[],
  ): Result<AiRoundTripTokenSession>;
  restoreAiTokens(
    aiResponseText: string,
    tokenToOriginalMap: Readonly<Record<string, string>>,
  ): Result<string>;
  detectResidualPii(text: string): readonly ResidualPiiWarning[];
  resolveActorCaseOverride(input: ActorOverrideInput): Result<ResolvedActorPresentation>;
  applyRuleScopeMigration(input: PseudonymRuleMigrationInput): Result<PseudonymRuleMigrationOutcome>;
  applyCaseToCaseRuleMigration(
    input: CaseToCasePseudonymRuleMigrationInput,
  ): Result<CaseToCasePseudonymRuleMigrationOutcome>;
  updateRuleInList(
    rules: readonly PseudonymRule[],
    ruleId: string,
    patch: PseudonymRulePatch,
  ): Result<readonly PseudonymRule[]>;
}
```
- **入力 (Inputs)**: 共通/事案ルール一覧、対象テキスト、AI 応答テキスト、往復トークンマップ、共通人物への事案別仮名・役割上書き指定（`ActorOverrideInput`）、共通⇄事案移設入力（`PseudonymRuleMigrationInput`）、事案A⇄事案B 移設入力（`CaseToCasePseudonymRuleMigrationInput`）、または既存ルール編集パッチ（`PseudonymRulePatch`）。
- **出力 (Outputs)**: 事案優先・最長順合成ルール、単一パス置換済テキスト、AI 往復トークンセッション、復元済テキスト、残存 PII 警告配列、事案別上書き適用後の人物表示定義、共通⇄事案移設結果、事案A⇄事案B 移設結果、または更新済ルール配列。
- **想定内エラー (Result Errors)**:
  - `INVALID_INPUT`: 空の `sourceText` または空の `replacementText`、トークン形式衝突、空の `actorId` または空の `realName`、空 `ruleId`、`mode === 'independent-copy'` 時の空 `allocatedCopyRuleId`、未知の `direction`/`mode`/`category`、パッチの全フィールド未指定、または移設/更新対象ルールの `sourceText`/`replacementText` がトリム後空文字。
  - `NOT_FOUND`: 移設元または編集対象配列に `ruleId` が存在しない。
  - `DUPLICATE_ENTITY`: 移設先または同一配列の他ルールに同一 `sourceText`（トリム後完全一致）が既に存在する場合、`mode === 'move'` 時に移設先配列へ同一 `id` が既存する場合、または `mode === 'independent-copy'` 時に `allocatedCopyRuleId` が元/先いずれかの既存 ID と衝突する場合。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（呼び出し元が保証すべき事前条件）
- 仮名化を適用するユースケース（ライブ仮名表示・仮名出力・BYO-AI 送信）であること。
- `global-to-case` 移設時の他事案参照ガード（`D-04`）、`case-to-case` 時の移設元/移設先事案 ID が異なること（`sourceCaseId !== targetCaseId`）、ユーザー確認承認、および `GLK ⇄ CK` / `CK_A ⇄ CK_B` 再暗号化永続化は呼び出し元（`O-02`）が担うこと。

### 3.2 内部不変条件（部品内部で検証・保証すべき条件）
- 同一 `sourceText` が共通辞書と事案辞書の双方にある場合、必ず **事案側ルールを優先** する。
- 置換は必ず **最長一致（`sourceText.length` 降順）かつ単一パス（1走査）** で行い、部分一致による誤置換（例：「株式会社山田」と「山田」）および置換後文字列の再置換（A→B→C 連鎖）を構造的に防止する。
- 正規表現特殊文字を含む `sourceText` を安全にリテラルエスケープする。
- 置換後に残存する日本の電話番号・メールアドレス・郵便番号・銀行口座番号様パターンを `detectResidualPii` で必ず警告する。
- `category` は `PseudonymRuleCategory` 12 種（`'unset'`・`'other'`・`'account-id'`・`'property-vehicle'`・`'case-ref'` および既存互換 `'bank'`/`'bank-account'`）のみ受理する。
- `resolveActorCaseOverride` は `actorId`/`realName` 空文字を `INVALID_INPUT` で拒否し、空白のみの上書き指定は未指定扱いで共通値へフォールバックし、事案上書きの有無（`hasAliasOverride`/`hasRoleOverride`）を正確に返す。
- `applyRuleScopeMigration` および `applyCaseToCaseRuleMigration` は決定論的順序で検証・変換し、入力配列を一切破壊変更しない：
  1. 方向・`mode`・`ruleId`（`'independent-copy'` 時は `allocatedCopyRuleId.trim()` 非空）を検証（違反は `INVALID_INPUT`）。
  2. 移設元配列から `id === ruleId` を検索（不在は `NOT_FOUND`）。
  3. 移設元ルールの `sourceText.trim()` / `replacementText.trim()` 非空および有効 `category` を検証（違反は `INVALID_INPUT`）。
  4. ID 衝突検証（`'independent-copy'` は元/先双方、`'move'` は移設先配列と照合し衝突時は `DUPLICATE_ENTITY`）。
  5. 移設先配列の `sourceText.trim()` 一致重複検証（重複時は `DUPLICATE_ENTITY`）。
  6. 移設先 `scope`（`applyCaseToCaseRuleMigration` では常に `'case'`）を正規化した `migratedRule` を生成し、`'move'` では移設元から除去して移設先末尾へ追加、`'independent-copy'` では移設元を無傷保持したまま移設先末尾へ追加する。
- `updateRuleInList(rules, ruleId, patch)` は `ruleId` 空文字・全フィールド未指定・更新後 `sourceText`/`replacementText` 空文字・未知 `category` を `INVALID_INPUT`、対象不在を `NOT_FOUND`、同一配列の別ルールとの `sourceText.trim()` 重複を `DUPLICATE_ENTITY` で拒否し、配列順序と `scope` を保ったまま対象要素のみ非破壊置換する。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: なし。
- **交換境界**: 日本語固有表現抽出（NER）ベースの残存 PII 検知器へ拡張・交換する場合に交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① ルール配列を `for` ループで順次 `replaceAll` する簡易実装、および事案別人物上書きロジックを UI コンポーネント内へ散在させる案。② 非人物 PII ルールの `GLK ⇄ CK` 移設時の配列更新・重複検証を `vaultStore.tsx` のステート更新関数へ直書きする案。③ Phase 1 初版の `allocatedCopyRuleId?: string` オプショナル同居案。④ 事案A⇄事案B 仮名ルール移設やインライン編集を横断UI側だけで配列操作する案。
- **棄却理由**: ① 順次 `replaceAll` の連鎖置換バグ防止のため単一パス最長一致を不変条件とし、事案別人物上書きも `D-19` へ集約した。② Wave 4 Phase 1（REQ-020）で仮名ルール移設の純粋整合検証を `D-19` へ収容した。③ Wave 4 Phase 3（F-01）で判別共用体へ正規化した。④ v1.6 Rev.2（REQ-112, REQ-120）で `PseudonymRuleCategory` 12種拡張、`applyCaseToCaseRuleMigration`、`updateRuleInList` を `D-19` へ統合し、横断仮名ルール画面のすべての操作を単一の純粋契約で検証可能とした。

## 6. ステータス（v1.6 Rev.2）
- **現在フェーズ**: v1.6 Rev.2 Phase 3（IFリファクタリング完了・Phase 2 再監査待ち）。
