/**
 * Pure mapper converting independent global e-Gov cache records (B-02)
 * into U-10 EgovCachedLawItemView items for both AiAndLawView and LibrarySettingsGuideView.
 */
import { EGOV_CACHE_KIND_CATALOG } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type {
  EgovKeywordSearchHit,
  NormalizedLawDocument,
} from '../../domain/legal/egovLawParser.contract';
import type { EgovCacheEntryRecord } from '../../store/runtime/uiAdapterBridge';
import type {
  EgovCachedLawItemView,
  EgovCachedLawKind,
  EgovCachedSearchHitChoice,
} from '../pure/egovCachedLawsPanel.contract';

const KIND_LABELS: Readonly<Record<EgovCachedLawKind, string>> = Object.fromEntries(
  EGOV_CACHE_KIND_CATALOG.map((entry) => [entry.value, entry.label]),
) as Readonly<Record<EgovCachedLawKind, string>>;

function formatDateTimeLabel(iso: string): string {
  if (!iso || iso.length < 16) return iso || '—';
  return iso.slice(0, 16).replace('T', ' ');
}

function extractSearchHitChoices(
  kind: EgovCachedLawKind,
  payloadJson: string,
): { readonly snippet: string; readonly choices: readonly EgovCachedSearchHitChoice[] } {
  try {
    const parsed: unknown = JSON.parse(payloadJson);
    if (kind === 'law-data' && parsed && typeof parsed === 'object') {
      const doc = parsed as Partial<NormalizedLawDocument>;
      const firstArt = doc.articles?.[0];
      const firstPara = firstArt?.paragraphs?.[0]?.text ?? '';
      const count = doc.articles?.length ?? 0;
      const snippet = firstPara
        ? `全${count}条 · ${firstArt?.title ?? ''} ${firstPara.slice(0, 120)}`
        : `${doc.lawTitle ?? ''}（全${count}条）`;
      return { snippet, choices: [] };
    }
    if (kind === 'title-search' && Array.isArray(parsed)) {
      const choices: EgovCachedSearchHitChoice[] = [];
      for (const item of parsed.slice(0, 20)) {
        if (item && typeof item === 'object') {
          const rec = item as { lawId?: unknown; lawTitle?: unknown; lawNum?: unknown };
          if (typeof rec.lawId === 'string' && typeof rec.lawTitle === 'string') {
            choices.push({
              lawId: rec.lawId,
              lawTitle: rec.lawTitle,
              lawNum: typeof rec.lawNum === 'string' ? rec.lawNum : '',
            });
          }
        }
      }
      const snippet =
        choices.length > 0
          ? `候補 ${choices.length} 件: ${choices
              .slice(0, 3)
              .map((c) => c.lawTitle)
              .join(' / ')}`
          : '一致候補 0 件';
      return { snippet, choices };
    }
    if (kind === 'keyword-search' && Array.isArray(parsed)) {
      const choices: EgovCachedSearchHitChoice[] = [];
      const seen = new Set<string>();
      for (const item of parsed.slice(0, 20)) {
        const hit = item as Partial<EgovKeywordSearchHit>;
        if (
          typeof hit.lawId === 'string' &&
          typeof hit.lawTitle === 'string' &&
          !seen.has(hit.lawId)
        ) {
          seen.add(hit.lawId);
          choices.push({
            lawId: hit.lawId,
            lawTitle: hit.lawTitle,
            lawNum: typeof hit.lawNum === 'string' ? hit.lawNum : '',
          });
        }
      }
      const firstHit = parsed[0] as Partial<EgovKeywordSearchHit> | undefined;
      const firstSnippet = firstHit?.snippets?.[0]?.text;
      const snippet = firstSnippet
        ? `該当 ${parsed.length} 件 · ${firstSnippet.slice(0, 120)}`
        : `該当 ${parsed.length} 件`;
      return { snippet, choices };
    }
    if (kind === 'law-revisions' && Array.isArray(parsed)) {
      return { snippet: `改正履歴 ${parsed.length} 件`, choices: [] };
    }
  } catch {
    return { snippet: payloadJson.slice(0, 100), choices: [] };
  }
  return { snippet: payloadJson.slice(0, 100), choices: [] };
}

export function mapEgovCacheRecordsToViewItems(
  records: readonly EgovCacheEntryRecord[],
  nowEpochMs: number,
): readonly EgovCachedLawItemView[] {
  return records.map((rec) => {
    const cachedMs = Date.parse(rec.cachedAtIso);
    const expiresMs = Number.isFinite(cachedMs) ? cachedMs + rec.ttlMs : nowEpochMs;
    const isExpired = Number.isFinite(cachedMs) ? nowEpochMs >= expiresMs : false;
    const expiresAtIso = Number.isFinite(expiresMs)
      ? new Date(expiresMs).toISOString()
      : rec.cachedAtIso;
    const { snippet, choices } = extractSearchHitChoices(rec.kind, rec.payloadJson);
    const title = rec.lawTitle?.trim() || rec.queryLabel || rec.lawId || rec.cacheKey;
    return {
      cacheKey: rec.cacheKey,
      kind: rec.kind,
      kindLabel: KIND_LABELS[rec.kind] ?? rec.kind,
      title,
      querySummary: rec.queryLabel,
      lawId: rec.lawId,
      lawNum: rec.lawNum,
      snippet,
      fetchedAtLabel: formatDateTimeLabel(rec.cachedAtIso),
      expiresAtLabel: formatDateTimeLabel(expiresAtIso),
      isExpired,
      canPinDirectly: rec.kind === 'law-data' && Boolean(rec.lawId),
      searchHitChoices: choices.length > 0 ? choices : undefined,
    };
  });
}
