/**
 * 実装 D-05: UnifiedIdAndBacklinkEngine
 * 参照IF定義書: docs/interfaces/D05-unified-id-and-backlink-engine.md
 * 所属抽象層: pure-logic-boundary (domain-identity)
 */
import type { EntityKind, Result } from '../common/contracts';
import {
  type BacklinkEntry,
  type FormatEntityReferenceInput,
  type FormattedEntityReference,
  type ParsedEntityReference,
  type ParsedSubAnchor,
  type SubAnchorSpec,
  UNDATED_EVENT_ID_SEGMENT,
  type UnifiedIdAndBacklinkEngine,
} from './unifiedIdAndBacklinkEngine.contract';

interface SequentialPrefixRule {
  readonly prefix: string;
  readonly kind: EntityKind;
  readonly allowBranch: boolean;
}

interface DatedPrefixRule {
  readonly prefix: string;
  readonly kind: EntityKind;
  readonly digits: 3 | 4;
  readonly maxSeq: number;
}

const SEQUENTIAL_RULES: readonly SequentialPrefixRule[] = [
  { prefix: 'E', kind: 'evidence', allowBranch: true },
  { prefix: 'DOC', kind: 'document', allowBranch: false },
  { prefix: 'AGR', kind: 'agreement', allowBranch: false },
  { prefix: 'CLM', kind: 'claim', allowBranch: false },
  { prefix: 'ACT', kind: 'actor', allowBranch: false },
  { prefix: 'LAW', kind: 'law', allowBranch: false },
  { prefix: 'CTX', kind: 'context', allowBranch: false },
];

const DATED_RULES: readonly DatedPrefixRule[] = [
  { prefix: 'MSG', kind: 'message', digits: 4, maxSeq: 9999 },
  { prefix: 'TX', kind: 'transaction', digits: 4, maxSeq: 9999 },
  { prefix: 'EVT', kind: 'event', digits: 4, maxSeq: 9999 },
  { prefix: 'DDL', kind: 'deadline', digits: 3, maxSeq: 999 },
];

const MAX_AUDIO_SECONDS = 360_000;
const CLAUSE_NUMBER_RE = /^[1-9]\d*(?:-[1-9]\d*)*$/;
const LAW_ARTICLE_NUM_RE = /^[1-9]\d*(?:_[1-9]\d*)*$/;
const HEADING_SLUG_RE = /^[a-zA-Z0-9_-]{1,64}$/;

