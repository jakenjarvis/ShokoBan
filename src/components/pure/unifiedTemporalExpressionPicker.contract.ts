/**
 * IF契約 U-16: UnifiedTemporalExpressionPicker (Rev.1)
 * 参照IF定義書: docs/interfaces/U16-unified-temporal-expression-picker.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 * 要件: REQ-170, REQ-173, REQ-174, REQ-178
 *
 * 10 パターンの統一日時・相対時期表現（暦日 5 種 + between / after / before / around + unknown・
 * 日時×全 9 種レコード混在端点・タイトル最優先アンカー選択・自己参照/逆転ガード）を
 * `U-02`（完全編集フォーム）および全 8 種のクイック登録フォームで完全対称に共有する純粋 UI 部品契約。
 * - 全 9 Props を原則必須（non-optional）とし、親フォームでの渡し忘れを型レベルで封殺する。
 * - ゼロピル規律（rounded-full 禁止）・最小タッチ領域 44px・テーマトークン準拠・Store/Adapter/暗黙時刻ゼロ。
 */
import type {
  CalendarDatePrecision,
  TemporalBoundKind,
  TemporalExpression,
  TemporalExpressionKind,
} from '../../domain/common/contracts';
import type { CatalogOption } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';

/** 暦日 5 精度の正本判定集合（expressionKindOptions から暦日境界用精度をゼロハードコードで抽出するために使用） */
export const CALENDAR_DATE_PRECISIONS: readonly CalendarDatePrecision[] = [
  'second',
  'minute',
  'day',
  'month',
  'year',
] as const;

export interface TemporalPickerAnchorOption {
  readonly refId: string;
  /** ライブ仮名適用済みの人間向け短いタイトル */
  readonly title: string;
  /** 種別ラベル（例: '出来事', '前提・背景', '原本証跡'） */
  readonly kindLabel: string;
  /** 任意の参考日付要約（未設定・不要時は明示的に null） */
  readonly dateSummary: string | null;
}

export interface UnifiedTemporalExpressionPickerProps {
  /** 現在の統一日時表現（10 パターン判別共用体） */
  readonly value: TemporalExpression;
  /** 値変更コールバック（常に型安全な TemporalExpression 判別共用体を通知） */
  readonly onChange: (next: TemporalExpression) => void;
  /** 全 9 種エンティティの基準アンカー候補一覧（タイトル最優先・仮名適用済。selfRefId は部品内で自動除外） */
  readonly anchorOptions: readonly TemporalPickerAnchorOption[];
  /** 正本カタログ（D-33 TEMPORAL_EXPRESSION_KIND_CATALOG・10 パターン） */
  readonly expressionKindOptions: readonly CatalogOption<TemporalExpressionKind>[];
  /** 正本カタログ（D-33 TEMPORAL_BOUND_KIND_CATALOG・全 2 種: date / entity） */
  readonly boundKindOptions: readonly CatalogOption<TemporalBoundKind>[];
  /** 編集対象自身の refId（新規作成時は null。指定時はアンカー候補から自動除外し自己参照を防止） */
  readonly selfRefId: string | null;
  /** 送信中・読取専用時の全コントロールロックフラグ */
  readonly disabled: boolean;
  /** 親フォーム側からの追加検証エラー文言（なければ null。内部検証エラーと併せてインライン表示） */
  readonly externalValidationError: string | null;
  /** 狭幅モーダレスクイック登録窓向けコンパクト密度モード */
  readonly compact: boolean;
}

export interface TemporalExpressionPickerValidationState {
  readonly isValid: boolean;
  readonly errorMessage: string | null;
}

/**
 * `UnifiedTemporalExpressionPicker.tsx` がエクスポートする純粋検証関数
 * `evaluateTemporalExpressionPickerValidation` の関数型契約。
 */
export type TemporalExpressionPickerValidator = (
  value: TemporalExpression,
  selfRefId: string | null,
) => TemporalExpressionPickerValidationState;
