/**
 * IF契約 U-02: EntityFullEditorForm (Rev.5)
 * 参照IF定義書: docs/interfaces/U02-entity-full-editor-form.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-145, REQ-146, REQ-151, REQ-155, REQ-156, REQ-167, REQ-170, REQ-173, REQ-174, REQ-178, REQ-179
 *
 * 全 11 種エンティティ（fact / context / claim / actor / evidence / document /
 * message / agreement / transaction / deadline / law）のユーザー・AI 生成属性を
 * 100% 編集可能とする純粋フォーム部品契約。
 * - 原本証跡（E-）の原本バイナリ・SHA-256 / SHA-512 二重ハッシュ・登録日時は絶対不変（読取専用表示）
 * - チャット・メッセージ（MSG-）の原本発言日時・送信元・元本文・改変検知ハッシュは絶対不変（読取専用表示）
 * - 人物（ACT-）は専用属性フォームとして実名・仮名・種別・役割・上位組織・口座メモ・備考を編集可能
 * - 非人物エンティティは案A `involvedActorIds` チップ選択および関連参照を共通提供
 * - 全列挙選択肢は Props (`catalogs`) 経由で正本カタログから供給（手書き `<option>` 禁止）
 * - Rev.3 (REQ-167): 統一未配置ジャンプポリシーに従い、マップ未配置レコードの直接編集時に
 *   明示 1 クリック配置を提供する任意 `isPlacedOnMap` / `onPlaceOnMap` 契約を追加。
 * - Rev.4 (REQ-170, REQ-173, REQ-174): 全 9 種（actor/law 除く）へ統一「日時・相対時期（temporalExpression）」
 *   編集セクション（between / after / before / around・記録/日時ハイブリッド境界・自己除外）を追加し、
 *   ヘッダー・候補一覧を「タイトル最優先・ID 控えめ」表示へ統一。
 * - Rev.5 (REQ-178, REQ-179): 統一時期入力セクションを共通純粋部品 `U-16`（UnifiedTemporalExpressionPicker）へ、
 *   見出し表示を共通純粋部品 `U-15`（HumanFirstEntityTitle）へ委譲統合。
 */
import type {
  AiActorKind,
  AiEvidenceCategory,
  AiTransactionKind,
} from '../../domain/ai/aiConsultantToolEngine.contract';
import type {
  ContextCategory,
  TemporalBoundKind,
  TemporalExpression,
  TemporalExpressionKind,
} from '../../domain/common/contracts';
import type { CatalogOption } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { TimePrecision } from '../../domain/contracts';
import type { PaymentScheduleType } from '../../domain/finance/contractPaymentLedgerEngine.contract';
import type {
  ClaimAdmissionStatus,
  ClaimSide,
} from '../../domain/graph/factEvidenceGraphEngine.contract';
import type {
  CanonicalLegalDeadlineCategory,
  LegalDeadlineCategoryCatalogEntry,
} from '../../domain/timeline/legalDeadlineEngine.contract';

export interface EntityEditorActorOption {
  readonly actorId: string;
  readonly displayName: string;
  readonly roleLabel: string;
}

/** REQ-170 / REQ-173 / REQ-174: 相対日時表現（AとBの間等）の基準アンカー選択肢（タイトル最優先・仮名適用済） */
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
  /** REQ-170 / REQ-173: 日時表現 10 種・境界種別 2 種の正本カタログ（省略時は D-33 正本を適用） */
  readonly temporalExpressionKinds?: readonly CatalogOption<TemporalExpressionKind>[];
  readonly temporalBoundKinds?: readonly CatalogOption<TemporalBoundKind>[];
}

