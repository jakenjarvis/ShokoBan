/**
 * 純粋 UI 部品 U-10: EgovCachedLawsPanel
 * 参照IF定義書: docs/interfaces/U10-egov-cached-laws-panel.md
 * 所属抽象層: pure-logic-boundary (ui-components)
 */
import type React from 'react';
import type { EgovCachedLawsPanelProps } from './egovCachedLawsPanel.contract';

export function EgovCachedLawsPanel({
  items,
  kindOptions,
  selectedKind,
  searchQuery,
  isLoading,
  statusMessage,
  onSelectKind,
  onSearchQueryChange,
  onInspectItem,
  onPinToCaseAsLawNode,
  onPinSearchHitAsLawNode,
  onRefreshItem,
  onDeleteItem,
  onClearAllCache,
}: EgovCachedLawsPanelProps): React.ReactElement {
  return (
    <section className="space-y-4 rounded-lg border border-slate-200 bg-white p-4 text-xs dark:border-slate-700 dark:bg-slate-900">
      <div className="space-y-1">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          取得済み法令・検索キャッシュ
        </h3>
        <p className="text-slate-600 dark:text-slate-300">
          法令・検索結果は公開情報のため、暗号化金庫の外の共有領域に保存され、複数の事案や手動・AI検索の間で再利用されます。
        </p>
      </div>

      {statusMessage ? (
        <div className="rounded border border-sky-300 bg-sky-50 px-3 py-2 text-sky-900 dark:border-sky-700 dark:bg-sky-950/50 dark:text-sky-100">
          {statusMessage}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1">
          <button
            type="button"
            aria-pressed={selectedKind === 'all'}
            onClick={() => onSelectKind('all')}
            className={`min-h-[44px] rounded border px-3 font-medium ${
              selectedKind === 'all'
                ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                : 'border-slate-300 bg-white text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200'
            }`}
          >
            すべて
          </button>
          {kindOptions.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={selectedKind === option.value}
              onClick={() => onSelectKind(option.value)}
              className={`min-h-[44px] rounded border px-3 font-medium ${
                selectedKind === option.value
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                  : 'border-slate-300 bg-white text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200'
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => onSearchQueryChange(event.target.value)}
            placeholder="キャッシュ内を検索"
            aria-label="キャッシュ内を検索"
            className="min-h-[44px] rounded border border-slate-300 bg-white px-3 text-xs text-slate-900 dark:border-slate-600 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => void onClearAllCache()}
            className="min-h-[44px] rounded border border-rose-300 px-3 font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-700 dark:text-rose-300 dark:hover:bg-rose-950/40"
          >
            全消去
          </button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-slate-500 dark:text-slate-400">読み込み中です…</p>
      ) : items.length === 0 ? (
        <p className="rounded border border-dashed border-slate-300 p-4 text-center text-slate-500 dark:border-slate-700 dark:text-slate-400">
          保存されている法令キャッシュはありません。
        </p>
      ) : (
        <ul className="space-y-3">
          {items.map((item) => (
            <li
              key={item.cacheKey}
              className="space-y-2 rounded border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded border border-slate-300 bg-white px-2 py-0.5 font-semibold text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200">
                    {item.kindLabel}
                  </span>
                  {item.isExpired ? (
                    <span className="rounded border border-amber-400 bg-amber-50 px-2 py-0.5 font-semibold text-amber-800 dark:border-amber-600 dark:bg-amber-950/60 dark:text-amber-200">
                      期限切れ
                    </span>
                  ) : null}
                  {item.isStaleFallback ? (
                    <span className="rounded border border-slate-400 bg-slate-100 px-2 py-0.5 text-slate-700 dark:border-slate-500 dark:bg-slate-700 dark:text-slate-200">
                      オフライン参照
                    </span>
                  ) : null}
                </div>
                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                  取得: {item.fetchedAtLabel} ／ 期限: {item.expiresAtLabel}
                </span>
              </div>

              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{item.title}</p>
              <p className="text-slate-600 dark:text-slate-300">{item.snippet}</p>

              {item.searchHitChoices &&
              item.searchHitChoices.length > 0 &&
              onPinSearchHitAsLawNode ? (
                <div className="flex flex-wrap gap-1">
                  {item.searchHitChoices.map((hit) => (
                    <button
                      key={hit.lawId}
                      type="button"
                      onClick={() => void onPinSearchHitAsLawNode(hit.lawId)}
                      className="min-h-[44px] rounded border border-sky-300 bg-white px-2 text-sky-800 dark:border-sky-700 dark:bg-slate-900 dark:text-sky-200"
                    >
                      LAW-として登録: {hit.lawTitle}
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onInspectItem(item.cacheKey)}
                  className="min-h-[44px] rounded border border-slate-300 bg-white px-3 text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                >
                  内容を見る
                </button>
                {item.canPinDirectly ? (
                  <button
                    type="button"
                    onClick={() => void onPinToCaseAsLawNode(item.cacheKey)}
                    className="min-h-[44px] rounded border border-slate-900 bg-slate-900 px-3 font-semibold text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900"
                  >
                    LAW-として事案に登録
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => void onRefreshItem(item.cacheKey)}
                  className="min-h-[44px] rounded border border-slate-300 bg-white px-3 text-slate-700 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200"
                >
                  最新を取得
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteItem(item.cacheKey)}
                  className="min-h-[44px] rounded border border-rose-300 bg-white px-3 text-rose-700 dark:border-rose-700 dark:bg-slate-900 dark:text-rose-300"
                >
                  削除
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
