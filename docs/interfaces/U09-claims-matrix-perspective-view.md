# IF定義書 U-09: ClaimsMatrixPerspectiveView（争点・認否マトリクスシート純粋ビュー・Rev.6）

> **共通型参照**: [`docs/interfaces/00-common-contracts.md`](./00-common-contracts.md)  
> **目標契約ファイル**: `src/components/pure/claimsMatrixPerspectiveView.contract.ts`

## 1. 基本属性
- **責務ID**: `U-09`
- **所属抽象層**: `pure-logic-boundary`（内部サブ層: `ui-components`）
- **対象要件**: `REQ-150`, `REQ-155`, `REQ-156`, `REQ-167`, `REQ-174`, `REQ-179`, `REQ-180`, `REQ-181`, `REQ-182`, `REQ-183`, `REQ-187`
- **選択理由（なぜ独立部品か）**: 争点認否の本質は「当方の主張 vs 相手方の主張」の対比に加え、収集時の立場ニュートラル原則に基づく「中立整理・共通争点（`neutral`）」の整理・認否ステータス更新・裏付け証跡の欠落点検・矛盾対の明確化であり、自由キャンバスではなく非ノード型マトリクスボードとして独立した純粋 UI 契約にすべきであるため。
- **責務の要約**: `ClaimsMatrixPerspectiveViewModel` と立場 3 値・認否 4 値の正本カタログを受け取り、上部サマリーバー（総争点・対立争点・裏付け不足件数）、左列「当方の主張」・右列「相手方の主張」の 2 列対比カード＋下段（または独立セクション）の「中立整理・共通争点（`neutralClaims`）」、認否即時切替、裏付け証跡チップ、反論・矛盾リンク操作を純粋描画する。
- **非責務**: 主張・裏付け・矛盾対の集計計算（`D-34`）、認否更新・エッジ追加の永続化（`O-07`）、主張/証跡編集窓の起動（上位コンテナ）。

## 2. 契約 (Contract)
```ts
export interface ClaimsMatrixPerspectiveViewProps {
  readonly viewModel: ClaimsMatrixPerspectiveViewModel;
  readonly claimSideOptions: readonly CatalogOption<ClaimSide>[];
  readonly admissionStatusOptions: readonly CatalogOption<ClaimAdmissionStatus>[];
  readonly onEditClaim: (claimId: string) => void;
  readonly onAddClaim: (side: ClaimSide) => void;
  readonly onChangeAdmissionStatus: (
    claimId: string,
    nextStatus: ClaimAdmissionStatus,
  ) => void | Promise<void>;
  readonly onOpenBackingRef: (refId: string) => void;
  readonly onLinkBackingToClaim: (claimId: string) => void;
  readonly onAddContradictionEdge: (selfClaimId: string, opponentClaimId: string) => void;
}
```
- **入力**: `D-34.projectClaimsMatrixPerspectiveViewModel` が算出した `viewModel`（`selfClaims`・`opponentClaims`・`neutralClaims`）、立場 3 値カタログ `claimSideOptions`、認否 4 値カタログ `admissionStatusOptions`、各操作コールバック。
- **出力**: 主張追加（3 値立場別：`self-claim` / `opponent-allegation` / `neutral`）・主張編集・認否ステータス変更・裏付け参照オープン・裏付け紐づけ起動・矛盾関係追加を各コールバックへ通知する。
- **表示契約（Rev.5・`REQ-167` #8, `REQ-174`, `REQ-179`, `REQ-180` / `GAP-14`）**:
  - サマリー帯へ「全主張件数」「争いあり（否認/不知）件数」「客観裏付け不足件数」を明示する。
  - 各主張カードにタイトル・要旨本文・認否ステータスセレクタ（`admissionStatusOptions` 由来）・裏付け参照一覧（クリックで `onOpenBackingRef`）・「裏付けを追加」ボタン・`hasObjectiveBacking === false` 時の注意表示・対立相手方主張との矛盾リンク表示を備える。
  - 左列・右列および中立整理セクションそれぞれの上部に立場別の「主張を追加」導線（`onAddClaim('self-claim')` / `onAddClaim('opponent-allegation')` / `onAddClaim('neutral')`）を備え、セクション見出し・ボタン文言は `claimSideOptions` 正本カタログから描画する。
  - **対立関係追加の事前ガード ＆ 片側 0 件時の隣接主張起票回復導線契約（`REQ-167` #8, `REQ-180` / `GAP-14`）**:
    - `viewModel.selfClaims.length === 0 || viewModel.opponentClaims.length === 0` のときは「対立関係を追加」ボタンを `disabled` とし、「当方・相手方それぞれの主張が 1 件以上必要です」旨の理由文言を明示する。
    - さらに **同じアクション帯のすぐ隣へ、不足している側の直接起票ボタン（`min-h-[44px]`・ゼロピル）を隣接配置** する：
      - `viewModel.selfClaims.length === 0` 時は「当方の主張を起票」ボタンを表示し、クリックで既存必須コールバック `onAddClaim('self-claim')` を発火する。
      - `viewModel.opponentClaims.length === 0` 時は「相手方の主張を起票」ボタンを表示し、クリックで既存必須コールバック `onAddClaim('opponent-allegation')` を発火する。
      - 双方 0 件時は両側の直接起票ボタンを隣接表示する。
    - 双方 1 件以上ある場合、「対立関係を追加」クリックでインライン純粋 UI セレクタ（当方主張 `<select>` × 相手方主張 `<select>` ＋ 確定／キャンセルボタン）を展開し、利用者が選択した組で `onAddContradictionEdge(selectedSelfClaimId, selectedOpponentClaimId)` を発火する（先頭 `[0]` 固定結線を廃止）。
  - **タイトル最優先・ID 控えめ表示 ＆ 基礎部品統一 ＆ フル高さシート契約（Rev.6・`REQ-174`, `REQ-179`, `REQ-181`, `REQ-182`, `REQ-183`, `REQ-187`）**:
    - 細分化 12 種のうちの争点・認否シート **`claims-matrix`（争点・認否マトリクス）** の専任ビューとして、上部 1 行 `UiCommandBar`（`U-20`）＋フル高さ内部スクロール領域へ配置する（未裏付け不足件数フィルタ・ハイライトも同シート内で提供）。
    - 主張カード外枠は `UiSurfaceCard`（`U-26`、`overflow-hidden min-w-0`）、操作ボタン・認否選択・対立ピッカー・裏付けバッジはすべて基礎部品 `U-17`・`U-21`・`U-27` のみで構成する（`[UI/FOUNDATION-ONLY]`）。
    - 主張カード見出し（`displayMode="stacked"`, `showSubtleId={true}`）および裏付け参照項目（`displayMode="compact"`, `showSubtleId={true}`）は **`U-15`（`HumanFirstEntityTitle` Rev.2：`[overflow-wrap:anywhere]`＋全文ツールチップ）** へ委譲し、長文主張タイトルの右側文字はみ出しを物理ゼロ化する。