export type EntityFullEditorDraft =
  | {
      readonly kind: 'fact';
      readonly refId: string;
      readonly title: string;
      readonly description: string;
      readonly occurredAt: string;
      readonly precision: TimePrecision;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds: readonly string[];
      readonly linkedRefs: readonly string[];
      readonly editReason: string;
    }
  | {
      readonly kind: 'context';
      readonly refId: string;
      readonly title: string;
      readonly description: string;
      readonly category: ContextCategory;
      readonly periodNote: string;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds: readonly string[];
      readonly linkedRefs: readonly string[];
    }
  | {
      readonly kind: 'claim';
      readonly refId: string;
      readonly title: string;
      readonly description: string;
      readonly side: ClaimSide;
      readonly admissionStatus: ClaimAdmissionStatus;
      readonly referenceDateYmd: string;
      readonly temporalExpression?: TemporalExpression;
      readonly rebuttalNote: string;
      readonly involvedActorIds: readonly string[];
      readonly linkedRefs: readonly string[];
    }
  | {
      readonly kind: 'actor';
      readonly refId: string;
      readonly displayName: string;
      readonly roleLabel: string;
      readonly actorKind: AiActorKind;
      readonly parentActorId: string;
      readonly bankAccountMemo: string;
      readonly notes: string;
      readonly aliasDisplayName: string;
    }
  | {
      readonly kind: 'evidence';
      readonly refId: string;
      readonly title: string;
      readonly description: string;
      readonly category: AiEvidenceCategory;
      readonly groupKey: string;
      readonly branchIndex: string;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds: readonly string[];
      readonly linkedRefs: readonly string[];
      readonly fileNameReadOnly: string;
      readonly sha256ReadOnly: string;
      readonly sha512ReadOnly: string;
      readonly mimeTypeReadOnly: string;
      readonly recordedAtIsoReadOnly: string;
    }
  | {
      readonly kind: 'document';
      readonly refId: string;
      readonly title: string;
      readonly description: string;
      readonly bodyMarkdown: string;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds: readonly string[];
      readonly linkedRefs: readonly string[];
    }
  | {
      readonly kind: 'message';
      readonly refId: string;
      /** 編集可能な非破壊整理メタデータ */
      readonly title: string;
      readonly memo: string;
      readonly actorId: string;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds: readonly string[];
      readonly linkedRefs: readonly string[];
      /** 原本不変（読取専用保全） */
      readonly senderRawReadOnly: string;
      readonly bodyReadOnly: string;
      readonly occurredAtIsoReadOnly: string;
      readonly fingerprintReadOnly: string;
    }
  | {
      readonly kind: 'agreement';
      readonly refId: string;
      readonly title: string;
      readonly description: string;
      readonly startDateYmd: string;
      readonly maturityDateYmd: string;
      readonly scheduleType: PaymentScheduleType;
      readonly amountYen: string;
      readonly totalInstallments: string;
      readonly dueDayOfMonth: string;
      readonly annualInterestRateBps: string;
      readonly payerActorId: string;
      readonly payeeActorId: string;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds: readonly string[];
      readonly linkedRefs: readonly string[];
    }
  | {
      readonly kind: 'transaction';
      readonly refId: string;
      readonly title: string;
      readonly transactionKind: AiTransactionKind;
      readonly amountYen: string;
      readonly dueDateYmd: string;
      readonly actualDateYmd: string;
      readonly payerActorId: string;
      readonly payeeActorId: string;
      readonly memo: string;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds: readonly string[];
      readonly linkedRefs: readonly string[];
    }
  | {
      readonly kind: 'deadline';
      readonly refId: string;
      readonly title: string;
      readonly description: string;
      readonly category: CanonicalLegalDeadlineCategory;
      readonly dueDateYmd: string;
      readonly lawRef: string;
      readonly completed: boolean;
      readonly temporalExpression?: TemporalExpression;
      readonly involvedActorIds: readonly string[];
    }
  | {
      readonly kind: 'law';
      readonly refId: string;
      readonly title: string;
      readonly description: string;
      readonly lawTitle: string;
      readonly lawNum: string;
      readonly articleNum: string;
      readonly excerpt: string;
      readonly officialAttributionReadOnly: string;
      readonly involvedActorIds: readonly string[];
      readonly linkedRefs: readonly string[];
    };

export interface EntityFullEditorFormProps {
  readonly draft: EntityFullEditorDraft;
  readonly availableActors: readonly EntityEditorActorOption[];
  /** REQ-170 / REQ-173: 全 9 種エンティティを基準アンカーに選択可能な候補一覧（自己 refId は部品内で除外） */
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