function isValidCalendarYmd(ymd: string): boolean {
  if (!/^\d{8}$/.test(ymd)) {
    return false;
  }
  const year = Number(ymd.slice(0, 4));
  const month = Number(ymd.slice(4, 6));
  const day = Number(ymd.slice(6, 8));
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function parseTimestampToSeconds(raw: string): number | null {
  const parts = raw.split(':');
  if (parts.length !== 2 && parts.length !== 3) {
    return null;
  }
  if (parts.some((p) => !/^\d{2}$/.test(p))) {
    return null;
  }
  const nums = parts.map((p) => Number(p));
  if (parts.length === 2) {
    const [minutes, seconds] = nums;
    if (minutes >= 60 || seconds >= 60) return null;
    return minutes * 60 + seconds;
  }
  const [hours, minutes, seconds] = nums;
  if (hours > 99 || minutes >= 60 || seconds >= 60) return null;
  return hours * 3600 + minutes * 60 + seconds;
}

function formatSecondsTimestamp(totalSeconds: number, useHours: boolean): string {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const mm = String(minutes).padStart(2, '0');
  const ss = String(seconds).padStart(2, '0');
  if (useHours) {
    return `${String(hours).padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

function isSubAnchorAllowedForKind(
  entityKind: EntityKind,
  subKind: SubAnchorSpec['kind'],
): boolean {
  switch (subKind) {
    case 'pdf-page':
    case 'audio-range':
    case 'passbook-row':
      return entityKind === 'evidence';
    case 'clause':
      return entityKind === 'agreement';
    case 'doc-version':
    case 'heading':
      return entityKind === 'document';
    case 'law-article':
      return entityKind === 'law';
    default:
      return false;
  }
}

function formatSubAnchorSpec(subAnchor: SubAnchorSpec): Result<string> {
  switch (subAnchor.kind) {
    case 'pdf-page': {
      if (!Number.isInteger(subAnchor.pageNumber) || subAnchor.pageNumber < 1) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'PDFページ番号は1以上の整数である必要があります。',
          },
        };
      }
      return { ok: true, value: `#p${subAnchor.pageNumber}` };
    }
    case 'passbook-row': {
      if (!Number.isInteger(subAnchor.rowNumber) || subAnchor.rowNumber < 1) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '通帳行番号は1以上の整数である必要があります。',
          },
        };
      }
      return { ok: true, value: `#row${subAnchor.rowNumber}` };
    }
    case 'audio-range': {
      const { startSeconds, endSeconds } = subAnchor;
      if (
        !Number.isInteger(startSeconds) ||
        !Number.isInteger(endSeconds) ||
        startSeconds < 0 ||
        endSeconds < startSeconds ||
        endSeconds >= MAX_AUDIO_SECONDS
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '音声区間は 0 以上 360000 未満の整数かつ start <= end である必要があります。',
          },
        };
      }
      const useHours = startSeconds >= 3600 || endSeconds >= 3600;
      const startText = formatSecondsTimestamp(startSeconds, useHours);
      const endText = formatSecondsTimestamp(endSeconds, useHours);
      return { ok: true, value: `@${startText}-${endText}` };
    }
    case 'clause': {
      if (
        typeof subAnchor.clauseNumber !== 'string' ||
        !CLAUSE_NUMBER_RE.test(subAnchor.clauseNumber)
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '条項番号は先頭ゼロなしの正整数（枝番はハイフン区切り）である必要があります。',
          },
        };
      }
      return { ok: true, value: `#clause${subAnchor.clauseNumber}` };
    }
    case 'doc-version': {
      if (!Number.isInteger(subAnchor.version) || subAnchor.version < 1) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '文書版番号は1以上の整数である必要があります。',
          },
        };
      }
      return { ok: true, value: `v${subAnchor.version}` };
    }
    case 'law-article': {
      if (
        typeof subAnchor.articleNum !== 'string' ||
        !LAW_ARTICLE_NUM_RE.test(subAnchor.articleNum)
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message:
              '条文番号は先頭ゼロなしの正整数（枝番はアンダースコア区切り）である必要があります。',
          },
        };
      }
      if (
        subAnchor.paragraphNum !== undefined &&
        (!Number.isInteger(subAnchor.paragraphNum) || subAnchor.paragraphNum < 1)
      ) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '項番号は1以上の整数である必要があります。' },
        };
      }
      const suffix = subAnchor.paragraphNum !== undefined ? `-p${subAnchor.paragraphNum}` : '';
      return { ok: true, value: `#art${subAnchor.articleNum}${suffix}` };
    }
    case 'heading': {
      if (subAnchor.headingSlug === undefined) {
        return { ok: true, value: '#heading' };
      }
      if (
        typeof subAnchor.headingSlug !== 'string' ||
        !HEADING_SLUG_RE.test(subAnchor.headingSlug)
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message:
              '見出しスラッグは 1〜64 文字の英数字・ハイフン・アンダースコアである必要があります。',
          },
        };
      }
      return { ok: true, value: `#heading-${subAnchor.headingSlug}` };
    }
    default:
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '未対応のサブアンカー種別です。' },
      };
  }
}

