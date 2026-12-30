# IF定義書 U-02: EntityFullEditorForm（全11種エンティティ完全属性編集フォーム・Rev.5）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/entityFullEditorForm.contract.ts`

## 1. 基本属性
- **責務ID**: `U-02`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-145`, `REQ-146`, `REQ-151`, `REQ-155`, `REQ-156`, `REQ-167`, `REQ-170`, `REQ-173`, `REQ-174`, `REQ-178`, `REQ-179`
- **選択理由（なぜ独立部品か）**: キャンバス上のノードダブルクリック・各視点ビューの編集ボタン・人物ディレクトリから起動される編集フォームは、全 11 種エンティティのユーザー生成・AI 生成属性および全 9 種共通の統一日時・相対時期表現（`temporalExpression`）を 1 項目も欠落なく編集可能にする中核入力契約であり、種別ごとに独立した不変項目（原本ハッシュ等）と可変項目を厳密管理する必要があるため。
- **責務の要約**: 判別共用体 `EntityFullEditorDraft`（全 11 種：`fact` / `context` / `claim` / `actor` / `evidence` / `document` / `message` / `agreement` / `transaction` / `deadline` / `law`）に対する全編集フィールド・**全 9 種（`actor`/`law` 除く）共通の `U-16`（`UnifiedTemporalExpressionPicker`）委譲時期入力**・案 A 関与人物チップ選択・不変メタデータ読取専用表示・保存/キャンセル/論理削除操作を `U-15`（`HumanFirstEntityTitle`）委譲の「タイトル最優先・ID 控えめ」表示で純粋描画する。
- **非責務**: ストア更新・監査履歴（`auditHistory[]`）追記処理・時系列関連エッジ双方向同期（`O-07`）・暗号化保存・モーダレス窓の配置管理（上位コンテナ、`U-11`、`O-02`、`O-07` の責務）。

## 2. 契約 (Contract)
```ts
export interface EntityEditorActorOption {
  readonly actorId: string;
  readonly displayName: string;
  readonly roleLabel: string;
}

export interface EntityEditorTemporalAnchorOption {
  readonly refId: string;
  readonly title: string;
  readonly kindLabel: string;
  readonly dateSummary?: string | null;
}

export interface EntityEditorCatalogs {
  readonly contextCategories: readonly CatalogOption<ContextCategory>[];
  readonly deadlineCategories: readonly LegalDeadlineCategoryCatalogEntry[];
  readonly actorKinds: readonly CatalogOption<AiActorKind>[];
  readonly evidenceCategories: readonly CatalogOption<AiEvidenceCategory>[];
  readonly transactionKinds: readonly CatalogOption<AiTransactionKind>[];
  readonly scheduleTypes: readonly CatalogOption<PaymentScheduleType>[];
  readonly claimSides: readonly CatalogOption<ClaimSide>[];
  readonly admissionStatuses: readonly CatalogOption<ClaimAdmissionStatus>[];
  readonly timePrecisions: readonly CatalogOption<TimePrecision>[];
  readonly temporalExpressionKinds?: readonly CatalogOption<TemporalExpressionKind>[];
  readonly temporalBoundKinds?: readonly CatalogOption<TemporalBoundKind>[];
}