## 3. 外部コンテキストと内部不変条件の二分法
### 3.1 外部コンテキスト（上位コンテナ／オーケストレータが判定）
- ライブ仮名マスク済みテキスト注入、認否変更の即時永続化（`O-07`）、主張編集窓（`U-02`/`U-03`）の起動。
- `onOpenBackingRef(refId)` は裏付け対象が関係マップ未配置でも暗黙配置せず `entity-full-editor` で直接詳細を開き、配置済ならマップフォーカスまたは編集窓へ確実に遷移する。
- `onLinkBackingToClaim(claimId)` は主張に紐づける裏付け候補を選択して `claim.linkedRefs` へ追記永続化し、双方のノードがマップ配置済であれば `supports` エッジも同期作成する。
- `onAddContradictionEdge(selfClaimId, opponentClaimId)` は選択された主張ペア（`CLM-` ID）を受け取り、両端ノードがマップ配置済みの場合は `contradicts` 関係線を永続化し、未配置を含む場合もサイレント終了させず `linkedRefs` 相互紐づけ永続化（または明示配置選択）で確実に対立関係を反映する。

### 3.2 内部不変条件（部品内部で保証）
- Store / Context / Adapter 依存ゼロ、暗黙時刻/乱数・禁止ブラウザ API ゼロ。
- 主張立場 3 値・認否ステータス 4 値の文字列を内部ハードコードせず `props.claimSideOptions` / `props.admissionStatusOptions` から描画する。
- ゼロピル規律・最小タッチ領域 `44px`・タイトル最優先・ID 控えめ表示。

## 4. 依存と交換境界
- **協調部品 (Collaborators)**: `D-33`（`CatalogOption`）、`D-17`（`ClaimAdmissionStatus`, `ClaimSide`）、`D-34`（`ClaimsMatrixPerspectiveViewModel`）の型契約、純粋 UI 部品 `U-15`（`HumanFirstEntityTitle`）、および基礎 UI 部品 `U-17`・`U-20`・`U-21`・`U-26`・`U-27`。
- **交換境界**: 準備書面ドラフト出力（`O-06`）への直接連携ボタンを追加する場合に拡張・交換する。

## 5. 設計判断の来歴（Provenance）
- **棄却された責務境界の候補**: ① 主張ノードをキャンバス上で 2 列に固定配置するだけの旧争点認否視点、および `neutral` 立場を欠落させた 2 値専用マトリクス。② 片側 0 件時の直接起票ボタン用に `onAddClaim: (side: ClaimSide) => void` とは別名の重複コールバック `onCreateClaimForSide` を新設する案。
- **棄却理由**: ① は既存判断通り。② は既存の必須コールバック `onAddClaim` をそのまま再利用し重複コールバックを排除した。
- **v2.2 Rev.3〜v2.4 Rev.5 改定記録**: 前版記載のとおり（`REQ-167`, `REQ-174`, `REQ-179`, `REQ-180`）。
- **v2.5 Rev.6 Phase 1〜3 改定（REQ-181, REQ-182, REQ-183, REQ-187）**: 基礎部品（`U-17`/`U-20`/`U-21`/`U-26`/`U-27`）への完全移行、フル高さシート描画、長文タイトル横はみ出しゼロ化を契約化（Phase 3 F-01 解消にて `claims-matrix` 単一正本名称および契約 JSDoc Rev.6 を同期）。

## 6. ステータス（v2.5 Rev.6）
- **現在フェーズ**: v2.5 Rev.6 Phase 3 IFリファクタリング完了・Phase 2 再監査待ち。