function parseSubAnchor(rawAnchor: string): Result<ParsedSubAnchor> {
  if (rawAnchor.startsWith('@')) {
    const body = rawAnchor.slice(1);
    const rangeMatch = /^(\d{2}:\d{2}(?::\d{2})?)-(\d{2}:\d{2}(?::\d{2})?)$/.exec(body);
    if (!rangeMatch) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '音声区間サブアンカー形式が不正です。' },
      };
    }
    const startSec = parseTimestampToSeconds(rangeMatch[1]);
    const endSec = parseTimestampToSeconds(rangeMatch[2]);
    if (startSec === null || endSec === null || endSec < startSec) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '音声区間の終了時刻は開始時刻以上かつ有効な時刻表記である必要があります。',
        },
      };
    }
    return {
      ok: true,
      value: { raw: rawAnchor, kind: 'audio-range', normalizedValue: body },
    };
  }

  if (!rawAnchor.startsWith('#') || rawAnchor.length < 2) {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', message: 'サブアンカー形式が不正です。' },
    };
  }

  const fragment = rawAnchor.slice(1);

  const pageMatch = /^p([1-9]\d*)$/.exec(fragment);
  if (pageMatch) {
    return {
      ok: true,
      value: { raw: rawAnchor, kind: 'pdf-page', normalizedValue: `p${pageMatch[1]}` },
    };
  }

  const rowMatch = /^row([1-9]\d*)$/.exec(fragment);
  if (rowMatch) {
    return {
      ok: true,
      value: { raw: rawAnchor, kind: 'passbook-row', normalizedValue: `row${rowMatch[1]}` },
    };
  }

  const clauseMatch = /^clause([1-9]\d*(?:-[1-9]\d*)*)$/.exec(fragment);
  if (clauseMatch) {
    return {
      ok: true,
      value: { raw: rawAnchor, kind: 'clause', normalizedValue: `clause${clauseMatch[1]}` },
    };
  }

  const versionMatch = /^v([1-9]\d*)$/.exec(fragment);
  if (versionMatch) {
    return {
      ok: true,
      value: { raw: rawAnchor, kind: 'doc-version', normalizedValue: `v${versionMatch[1]}` },
    };
  }

  const lawMatch = /^art([1-9]\d*(?:_[1-9]\d*)*)(?:-p([1-9]\d*))?$/.exec(fragment);
  if (lawMatch) {
    const normalized =
      lawMatch[2] !== undefined ? `art${lawMatch[1]}-p${lawMatch[2]}` : `art${lawMatch[1]}`;
    return {
      ok: true,
      value: { raw: rawAnchor, kind: 'law-article', normalizedValue: normalized },
    };
  }

  if (/^heading(?:-[a-zA-Z0-9_-]{1,64})?$/.test(fragment)) {
    return { ok: true, value: { raw: rawAnchor, kind: 'heading', normalizedValue: fragment } };
  }

  return {
    ok: false,
    error: { code: 'INVALID_INPUT', message: '未対応または不正なサブアンカー記法です。' },
  };
}

