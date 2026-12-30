/**
 * 純粋 UI 部品 U-16: UnifiedTemporalExpressionPicker
 * 参照IF定義書: docs/interfaces/U16-unified-temporal-expression-picker.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import type React from 'react';
import { useId, useMemo, useState } from 'react';
import type {
  CalendarDatePrecision,
  TemporalBound,
  TemporalExpression,
  TemporalExpressionKind,
} from '../../domain/common/contracts';
import type { CatalogOption } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import { multiScaleTimelineEngine } from '../../domain/timeline/multiScaleTimelineEngine';
import { UiNoticeBanner, UiSelect, UiTextField } from '../primitives';
import {
  CALENDAR_DATE_PRECISIONS,
  type TemporalExpressionPickerValidationState,
  type TemporalExpressionPickerValidator,
  type TemporalPickerAnchorOption,
  type UnifiedTemporalExpressionPickerProps,
} from './unifiedTemporalExpressionPicker.contract';

const CALENDAR_PRECISION_SET: ReadonlySet<string> = new Set<CalendarDatePrecision>(
  CALENDAR_DATE_PRECISIONS,
);

function isCalendarExpressionKind(kind: TemporalExpressionKind): kind is CalendarDatePrecision {
  return CALENDAR_PRECISION_SET.has(kind);
}

function getDatePlaceholderByPrecision(precision: CalendarDatePrecision): string {
  switch (precision) {
    case 'second':
      return '例：2025-10-15T14:30:05';
    case 'minute':
      return '例：2025-10-15T14:30';
    case 'day':
      return '例：2025-10-15';
    case 'month':
      return '例：2025-10';
    case 'year':
      return '例：2025';
  }
}

function buildDefaultBound(
  anchors: readonly TemporalPickerAnchorOption[],
  excludeRefId?: string,
): TemporalBound {
  const candidate = anchors.find((anchor) => anchor.refId !== excludeRefId);
  if (candidate) {
    return { kind: 'entity', refId: candidate.refId };
  }
  return { kind: 'date', dateText: '', precision: 'day' };
}

function buildDefaultExpressionForKind(
  kind: TemporalExpressionKind,
  anchors: readonly TemporalPickerAnchorOption[],
): TemporalExpression {
  if (isCalendarExpressionKind(kind)) {
    return { kind, dateText: '' };
  }
  switch (kind) {
    case 'between': {
      const lower = buildDefaultBound(anchors);
      const lowerRefId = lower.kind === 'entity' ? lower.refId : undefined;
      const upper = buildDefaultBound(anchors, lowerRefId);
      return { kind: 'between', lower, upper };
    }
    case 'after':
      return { kind: 'after', lower: buildDefaultBound(anchors) };
    case 'before':
      return { kind: 'before', upper: buildDefaultBound(anchors) };
    case 'around':
      return { kind: 'around', anchor: buildDefaultBound(anchors) };
    case 'unknown':
      return { kind: 'unknown' };
  }
}

export const evaluateTemporalExpressionPickerValidation: TemporalExpressionPickerValidator = (
  value: TemporalExpression,
  selfRefId: string | null,
): TemporalExpressionPickerValidationState => {
  const validate = multiScaleTimelineEngine.validateTemporalExpression;
  if (!validate) {
    return { isValid: true, errorMessage: null };
  }
  const result = validate(value, selfRefId);
  if (!result.ok) {
    return {
      isValid: false,
      errorMessage: result.error.message,
    };
  }
  return { isValid: true, errorMessage: null };
};

export function UnifiedTemporalExpressionPicker({
  value,
  onChange,
  anchorOptions,
  expressionKindOptions,
  boundKindOptions,
  selfRefId,
  disabled,
  externalValidationError,
  compact,
}: UnifiedTemporalExpressionPickerProps): React.ReactElement {
  const baseId = useId();
  const [lowerSearch, setLowerSearch] = useState<string>('');
  const [upperSearch, setUpperSearch] = useState<string>('');
  const [anchorSearch, setAnchorSearch] = useState<string>('');

  const normalizedSelfId = selfRefId?.trim() ?? '';

  const eligibleAnchors = useMemo<readonly TemporalPickerAnchorOption[]>(() => {
    const seen = new Set<string>();
    const list: TemporalPickerAnchorOption[] = [];
    for (const option of anchorOptions) {
      if (normalizedSelfId.length > 0 && option.refId === normalizedSelfId) continue;
      if (seen.has(option.refId)) continue;
      seen.add(option.refId);
      list.push(option);
    }
    return list;
  }, [anchorOptions, normalizedSelfId]);

  const calendarPrecisionOptions = useMemo<readonly CatalogOption<CalendarDatePrecision>[]>(() => {
    const options: CatalogOption<CalendarDatePrecision>[] = [];
    for (const opt of expressionKindOptions) {
      if (isCalendarExpressionKind(opt.value)) {
        options.push({
          value: opt.value,
          label: opt.label,
          description: opt.description,
        });
      }
    }
    return options;
  }, [expressionKindOptions]);

  const titleByRefId = useMemo<Readonly<Record<string, string>>>(() => {
    const map: Record<string, string> = {};
    for (const opt of eligibleAnchors) {
      const trimmed = opt.title.trim();
      if (trimmed.length > 0) {
        map[opt.refId] = trimmed;
      }
    }
    return map;
  }, [eligibleAnchors]);

  const validation = useMemo(
    () => evaluateTemporalExpressionPickerValidation(value, selfRefId),
    [value, selfRefId],
  );

  const previewLabel = useMemo(() => {
    return (
      multiScaleTimelineEngine.formatTemporalExpressionLabel?.(value, titleByRefId) ??
      '時期・順序未指定'
    );
  }, [value, titleByRefId]);

  const combinedErrors = useMemo(() => {
    const errors: string[] = [];
    if (!validation.isValid && validation.errorMessage) {
      errors.push(validation.errorMessage);
    }
    const trimmedExternal = externalValidationError?.trim() ?? '';
    if (trimmedExternal.length > 0 && !errors.includes(trimmedExternal)) {
      errors.push(trimmedExternal);
    }
    return errors;
  }, [validation, externalValidationError]);

  const filterAnchorsWithSelectionRetention = (
    query: string,
    selectedRefId: string,
  ): readonly TemporalPickerAnchorOption[] => {
    const trimmed = query.trim().toLowerCase();
    if (trimmed.length === 0) return eligibleAnchors;
    return eligibleAnchors.filter((opt) => {
      if (selectedRefId.length > 0 && opt.refId === selectedRefId) return true;
      return (
        opt.title.toLowerCase().includes(trimmed) ||
        opt.kindLabel.toLowerCase().includes(trimmed) ||
        (opt.dateSummary?.toLowerCase().includes(trimmed) ?? false)
      );
    });
  };

  const renderBoundSection = (
    slotKey: string,
    boundLabel: string,
    bound: TemporalBound,
    searchValue: string,
    onSearchChange: (next: string) => void,
    onUpdateBound: (nextBound: TemporalBound) => void,
  ): React.ReactElement => {
    const filtered =
      bound.kind === 'entity'
        ? filterAnchorsWithSelectionRetention(searchValue, bound.refId)
        : eligibleAnchors;

    const entitySelectOptions: CatalogOption<string>[] = [
      { value: '', label: '基準となる記録を選択…' },
      ...filtered.map((anchor) => {
        const labelTitle = anchor.title.trim() || '無題の記録';
        return {
          value: anchor.refId,
          label: `${labelTitle}（${anchor.kindLabel}）${anchor.dateSummary ? ` ${anchor.dateSummary}` : ''}`,
        };
      }),
    ];

    return (
      <div
        className={`rounded border border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-900/60 ${
          compact ? 'space-y-2 p-2' : 'space-y-2 p-2.5'
        }`}
      >
        <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
          {boundLabel}
        </span>
        <div className="grid gap-2 @sm:grid-cols-[150px_minmax(0,1fr)]">
          <UiSelect
            selectId={`${baseId}-${slotKey}-kind`}
            ariaLabel={`${boundLabel}の指定方式`}
            disabled={disabled}
            value={bound.kind}
            options={boundKindOptions}
            onChange={(nextKind) => {
              if (nextKind === 'date') {
                onUpdateBound({ kind: 'date', dateText: '', precision: 'day' });
              } else {
                onUpdateBound({
                  kind: 'entity',
                  refId: eligibleAnchors[0]?.refId ?? '',
                });
              }
            }}
          />

          {bound.kind === 'date' ? (
            <div className="grid gap-2 @sm:grid-cols-[140px_minmax(0,1fr)]">
              <UiSelect
                selectId={`${baseId}-${slotKey}-precision`}
                ariaLabel={`${boundLabel}の日時精度`}
                disabled={disabled}
                value={bound.precision}
                options={calendarPrecisionOptions}
                onChange={(precision) =>
                  onUpdateBound({
                    kind: 'date',
                    dateText: bound.dateText,
                    precision,
                  })
                }
              />
              <UiTextField
                inputId={`${baseId}-${slotKey}-date`}
                type="text"
                ariaLabel={`${boundLabel}の日付`}
                disabled={disabled}
                value={bound.dateText}
                onChange={(dateText) =>
                  onUpdateBound({
                    kind: 'date',
                    dateText,
                    precision: bound.precision,
                  })
                }
                placeholder={getDatePlaceholderByPrecision(bound.precision)}
              />
            </div>
          ) : (
            <div className="space-y-1.5">
              {eligibleAnchors.length === 0 ? (
                <p className="rounded border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
                  参照できる記録がまだありません
                </p>
              ) : (
                <>
                  <UiTextField
                    inputId={`${baseId}-${slotKey}-search`}
                    type="search"
                    ariaLabel={`${boundLabel}の基準記録を絞り込み`}
                    disabled={disabled}
                    value={searchValue}
                    onChange={onSearchChange}
                    placeholder="タイトルや種別で候補を絞り込み…"
                  />
                  <UiSelect
                    selectId={`${baseId}-${slotKey}-entity`}
                    ariaLabel={`${boundLabel}の基準記録`}
                    disabled={disabled}
                    value={bound.refId}
                    options={entitySelectOptions}
                    onChange={(refId) => onUpdateBound({ kind: 'entity', refId })}
                  />
                </>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <section
      data-temporal-expression-editor="true"
      data-temporal-picker-compact={compact ? 'true' : 'false'}
      className={`rounded border border-slate-200 bg-slate-50/70 dark:border-slate-700 dark:bg-slate-900/40 ${
        compact ? 'space-y-2 p-2.5' : 'space-y-3 p-3'
      }`}
    >
      <UiSelect
        selectId={`${baseId}-kind`}
        label="時系列上の時期指定（確定日時・前後関係・範囲）"
        ariaLabel="時系列上の時期指定種別"
        disabled={disabled}
        value={value.kind}
        options={expressionKindOptions}
        onChange={(nextKind) => onChange(buildDefaultExpressionForKind(nextKind, eligibleAnchors))}
      />

      {(value.kind === 'second' ||
        value.kind === 'minute' ||
        value.kind === 'day' ||
        value.kind === 'month' ||
        value.kind === 'year') && (
        <UiTextField
          inputId={`${baseId}-date-text`}
          label="日時テキスト"
          type="text"
          ariaLabel="日時テキスト"
          disabled={disabled}
          value={value.dateText}
          onChange={(dateText) =>
            onChange({
              kind: value.kind,
              dateText,
            })
          }
          placeholder={getDatePlaceholderByPrecision(value.kind)}
        />
      )}

      {value.kind === 'between' && (
        <div className="space-y-2">
          {renderBoundSection(
            'between-lower',
            '開始の基準（A）',
            value.lower,
            lowerSearch,
            setLowerSearch,
            (nextLower) => onChange({ ...value, lower: nextLower }),
          )}
          {renderBoundSection(
            'between-upper',
            '終了の基準（B）',
            value.upper,
            upperSearch,
            setUpperSearch,
            (nextUpper) => onChange({ ...value, upper: nextUpper }),
          )}
        </div>
      )}

      {value.kind === 'after' &&
        renderBoundSection(
          'after-lower',
          'より後（基準 A）',
          value.lower,
          lowerSearch,
          setLowerSearch,
          (nextLower) => onChange({ ...value, lower: nextLower }),
        )}

      {value.kind === 'before' &&
        renderBoundSection(
          'before-upper',
          'より前（基準 B）',
          value.upper,
          upperSearch,
          setUpperSearch,
          (nextUpper) => onChange({ ...value, upper: nextUpper }),
        )}

      {value.kind === 'around' &&
        renderBoundSection(
          'around-anchor',
          '同時期（基準 A）',
          value.anchor,
          anchorSearch,
          setAnchorSearch,
          (nextAnchor) => onChange({ ...value, anchor: nextAnchor }),
        )}

      <div
        data-temporal-picker-preview="true"
        className="rounded border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300"
      >
        <span className="mr-1.5 font-semibold text-slate-700 dark:text-slate-200">
          表示プレビュー:
        </span>
        <span>{value.kind === 'unknown' ? '時期未指定（後から設定可能）' : previewLabel}</span>
      </div>

      {combinedErrors.length > 0 ? (
        <UiNoticeBanner tone="error" message={combinedErrors.join(' / ')} />
      ) : null}
    </section>
  );
}
