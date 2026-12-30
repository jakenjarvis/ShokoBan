/**
 * 実装 D-23: ExhibitNumberingAndBriefEngine
 * 参照IF定義書: docs/interfaces/D23-exhibit-numbering-and-brief-engine.md
 * 所属抽象層: pure-logic-boundary (domain-output)
 */
import type {
  DomainErrorCode,
  EvidenceDescriptionRow,
  NameDisplayMode,
  OutputPosition,
  Result,
} from '../common/contracts';
import type {
  AdmissionDenialRow,
  AdmissionDenialStance,
  AssignedExhibitItem,
  DefendantAnswerDraftInput,
  DefendantAnswerDraftResult,
  ExhibitNumberingAndBriefEngine,
  ExhibitSourceItem,
} from './exhibitNumberingAndBriefEngine.contract';

const VALID_POSITIONS = new Set<OutputPosition>(['neutral', 'plaintiff', 'defendant']);
const VALID_DISPLAY_MODES = new Set<NameDisplayMode>(['real-name', 'pseudonym']);
const VALID_STANCES = new Set<AdmissionDenialStance>([
  'admit',
  'deny',
  'unknown',
  'pending',
  'dispute-partially',
]);

const STANCE_LABELS: Readonly<Record<AdmissionDenialStance, string>> = {
  admit: '認める',
  deny: '否認する',
  unknown: '不知',
  pending: '未決（要確認）',
  'dispute-partially': '一部否認（争う）',
};

const ATTORNEY_ACT_72_DISCLAIMER =
  '本ドラフトは当事者の事実整理および認否一覧の整理補助を目的とした下書きであり、弁護士法72条に基づく法的判断・代理書面作成を行うものではありません。裁判所への提出前に必ずご自身または弁護士による精査を行ってください。';

const UNREDACTED_IMAGE_WARNING =
  '仮名出力モードですが未黒塗り画像が含まれています。氏名・住所・口座番号等の映り込みがないか黒塗り加工を確認してください。';
const PSEUDONYM_DECK_NOTICE =
  '仮名表示モードで出力されています。画面共有・印刷前に未黒塗り画像や添付PDF内の実名残存を確認してください。';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function formatExhibitLabel(
  position: OutputPosition,
  mainNumber: number,
  branchNumber: number | null,
): string {
  if (position === 'neutral') {
    return branchNumber !== null ? `資料${mainNumber}-${branchNumber}` : `資料${mainNumber}`;
  }
  const prefix = position === 'plaintiff' ? '甲' : '乙';
  return branchNumber !== null
    ? `${prefix}第${mainNumber}号証の${branchNumber}`
    : `${prefix}第${mainNumber}号証`;
}

function getPositionLabel(position: OutputPosition): string {
  if (position === 'plaintiff') {
    return '原告側提出用';
  }
  if (position === 'defendant') {
    return '被告側提出用';
  }
  return '中立整理資料';
}