export type EntityFullEditorDraft =
  | { readonly kind: 'fact'; /* refId, title, description, occurredAt, precision, temporalExpression?, involvedActorIds, linkedRefs, editReason */ }
  | { readonly kind: 'context'; /* refId, title, description, category, periodNote, temporalExpression?, involvedActorIds, linkedRefs */ }
  | { readonly kind: 'claim'; /* refId, title, description, side, admissionStatus, referenceDateYmd, temporalExpression?, rebuttalNote, involvedActorIds, linkedRefs */ }
  | { readonly kind: 'actor'; /* refId, displayName, roleLabel, actorKind, parentActorId, bankAccountMemo, notes, aliasDisplayName */ }
  | { readonly kind: 'evidence'; /* refId, title, description, category, groupKey, branchIndex, temporalExpression?, involvedActorIds, linkedRefs, fileNameReadOnly, sha256ReadOnly, sha512ReadOnly, mimeTypeReadOnly, recordedAtIsoReadOnly */ }
  | { readonly kind: 'document'; /* refId, title, description, bodyMarkdown, temporalExpression?, involvedActorIds, linkedRefs */ }
  | { readonly kind: 'message'; /* refId, title, memo, actorId, temporalExpression?, involvedActorIds, linkedRefs, senderRawReadOnly, bodyReadOnly, occurredAtIsoReadOnly, fingerprintReadOnly */ }
  | { readonly kind: 'agreement'; /* refId, title, description, startDateYmd, maturityDateYmd, scheduleType, amountYen, totalInstallments, dueDayOfMonth, annualInterestRateBps, payerActorId, payeeActorId, temporalExpression?, involvedActorIds, linkedRefs */ }
  | { readonly kind: 'transaction'; /* refId, title, transactionKind, amountYen, dueDateYmd, actualDateYmd, payerActorId, payeeActorId, memo, temporalExpression?, involvedActorIds, linkedRefs */ }
  | { readonly kind: 'deadline'; /* refId, title, description, category, dueDateYmd, lawRef, completed, temporalExpression?, involvedActorIds */ }
  | { readonly kind: 'law'; /* refId, title, description, lawTitle, lawNum, articleNum, excerpt, officialAttributionReadOnly, involvedActorIds, linkedRefs */ };