export const unifiedIdAndBacklinkEngine: UnifiedIdAndBacklinkEngine = {
  validateEntityId(id: string) {
    if (typeof id !== 'string' || id.trim().length === 0 || id !== id.trim()) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: 'IDが空または不正な空白を含んでいます。' },
      };
    }

    for (const rule of SEQUENTIAL_RULES) {
      const pattern = rule.allowBranch
        ? new RegExp(`^${rule.prefix}-(\\d{3,})(?:-(\\d+))?$`)
        : new RegExp(`^${rule.prefix}-(\\d{3,})$`);
      const match = pattern.exec(id);
      if (!match) {
        continue;
      }
      const seq = Number(match[1]);
      if (!Number.isInteger(seq) || seq < 1) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'IDの連番は1以上である必要があります。' },
        };
      }
      const baseId = `${rule.prefix}-${match[1]}`;
      if (match[2] !== undefined) {
        const branch = Number(match[2]);
        if (!Number.isInteger(branch) || branch < 1) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: '枝番は1以上の整数である必要があります。' },
          };
        }
        return {
          ok: true,
          value: { entityKind: rule.kind, baseId, branchNumber: branch },
        };
      }
      return { ok: true, value: { entityKind: rule.kind, baseId } };
    }

    for (const rule of DATED_RULES) {
      const pattern = new RegExp(`^${rule.prefix}-(\\d{8})-(\\d{${rule.digits}})$`);
      const match = pattern.exec(id);
      if (!match) {
        continue;
      }
      if (!isValidCalendarYmd(match[1])) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'ID内の日付(YYYYMMDD)が実在しません。' },
        };
      }
      const seq = Number(match[2]);
      if (!Number.isInteger(seq) || seq < 1 || seq > rule.maxSeq) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '日付付きIDの連番が範囲外です。' },
        };
      }
      return { ok: true, value: { entityKind: rule.kind, baseId: id } };
    }

    const undatedEvtMatch = new RegExp(`^EVT-${UNDATED_EVENT_ID_SEGMENT}-(\\d{4})$`).exec(id);
    if (undatedEvtMatch) {
      const seq = Number(undatedEvtMatch[1]);
      if (!Number.isInteger(seq) || seq < 1) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '無日付出来事IDの連番は1以上である必要があります。',
          },
        };
      }
      return { ok: true, value: { entityKind: 'event', baseId: id } };
    }

    const legacyAiEvtMatch = /^EVT-(\d{8})-([a-z0-9]+(?:_\d+)?)$/.exec(id);
    if (legacyAiEvtMatch && isValidCalendarYmd(legacyAiEvtMatch[1])) {
      return { ok: true, value: { entityKind: 'event', baseId: id } };
    }

    return {
      ok: false,
      error: { code: 'INVALID_INPUT', message: '全11種統一IDフォーマットに一致しません。' },
    };
  },

  parseReference(rawRef: string): Result<ParsedEntityReference> {
    if (typeof rawRef !== 'string' || rawRef.trim().length === 0 || rawRef !== rawRef.trim()) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '参照文字列が空または不正です。' },
      };
    }

    const atIdx = rawRef.indexOf('@');
    const hashIdx = rawRef.indexOf('#');

    // Canonical DOC-001v2 (without #)
    if (atIdx === -1 && hashIdx === -1) {
      const docVerMatch = /^(DOC-\d{3,})v(.+)$/.exec(rawRef);
      if (docVerMatch) {
        const validatedDoc = this.validateEntityId(docVerMatch[1]);
        if (!validatedDoc.ok) {
          return validatedDoc;
        }
        const verStr = docVerMatch[2];
        if (!/^[1-9]\d*$/.test(verStr)) {
          return {
            ok: false,
            error: {
              code: 'INVALID_INPUT',
              message: '文書版サブアンカーは先頭ゼロなしの1以上の整数である必要があります。',
            },
          };
        }
        return {
          ok: true,
          value: {
            baseId: validatedDoc.value.baseId,
            entityKind: validatedDoc.value.entityKind,
            subAnchor: {
              raw: `v${verStr}`,
              kind: 'doc-version',
              normalizedValue: `v${verStr}`,
            },
          },
        };
      }
    }

    let splitIdx = -1;
    if (atIdx !== -1 && hashIdx !== -1) {
      splitIdx = Math.min(atIdx, hashIdx);
    } else if (atIdx !== -1) {
      splitIdx = atIdx;
    } else if (hashIdx !== -1) {
      splitIdx = hashIdx;
    }

    const idPart = splitIdx === -1 ? rawRef : rawRef.slice(0, splitIdx);
    const anchorPart = splitIdx === -1 ? null : rawRef.slice(splitIdx);

    const validated = this.validateEntityId(idPart);
    if (!validated.ok) {
      return validated;
    }

    if (anchorPart === null) {
      return {
        ok: true,
        value: {
          baseId: validated.value.baseId,
          entityKind: validated.value.entityKind,
          ...(validated.value.branchNumber !== undefined
            ? { branchNumber: validated.value.branchNumber }
            : {}),
        },
      };
    }

    const parsedAnchor = parseSubAnchor(anchorPart);
    if (!parsedAnchor.ok) {
      return parsedAnchor;
    }

    return {
      ok: true,
      value: {
        baseId: validated.value.baseId,
        entityKind: validated.value.entityKind,
        ...(validated.value.branchNumber !== undefined
          ? { branchNumber: validated.value.branchNumber }
          : {}),
        subAnchor: parsedAnchor.value,
      },
    };
  },

  formatReference(input: FormatEntityReferenceInput): Result<FormattedEntityReference> {
    const validated = this.validateEntityId(input.baseId);
    if (!validated.ok) {
      return validated;
    }

    if (input.branchNumber !== undefined) {
      if (validated.value.branchNumber !== undefined) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '既に枝番を含む baseId へ branchNumber を重複指定できません。',
          },
        };
      }
      if (validated.value.entityKind !== 'evidence') {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '枝番（branchNumber）は証跡（E-）のみに指定できます。',
          },
        };
      }
      if (!Number.isInteger(input.branchNumber) || input.branchNumber < 1) {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: '枝番は1以上の整数である必要があります。' },
        };
      }
    }

    const effectiveBranch = validated.value.branchNumber ?? input.branchNumber;
    const idWithBranch =
      effectiveBranch !== undefined
        ? `${validated.value.baseId}-${effectiveBranch}`
        : validated.value.baseId;

    if (input.subAnchor === undefined) {
      return {
        ok: true,
        value: {
          rawRef: idWithBranch,
          bracketedRef: `[${idWithBranch}]`,
          anchorOnly: '',
        },
      };
    }

    if (!isSubAnchorAllowedForKind(validated.value.entityKind, input.subAnchor.kind)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: `エンティティ種別 (${validated.value.entityKind}) にはサブアンカー種別 (${input.subAnchor.kind}) を付与できません。`,
        },
      };
    }

    const formattedAnchor = formatSubAnchorSpec(input.subAnchor);
    if (!formattedAnchor.ok) {
      return formattedAnchor;
    }

    const rawRef = `${idWithBranch}${formattedAnchor.value}`;
    return {
      ok: true,
      value: {
        rawRef,
        bracketedRef: `[${rawRef}]`,
        anchorOnly: formattedAnchor.value,
      },
    };
  },

  allocateNextId(
    kind: EntityKind,
    existingIds: readonly string[],
    dateYmd?: string,
  ): Result<string> {
    const datedRule = DATED_RULES.find((r) => r.kind === kind);
    if (datedRule) {
      if (datedRule.kind === 'event' && (!dateYmd || dateYmd.trim().length === 0)) {
        const prefixUndated = `EVT-${UNDATED_EVENT_ID_SEGMENT}-`;
        let maxSeq = 0;
        for (const existing of existingIds) {
          if (!existing.startsWith(prefixUndated)) {
            continue;
          }
          const suffix = existing.slice(prefixUndated.length);
          if (/^\d+$/.test(suffix)) {
            const seq = Number(suffix);
            if (seq > maxSeq) maxSeq = seq;
          }
        }
        const nextSeq = maxSeq + 1;
        return {
          ok: true,
          value: `${prefixUndated}${String(nextSeq).padStart(datedRule.digits, '0')}`,
        };
      }
      if (!dateYmd || !isValidCalendarYmd(dateYmd)) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: '日付必須種別の採番には有効なdateYmd(YYYYMMDD)が必要です。',
          },
        };
      }
      const prefixWithDate = `${datedRule.prefix}-${dateYmd}-`;
      let maxSeq = 0;
      for (const existing of existingIds) {
        if (!existing.startsWith(prefixWithDate)) {
          continue;
        }
        const suffix = existing.slice(prefixWithDate.length);
        if (/^\d+$/.test(suffix)) {
          const seq = Number(suffix);
          if (seq > maxSeq) {
            maxSeq = seq;
          }
        }
      }
      const nextSeq = maxSeq + 1;
      if (nextSeq > datedRule.maxSeq) {
        return {
          ok: false,
          error: {
            code: 'INVARIANT_VIOLATION',
            message: `同一日付の連番上限(${datedRule.maxSeq})を超過しました。`,
          },
        };
      }
      return {
        ok: true,
        value: `${prefixWithDate}${String(nextSeq).padStart(datedRule.digits, '0')}`,
      };
    }

    const seqRule = SEQUENTIAL_RULES.find((r) => r.kind === kind);
    if (!seqRule) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '未対応のエンティティ種別です。' },
      };
    }

    const pattern = new RegExp(`^${seqRule.prefix}-(\\d{3,})(?:-\\d+)?$`);
    let maxSeq = 0;
    for (const existing of existingIds) {
      const match = pattern.exec(existing);
      if (match) {
        const seq = Number(match[1]);
        if (seq > maxSeq) {
          maxSeq = seq;
        }
      }
    }
    const nextSeq = maxSeq + 1;
    return {
      ok: true,
      value: `${seqRule.prefix}-${String(nextSeq).padStart(3, '0')}`,
    };
  },

  buildBacklinkGraph(links) {
    const graphMap = new Map<string, Map<string, BacklinkEntry>>();

    for (const link of links) {
      const validatedSource = this.validateEntityId(link.sourceId);
      if (!validatedSource.ok) {
        return validatedSource;
      }

      for (const targetRef of link.targetRefs) {
        const parsedTarget = this.parseReference(targetRef);
        if (!parsedTarget.ok) {
          return parsedTarget;
        }
        if (parsedTarget.value.baseId === validatedSource.value.baseId) {
          return {
            ok: false,
            error: {
              code: 'INVARIANT_VIOLATION',
              message: '同一エンティティへの自己参照リンクは禁止されています。',
            },
          };
        }

        const bucketKey = parsedTarget.value.baseId;
        let bucket = graphMap.get(bucketKey);
        if (!bucket) {
          bucket = new Map<string, BacklinkEntry>();
          graphMap.set(bucketKey, bucket);
        }

        const dedupKey = `${validatedSource.value.baseId}|${link.sourceKind}|${link.relationLabel}|${targetRef}`;
        if (!bucket.has(dedupKey)) {
          bucket.set(dedupKey, {
            sourceId: validatedSource.value.baseId,
            sourceKind: link.sourceKind,
            relationLabel: link.relationLabel,
            targetRef,
          });
        }
      }
    }

    const sortedTargetKeys = [...graphMap.keys()].sort((a, b) => a.localeCompare(b));
    const result: Record<string, readonly BacklinkEntry[]> = {};
    for (const key of sortedTargetKeys) {
      const entries = [...(graphMap.get(key)?.values() ?? [])].sort((left, right) => {
        const bySource = left.sourceId.localeCompare(right.sourceId);
        if (bySource !== 0) return bySource;
        const byLabel = left.relationLabel.localeCompare(right.relationLabel);
        if (byLabel !== 0) return byLabel;
        return left.targetRef.localeCompare(right.targetRef);
      });
      result[key] = entries;
    }

    return { ok: true, value: result };
  },

  queryBacklinksForEntity(targetId, backlinks) {
    const validated = this.validateEntityId(targetId);
    if (!validated.ok) {
      return validated;
    }
    const references = backlinks[validated.value.baseId] ?? [];
    return {
      ok: true,
      value: references,
    };
  },

  evaluateSoftDeleteImpact(targetId, backlinks) {
    const validated = this.validateEntityId(targetId);
    if (!validated.ok) {
      return validated;
    }
    const references = backlinks[validated.value.baseId] ?? [];
    return {
      ok: true,
      value: {
        impactedCount: references.length,
        references,
        requiresWarning: references.length > 0,
      },
    };
  },
};