export const exhibitNumberingAndBriefEngine: ExhibitNumberingAndBriefEngine = {
  assignExhibits(
    position: OutputPosition,
    displayMode: NameDisplayMode,
    items: readonly ExhibitSourceItem[],
  ): Result<readonly AssignedExhibitItem[]> {
    if (!VALID_POSITIONS.has(position)) {
      return err('INVALID_INPUT', '未対応の出力立場（OutputPosition）です。');
    }
    if (!VALID_DISPLAY_MODES.has(displayMode)) {
      return err('INVALID_INPUT', '未対応の表示モード（NameDisplayMode）です。');
    }
    if (!Array.isArray(items)) {
      return err('INVALID_INPUT', 'items は配列である必要があります。');
    }

    const seenIds = new Set<string>();
    const groupCounts = new Map<string, number>();

    for (const item of items) {
      if (typeof item.evidenceId !== 'string' || item.evidenceId.trim().length === 0) {
        return err('INVALID_INPUT', 'evidenceId は空文字にできません。');
      }
      if (seenIds.has(item.evidenceId)) {
        return err('INVALID_INPUT', `evidenceId「${item.evidenceId}」が重複しています。`);
      }
      seenIds.add(item.evidenceId);

      if (
        item.branchIndex !== undefined &&
        (!Number.isInteger(item.branchIndex) || item.branchIndex <= 0)
      ) {
        return err('INVALID_INPUT', 'branchIndex は1以上の整数である必要があります。');
      }

      const normalizedGroup = item.groupKey?.trim();
      if (normalizedGroup && normalizedGroup.length > 0) {
        groupCounts.set(normalizedGroup, (groupCounts.get(normalizedGroup) ?? 0) + 1);
      }
    }

    const groupState = new Map<
      string,
      { mainNumber: number; nextBranch: number; usedBranches: Set<number> }
    >();
    let nextMainNumber = 1;
    const assigned: AssignedExhibitItem[] = [];

    for (const item of items) {
      const normalizedGroup = item.groupKey?.trim();
      let mainNumber: number;
      let branchNumber: number | null;

      if (normalizedGroup && normalizedGroup.length > 0) {
        let state = groupState.get(normalizedGroup);
        if (!state) {
          state = { mainNumber: nextMainNumber++, nextBranch: 1, usedBranches: new Set<number>() };
          groupState.set(normalizedGroup, state);
        }
        mainNumber = state.mainNumber;
        const multiItemGroup = (groupCounts.get(normalizedGroup) ?? 0) > 1;
        if (item.branchIndex !== undefined) {
          if (state.usedBranches.has(item.branchIndex)) {
            return err(
              'INVALID_INPUT',
              `同一グループ「${normalizedGroup}」内で枝番 ${item.branchIndex} が重複しています。`,
            );
          }
          const explicitBranch = item.branchIndex;
          branchNumber = explicitBranch;
          state.usedBranches.add(explicitBranch);
        } else if (multiItemGroup) {
          while (state.usedBranches.has(state.nextBranch)) {
            state.nextBranch += 1;
          }
          const autoBranch = state.nextBranch;
          branchNumber = autoBranch;
          state.usedBranches.add(autoBranch);
          state.nextBranch += 1;
        } else {
          branchNumber = null;
        }
      } else {
        mainNumber = nextMainNumber++;
        branchNumber = item.branchIndex ?? null;
      }

      assigned.push({
        evidenceId: item.evidenceId,
        mainNumber,
        branchNumber,
        displayLabel: formatExhibitLabel(position, mainNumber, branchNumber),
        pseudonymImageWarning:
          displayMode === 'pseudonym' && item.hasUnredactedImage ? UNREDACTED_IMAGE_WARNING : null,
      });
    }

    return ok(assigned);
  },

  buildEvidenceDescriptionRows(
    assigned: readonly AssignedExhibitItem[],
    sources: readonly ExhibitSourceItem[],
    auditHistorySummaryByEvidenceId?: Readonly<Record<string, string>>,
  ): Result<readonly EvidenceDescriptionRow[]> {
    if (!Array.isArray(assigned) || !Array.isArray(sources)) {
      return err('INVALID_INPUT', 'assigned および sources は配列である必要があります。');
    }

    const sourceById = new Map<string, ExhibitSourceItem>();
    for (const source of sources) {
      if (sourceById.has(source.evidenceId)) {
        return err(
          'INVALID_INPUT',
          `sources 内に重複 evidenceId「${source.evidenceId}」があります。`,
        );
      }
      sourceById.set(source.evidenceId, source);
    }

    const rows: EvidenceDescriptionRow[] = [];
    for (const item of assigned) {
      const source = sourceById.get(item.evidenceId);
      if (!source) {
        return err(
          'INVALID_INPUT',
          `採番済証跡「${item.evidenceId}」に対応する原本メタデータが見つかりません。`,
        );
      }

      rows.push({
        exhibitLabel: item.displayLabel,
        evidenceId: item.evidenceId,
        title: source.title,
        sha256: source.sha256,
        lastVerifiedAtIso: source.lastVerifiedAtIso,
        processingSummary: source.processingSummary,
        basisLawIds: [...source.basisLawIds],
        ...(source.redactionDetails !== undefined
          ? {
              redactionDetails: source.redactionDetails.map((detail) => ({
                pageNumber: detail.pageNumber,
                reason: detail.reason,
                basisLawIds: [...detail.basisLawIds],
              })),
            }
          : {}),
        auditHistorySummary: auditHistorySummaryByEvidenceId?.[item.evidenceId] ?? null,
      });
    }

    return ok(rows);
  },

  buildAdmissionDenialTable(
    position: OutputPosition,
    claims: readonly AdmissionDenialRow[],
  ): Result<readonly AdmissionDenialRow[]> {
    if (!VALID_POSITIONS.has(position)) {
      return err('INVALID_INPUT', '未対応の出力立場（OutputPosition）です。');
    }
    if (!Array.isArray(claims)) {
      return err('INVALID_INPUT', 'claims は配列である必要があります。');
    }

    const seenClaimIds = new Set<string>();
    const normalized: AdmissionDenialRow[] = [];

    for (const claim of claims) {
      if (typeof claim.claimId !== 'string' || claim.claimId.trim().length === 0) {
        return err('INVALID_INPUT', 'claimId は空文字にできません。');
      }
      if (seenClaimIds.has(claim.claimId)) {
        return err('INVALID_INPUT', `claimId「${claim.claimId}」が重複しています。`);
      }
      if (typeof claim.summary !== 'string' || claim.summary.trim().length === 0) {
        return err('INVALID_INPUT', '主張サマリは空文字にできません。');
      }
      if (!VALID_STANCES.has(claim.stance)) {
        return err('INVALID_INPUT', '未対応の認否区分（stance）です。');
      }

      seenClaimIds.add(claim.claimId);
      normalized.push({
        claimId: claim.claimId,
        summary: claim.summary.trim(),
        stance: claim.stance,
        counterBasisIds: [...claim.counterBasisIds],
        ...(claim.rebuttalNote !== undefined && claim.rebuttalNote.trim().length > 0
          ? { rebuttalNote: claim.rebuttalNote.trim() }
          : {}),
      });
    }

    return ok(normalized);
  },

  buildDefendantAnswerDraft(input: DefendantAnswerDraftInput): Result<DefendantAnswerDraftResult> {
    if (!input || typeof input !== 'object') {
      return err('INVALID_INPUT', '答弁書ドラフト生成入力が不正です。');
    }
    const cleanTitle = typeof input.caseTitle === 'string' ? input.caseTitle.trim() : '';
    if (cleanTitle.length === 0) {
      return err('INVALID_INPUT', '事案名（caseTitle）は空文字にできません。');
    }
    if (!VALID_DISPLAY_MODES.has(input.displayMode)) {
      return err('INVALID_INPUT', '未対応の表示モード（NameDisplayMode）です。');
    }
    const tableRes = this.buildAdmissionDenialTable('defendant', input.claims);
    if (!tableRes.ok) {
      return tableRes;
    }

    const claims = tableRes.value;
    const pendingCount = claims.filter((item) => item.stance === 'pending').length;
    const modeLabel = input.displayMode === 'pseudonym' ? '仮名表示' : '実名表示';
    const exhibitMap = input.exhibitLabelByEvidenceId ?? {};

    const contexts = (input.contexts ?? []).filter(
      (ctx) => ctx.contextId.trim().length > 0 && ctx.title.trim().length > 0,
    );

    const lines: string[] = [
      `# 答弁書ドラフト（${cleanTitle}）`,
      '',
      `- 表示モード: ${modeLabel}`,
      `- 認否対象項目数: ${claims.length}件（うち未決 ${pendingCount}件）`,
      '',
    ];

    if (contexts.length > 0) {
      lines.push('## 前提事実・背景事情');
      for (const ctx of contexts) {
        const periodSuffix = ctx.periodNote?.trim() ? `（期間: ${ctx.periodNote.trim()}）` : '';
        lines.push(`- [${ctx.contextId}] ${ctx.title.trim()}${periodSuffix}`);
        if (ctx.description.trim().length > 0) {
          lines.push(`  - ${ctx.description.trim()}`);
        }
      }
      lines.push('');
    }

    lines.push(
      '## 第1 請求の趣旨に対する答弁',
      '1 原告の請求を棄却する。',
      '2 訴訟費用は原告の負担とする。',
      'との判決を求める。',
      '',
      '## 第2 請求の原因に対する認否および反論',
    );

    if (claims.length === 0) {
      lines.push(
        '（現在、相手方主張レコードが未登録です。主張・認否パネルから登録してください。）',
      );
    } else {
      claims.forEach((claim, index) => {
        const stanceLabel = STANCE_LABELS[claim.stance];
        const basisText =
          claim.counterBasisIds.length > 0
            ? claim.counterBasisIds
                .map((basisId) => {
                  const exhibitLabel = exhibitMap[basisId];
                  return exhibitLabel ? `${exhibitLabel}（${basisId}）` : basisId;
                })
                .join('、')
            : '（反証資料未指定）';
        lines.push(`### ${index + 1}. ${claim.claimId}：${claim.summary}`);
        lines.push(`- 認否: ${stanceLabel}`);
        lines.push(`- 反証・根拠資料: ${basisText}`);
        if (claim.rebuttalNote) {
          lines.push(`- 反論・補足メモ: ${claim.rebuttalNote}`);
        }
        lines.push('');
      });
    }

    lines.push('---');
    lines.push(`> 注意（免責）: ${ATTORNEY_ACT_72_DISCLAIMER}`);

    return ok({
      markdown: lines.join('\n'),
      totalClaimCount: claims.length,
      pendingCount,
      disclaimer: ATTORNEY_ACT_72_DISCLAIMER,
    });
  },

  buildPresentationDeckModel(input) {
    if (!VALID_POSITIONS.has(input.position)) {
      return err('INVALID_INPUT', '未対応の出力立場（OutputPosition）です。');
    }
    if (!VALID_DISPLAY_MODES.has(input.displayMode)) {
      return err('INVALID_INPUT', '未対応の表示モード（NameDisplayMode）です。');
    }
    const cleanTitle = typeof input.caseTitle === 'string' ? input.caseTitle.trim() : '';
    if (cleanTitle.length === 0) {
      return err('INVALID_INPUT', 'caseTitle は空文字にできません。');
    }

    const modeSuffix = input.displayMode === 'pseudonym' ? '（仮名表示）' : '（実名表示）';
    const headerLabel = `[${getPositionLabel(input.position)}]${modeSuffix} ${cleanTitle}`;

    const warnings: string[] = [];
    for (const exhibit of input.exhibits) {
      if (exhibit.pseudonymImageWarning) {
        warnings.push(`${exhibit.displayLabel}: ${exhibit.pseudonymImageWarning}`);
      }
    }
    if (input.displayMode === 'pseudonym') {
      warnings.push(PSEUDONYM_DECK_NOTICE);
    }

    const contexts = (input.contexts ?? []).filter(
      (ctx) => ctx.contextId.trim().length > 0 && ctx.title.trim().length > 0,
    );

    const slides: { readonly title: string; readonly bullets: readonly string[] }[] = [
      {
        title: cleanTitle,
        bullets: [
          `出力区分: ${getPositionLabel(input.position)}${modeSuffix}`,
          `対象号証数: ${input.exhibits.length}件`,
          `主要時系列項目数: ${input.timelineSummaryLines.length}件`,
          ...(contexts.length > 0 ? [`前提事実・背景事情: ${contexts.length}件`] : []),
        ],
      },
    ];

    if (contexts.length > 0) {
      slides.push({
        title: '前提事実・背景事情',
        bullets: contexts.map((ctx) => {
          const periodSuffix = ctx.periodNote?.trim() ? `（${ctx.periodNote.trim()}）` : '';
          const descSuffix = ctx.description.trim() ? `: ${ctx.description.trim()}` : '';
          return `[${ctx.contextId}] ${ctx.title.trim()}${periodSuffix}${descSuffix}`;
        }),
      });
    }

    if (input.timelineSummaryLines.length > 0) {
      slides.push({
        title: '事実経過サマリ（時系列）',
        bullets: [...input.timelineSummaryLines],
      });
    }

    if (input.exhibits.length > 0) {
      slides.push({
        title: '提出号証一覧',
        bullets: input.exhibits.map(
          (exhibit) => `${exhibit.displayLabel}（${exhibit.evidenceId}）`,
        ),
      });
    }

    return ok({
      headerLabel,
      warnings,
      slides,
    });
  },
};