export interface EntityFullEditorFormProps {
  readonly draft: EntityFullEditorDraft;
  readonly availableActors: readonly EntityEditorActorOption[];
  readonly availableTemporalAnchors?: readonly EntityEditorTemporalAnchorOption[];
  readonly catalogs: EntityEditorCatalogs;
  readonly isSaving: boolean;
  readonly errorMessage: string | null;
  readonly onChange: (nextDraft: EntityFullEditorDraft) => void;
  readonly onSave: (finalDraft: EntityFullEditorDraft) => void | Promise<void>;
  readonly onCancel: () => void;
  readonly onSoftDelete?: () => void;
  /** E-（原本証跡作業台）または MSG-（チャット原本画面）へ1クリック遷移する任意導線 */
  readonly onOpenOriginView?: () => void;
  /** 対象レコードが関係マップ上に配置済か（false かつ非 actor 時に未配置案内と明示配置ボタンを表示） */
  readonly isPlacedOnMap?: boolean;
  /** 未配置レコードを利用者の明示操作で関係マップへ 1 クリック配置する任意コールバック（REQ-167） */
  readonly onPlaceOnMap?: () => void | Promise<void>;
}
```
- **入力**: 種別別判別共用体 `draft`、関与人物選択用 `availableActors`、相対日時アンカー選択用 `availableTemporalAnchors`（任意・タイトル最優先・仮名適用済）、正本カタログ束 `catalogs`（全 9 種＋任意 `temporalExpressionKinds`/`temporalBoundKinds`）、保存中フラグ、エラー文言、各種コールバック（`E-`/`MSG-` 原本作業台遷移用の任意 `onOpenOriginView` および未配置レコード明示配置用の任意 `isPlacedOnMap` / `onPlaceOnMap` を含む）。
- **出力**: 各フィールド変更時は不変更新された `nextDraft` を `onChange` へ通知する。保存時は必須項目検証を通過した `finalDraft` を `onSave` へ渡す。未配置レコード（`isPlacedOnMap === false` かつ `draft.kind !== 'actor'`）かつ `onPlaceOnMap` 提供時は、「マップ未配置」案内と「マップへ配置」ボタン（最小タッチ領域 44px）を表示し、クリック時に `onPlaceOnMap()` を通知する。
- **表示・保護契約（Rev.5・`REQ-170`, `REQ-173`, `REQ-174`, `REQ-178`, `REQ-179`）**:
  - すべての AI 生成文言・ユーザー整理文言（`title` / `description` / `bodyMarkdown` / `rebuttalNote` / `excerpt` / `memo` 等）に編集欄を必ず設ける。
  - **全 9 種共通「日時・相対時期（`temporalExpression`）」編集セクションの `U-16` 委譲統合（`REQ-178`）**: `actor`・`law` を除く全 9 種（`fact` / `context` / `claim` / `evidence` / `document` / `message` / `agreement` / `transaction` / `deadline`）の時期入力 UI は共通純粋部品 **`U-16`（`UnifiedTemporalExpressionPicker`）** へ全面委譲し、全 8 種のクイック登録フォームと 100% 同一の入力体験・検証・プレビューを共有する。後方互換の任意入力は `U-02` 内で `U-16` 必須 Props へ決定論適合させる：`anchorOptions` は `(availableTemporalAnchors ?? []).map((a) => ({ ...a, dateSummary: a.dateSummary ?? null }))`、`expressionKindOptions` は `catalogs.temporalExpressionKinds ?? TEMPORAL_EXPRESSION_KIND_CATALOG`、`boundKindOptions` は `catalogs.temporalBoundKinds ?? TEMPORAL_BOUND_KIND_CATALOG`、`selfRefId: draft.refId`、`disabled: isSaving`、`externalValidationError: null`、`compact: false`。また `draft.temporalExpression` が指定されている場合は保存時に `evaluateTemporalExpressionPickerValidation(draft.temporalExpression, draft.refId)` を検証し、`isValid === false` なら `onSave` を抑止する。`evidence`・`message` では原本の日時・ハッシュ等（`*ReadOnly` フィールド群）を一切改変せず読取専用保全したまま、整理用 `temporalExpression` のみを非破壊編集可能とする。
  - **`fact` ドラフトにおける `temporalExpression` と旧 `occurredAt`/`precision` の決定論整合規則（F-05）**: `draft.kind === 'fact'` で `temporalExpression` を編集した際、暦日 5 種（`'second' | 'minute' | 'day' | 'month' | 'year'`）へ変更した場合は `occurredAt` へ `dateText` を、`precision` へ対応精度（`'day'` は旧互換 `'date'`、他 4 種は同名）を同期更新する。範囲・相対 4 種（`'between' | 'after' | 'before' | 'around'`）または `'unknown'` へ変更した場合は `occurredAt: ''`・`precision: 'unknown'` へクリアし、`temporalExpression` を唯一の正として送出する。
  - **タイトル最優先・ID 控えめ表示の `U-15` 委譲（`REQ-174`, `REQ-179`）**: フォーム見出しは **`U-15`（`HumanFirstEntityTitle`：`displayMode="inline"`・`showSubtleId={true}`）** へ委譲統一し、管理 ID（`draft.refId` 等）を太字や先頭 `[EVT-001]` 形式にしない。
  - `evidence` では原本ファイル名・MIME・`SHA-256`・`SHA-512`・登録日時を読取専用表示し、原本不変原則を明示する。
  - `message` では原本の発言者（`senderRawReadOnly`）・元本文（`bodyReadOnly`）・発言日時（`occurredAtIsoReadOnly`）・改変検知ハッシュ（`fingerprintReadOnly`）を絶対不変の読取専用表示とし、非破壊の整理メタデータ（`title` / `memo` / `actorId` / `temporalExpression` / `involvedActorIds` / `linkedRefs`）のみを編集可能とする（`REQ-145`）。
  - `actor` では人物専用フォーム（氏名/名称・役割・個人/法人種別・上位組織選択［自己参照除外］・口座メモ・補足メモ・仮名メモ）を表示し、汎用ノードのラベル単一欄に押し込めない（案 A に従い `actor` には「マップへ配置」ボタンを表示しない）。
  - `actor` 以外の全 10 種では案 A 共通セクションとして `involvedActorIds` 複数選択チップ（追加・解除）を提供する（さらに `deadline` 以外の 9 種では `linkedRefs` も編集可能）。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- 対象エンティティの取得・`EntityFullEditorDraft` への変換（配置済ノードおよびマップ未配置レコードの双方を統一解決、全 9 種の `availableTemporalAnchors` へライブ仮名適用済タイトルを供給）、背景再描画や他窓保存・クラウド同期発生時に編集中未保存ドラフトをリセットしない状態保全、保存時のドメインサービス呼び出し（`D-15` 監査履歴追記、`D-17` 関与人物同期、`O-02`/`O-07` 永続化、`O-07.updateEntityTemporalExpression` による時系列エッジ双方向同期、`O-07.updateMessageMetadata` によるチャット非破壊メタデータ更新）、未配置レコードを含む論理削除時の確認モーダル制御および `transitionEntityTrashState` 対称実行、`onPlaceOnMap` 時の明示 `addGraphNode` 実行。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API ゼロ。
- 種別カタログ・選択肢文字列（日時表現 10 種・境界種別 2 種を含む）を内部ハードコードせず `props.catalogs`（任意未指定時は `D-33` 正本定数）から描画する。
- 必須名称（`actor` は `displayName`、他 10 種は `title`）が空または空白のみのとき保存ボタンを抑止しインライン警告を表示する。
- `actor` の上位組織候補一覧および全 9 種の相対日時アンカー候補一覧から自身（`refId === draft.refId`）を常に除外する。
- `draft.kind === 'fact'` の `temporalExpression` 更新時は上記決定論整合規則に従い `occurredAt`/`precision` と矛盾しない `nextDraft` を返却し、`evidence`/`message` の `*ReadOnly` フィールドは一切変更しない。
- ゼロピル規律・最小タッチ領域 `44px`・タイトル最優先・ID 控えめ表示。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-12`, `D-16`, `D-17`, `D-33`, `D-35`, `00-common-contracts` の型契約・正本カタログ定数、および純粋 UI 部品 `U-15`（`HumanFirstEntityTitle`）・`U-16`（`UnifiedTemporalExpressionPicker`）。
- **交換境界**: エンティティ種別の追加やリッチ Markdown プレビュー併設を行う場合に本フォーム部品を拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① ノードダブルクリック時に `label` のみ編集可能な汎用簡易フォームを使い回す案。② 11 種それぞれを個別のストア直結モーダルへ乱立させる案。③ `message` の元本文を直接上書き編集可能とする案。④ 相対日時表現を `fact`（出来事）専用入力欄に限定する案。⑤ 時期入力セクションを `U-02` 内に直書きしたまま残し、クイック登録フォームと二重管理する案。
- **棄却理由**: ①〜④ は既存判断通り。⑤ は `U-02` と 8 クイック登録フォームの検証・UI 乖離（`GAP-07`）を招くため、v2.4 Rev.5 では時期入力を新設 `U-16` へ、ヘッダー表示を新設 `U-15` へ委譲統合した。

- **v2.2 Rev.3 Phase 1 改定（REQ-167）**: 統一未配置ジャンプポリシー（読取ジャンプで無断 E2EE 書込を行わず編集窓を開く方針）に伴い、非 `actor` 未配置レコードへ明示的な 1 クリック「マップへ配置」操作を提供する任意 `isPlacedOnMap` / `onPlaceOnMap` 契約を追加し、未配置レコードでの論理削除対称性および未保存ドラフト保全を外部コンテキスト契約へ明記した。
- **v2.3 Rev.4 Phase 1 改定（REQ-170, REQ-173, REQ-174）**: 全 9 種エンティティ向け `temporalExpression` 編集セクション・`availableTemporalAnchors`・日時表現カタログ拡張・タイトル最優先/ID 控えめ表示契約を追加した。
- **v2.3 Rev.4 Phase 3 リファクタリング記録（F-05 解消）**: `fact` ドラフトにおける `temporalExpression` と旧 `occurredAt`/`precision` の決定論整合規則（暦日 5 種同期／相対 4 種・`unknown` クリア）および `evidence`/`message` の `*ReadOnly` 不変保証を §2・§3.2 へ厳密明記した。
- **v2.4 Rev.5 Phase 1 改定（REQ-178, REQ-179 / GAP-07, GAP-12）**: 内部時期入力セクションを新設純粋 UI 部品 `U-16` へ、見出し表示を新設 `U-15` へ委譲統合した。
- **v2.4 Rev.5 Phase 3 リファクタリング記録（F-04 / F-05 解消）**: 後方互換任意入力から `U-16` 全 9 必須 Props への決定論適合規則・`evaluateTemporalExpressionPickerValidation` による保存前ガードおよび `U-15`（`displayMode="inline"`, `showSubtleId={true}`）利用規約を §2 へ明記した。

## 6. ステータス（v2.4 Rev.5）
- **現在フェーズ**: v2.4 Rev.5 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
