import {
  AlertTriangle,
  Calculator,
  Download,
  FileText,
  GitBranch,
  Info,
  PlusCircle,
  ReceiptJapaneseYen,
  Trash2,
  Upload,
} from 'lucide-react';
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';
import type { FinancialTransaction } from '../domain/contracts';
import { contractPaymentLedgerEngine } from '../domain/finance/contractPaymentLedgerEngine';
import type {
  ActualTransaction,
  PassbookImportDirection,
  PassbookStatementRow,
  PaymentScheduleType,
  ScheduledTransaction,
} from '../domain/finance/contractPaymentLedgerEngine.contract';
import { statutoryClaimCalculator } from '../domain/finance/statutoryClaimCalculator';
import type { LeapYearDayCountMode } from '../domain/finance/statutoryClaimCalculator.contract';
import {
  browserTextSheetRasterizerPort,
  createCourtPdfExportAdapter,
  defaultBrowserOcrAndPdfInspectAdapter,
  paymentExcelExportAdapter,
  triggerBrowserDownload,
} from '../store/runtime/uiAdapterBridge';
import { useVault } from '../store/vaultStore';
import { BacklinkInspectorPanel } from './BacklinkInspectorPanel';
import { useModelessWindows } from './modeless/ModelessWindowContext';
import { HumanFirstEntityTitle } from './pure/HumanFirstEntityTitle';
import { BUTTON_GROUP_TRACK, BUTTON_ROLE_CLASS } from './ui/buttonGroupStyles';
import {
  LEAP_YEAR_MODE_OPTIONS,
  PASSBOOK_IMPORT_DIRECTION_OPTIONS,
  PAYMENT_SCHEDULE_OPTIONS,
  parseOneOf,
  TRANSACTION_KIND_OPTIONS,
} from './ui/enumSelectParsers';
import {
  BANK_CSV_IMPORT_MODE_CATALOG,
  DAY_COUNT_BASIS_CATALOG,
  PAYMENT_SCHEDULE_LEDGER_CATALOG,
  TRANSACTION_LEDGER_KIND_CATALOG,
} from './ui/selectCatalogs';

export type PaymentsSubTabId = 'ledger' | 'contracts' | 'bank-import';

export interface PaymentsLedgerViewProps {
  readonly focusedEntityId?: string | null;
  readonly focusedSubTab?: PaymentsSubTabId | null;
  readonly focusSeq?: number;
  readonly onJumpToGraph?: (refId: string) => void;
}

const SCHEDULE_TYPE_LABELS: Readonly<Record<PaymentScheduleType, string>> = {
  unset: '未分類',
  installment: '分割払',
  'lump-sum': '一括払',
  'monthly-recurring': '月額継続',
  milestone: '出来高・マイルストーン',
  'on-demand': '随時請求・都度払',
  other: 'その他',
};

function decodeBankStatementTextBytes(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('shift-jis').decode(bytes);
  }
}

export const PaymentsLedgerView: React.FC<PaymentsLedgerViewProps> = ({
  focusedEntityId,
  focusedSubTab,
  focusSeq,
  onJumpToGraph,
}) => {
  const {
    activeCase,
    globalData,
    livePseudonymMode,
    maskText,
    runTrackedTask,
    requestConfirmation,
    addAgreementAndExpand,
    addFinancialTransaction,
    addFinancialTransactionsBulk,
    addPaymentAllocation,
    transitionEntityTrashState,
    getCurrentIso,
  } = useVault();

  useEffect(() => {
    if (!focusedEntityId) return;
    const behavior: ScrollBehavior = focusSeq && focusSeq > 0 ? 'smooth' : 'auto';
    const selector = `[data-entity-id="${CSS.escape(focusedEntityId)}"]`;
    const target = document.querySelector<HTMLElement>(selector);
    target?.scrollIntoView({ behavior, block: 'center' });
  }, [focusedEntityId, focusSeq]);

  const browserCourtPdfAdapter = useMemo(
    () =>
      createCourtPdfExportAdapter({
        textSheetRasterizer: browserTextSheetRasterizerPort,
      }),
    [],
  );

  const { openWindow, policy: flowPolicy } = useModelessWindows();
  const [paymentsSubTab, setPaymentsSubTab] = useState<PaymentsSubTabId>(focusedSubTab ?? 'ledger');
  const [showLedgerForms, setShowLedgerForms] = useState(false);

  useEffect(() => {
    if (focusedSubTab && (focusSeq ?? 0) >= 0) {
      setPaymentsSubTab(focusedSubTab);
    }
  }, [focusedSubTab, focusSeq]);

  useEffect(() => {
    if (!focusedEntityId || (focusSeq ?? 0) < 0) return;
    if (focusedEntityId.startsWith('AGR-')) {
      setPaymentsSubTab('contracts');
    } else if (focusedEntityId.startsWith('TX-')) {
      setPaymentsSubTab('ledger');
    }
  }, [focusedEntityId, focusSeq]);

  // Agreement form (REQ-057)
  const [agrTitle, setAgrTitle] = useState('');
  const [agrScheduleType, setAgrScheduleType] = useState<PaymentScheduleType>('installment');
  const [agrStart, setAgrStart] = useState(() => getCurrentIso().slice(0, 10));
  const [agrMaturityDate, setAgrMaturityDate] = useState('');
  const [agrCount, setAgrCount] = useState(6);
  const [agrDueDay, setAgrDueDay] = useState(25);
  const [agrAmount, setAgrAmount] = useState(50000);
  const [agrRateBps, setAgrRateBps] = useState(300);
  const [agrBasisRef, setAgrBasisRef] = useState('');
  const [agrTerminationClauseRef, setAgrTerminationClauseRef] = useState('');
  const [agrPayerActorId, setAgrPayerActorId] = useState('');
  const [agrPayeeActorId, setAgrPayeeActorId] = useState('');
  const [agrError, setAgrError] = useState<string | null>(null);
  const [leapYearMode, setLeapYearMode] = useState<LeapYearDayCountMode>('fixed-365');
  const [partialClaimPrincipalYen, setPartialClaimPrincipalYen] = useState(600000);

  // Transaction form (REQ-058)
  const [txKind, setTxKind] = useState<FinancialTransaction['kind']>('actual-payment');
  const [txDate, setTxDate] = useState(() => getCurrentIso().slice(0, 10));
  const [txAmount, setTxAmount] = useState(50000);
  const [txAgreementId, setTxAgreementId] = useState('');
  const [txPayerActorId, setTxPayerActorId] = useState('');
  const [txPayeeActorId, setTxPayeeActorId] = useState('');
  const [txEvidenceRef, setTxEvidenceRef] = useState('');
  const [txMessageRef, setTxMessageRef] = useState('');
  const [txMemo, setTxMemo] = useState('');

  // Allocation form
  const [allocActualId, setAllocActualId] = useState('');
  const [allocScheduledId, setAllocScheduledId] = useState('');
  const [allocAmount, setAllocAmount] = useState(50000);

  // Bank CSV / PDF direct import, balance continuity audit & bulk TX- registration (REQ-059)
  const [auditInitBal, setAuditInitBal] = useState(100000);
  const [auditCsvText, setAuditCsvText] = useState('');
  const [selectedOcrEvidenceId, setSelectedOcrEvidenceId] = useState('');
  const [auditSourceEvidenceId, setAuditSourceEvidenceId] = useState<string | null>(null);
  const [importDirection, setImportDirection] = useState<PassbookImportDirection>('deposits-only');
  const [importAgreementId, setImportAgreementId] = useState('');
  const [importPayerActorId, setImportPayerActorId] = useState('');
  const [importPayeeActorId, setImportPayeeActorId] = useState('');
  const [importFileError, setImportFileError] = useState<string | null>(null);
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [pdfExportError, setPdfExportError] = useState<string | null>(null);

  const todayYmd = getCurrentIso().slice(0, 10);

  const allActors = useMemo(
    () => [
      ...globalData.actors.filter((a) => !a.softDeleted),
      ...(activeCase?.actors ?? []).filter((a) => !a.softDeleted),
    ],
    [globalData.actors, activeCase],
  );

  const activeEvidences = useMemo(
    () => (activeCase?.evidences ?? []).filter((ev) => !ev.softDeleted),
    [activeCase],
  );

  const ocrCapableEvidences = useMemo(
    () => activeEvidences.filter((ev) => Boolean(ev.ocrText && ev.ocrText.trim().length > 0)),
    [activeEvidences],
  );

  const activeAgreements = useMemo(
    () => (activeCase?.agreements ?? []).filter((a) => !a.softDeleted),
    [activeCase],
  );

  const activeTransactions = useMemo(
    () => (activeCase?.transactions ?? []).filter((t) => !t.softDeleted),
    [activeCase],
  );

  const scheduledTxs = useMemo(
    () => activeTransactions.filter((t) => t.kind === 'scheduled'),
    [activeTransactions],
  );

  const actualTxs = useMemo(
    () =>
      activeTransactions.filter(
        (t) => t.kind === 'actual-payment' || t.kind === 'partial' || t.kind === 'one-time',
      ),
    [activeTransactions],
  );

  const reconciled = useMemo(() => {
    if (!activeCase || scheduledTxs.length === 0) return [];
    const d12Schedules: ScheduledTransaction[] = scheduledTxs.map((tx, idx) => ({
      txId: tx.id,
      agreementId: tx.agreementId ?? 'AGR-001',
      installmentIndex: idx + 1,
      dueDateYmd: tx.dueDateYmd ?? tx.recordedAtIso.slice(0, 10),
      expectedAmountYen: tx.amountYen,
    }));
    const d12Actuals: ActualTransaction[] = actualTxs.map((tx) => ({
      txId: tx.id,
      actualDateYmd: tx.actualDateYmd ?? tx.dueDateYmd ?? tx.recordedAtIso.slice(0, 10),
      amountYen: tx.amountYen,
      kind: tx.kind === 'partial' ? 'partial-payment' : 'actual-payment',
      agreementId: tx.agreementId,
      payerActorId: tx.payerActorId,
      payeeActorId: tx.payeeActorId,
      evidenceSubAnchor: tx.evidenceRef,
      memo: tx.memo,
    }));
    const res = contractPaymentLedgerEngine.reconcileMn(
      d12Schedules,
      d12Actuals,
      activeCase.allocations,
    );
    if (!res.ok) return [];
    const todayMs = Date.parse(`${todayYmd}T00:00:00Z`);
    return res.value.rows.map((row) => {
      const dueMs = Date.parse(`${row.dueDateYmd}T00:00:00Z`);
      const latestActualMs = row.latestActualDateYmd
        ? Date.parse(`${row.latestActualDateYmd}T00:00:00Z`)
        : Number.NaN;
      const delayDays =
        row.unpaidAmountYen > 0 && Number.isFinite(dueMs) && todayMs > dueMs
          ? Math.floor((todayMs - dueMs) / 86_400_000)
          : row.unpaidAmountYen === 0 &&
              Number.isFinite(dueMs) &&
              Number.isFinite(latestActualMs) &&
              latestActualMs > dueMs
            ? Math.floor((latestActualMs - dueMs) / 86_400_000)
            : 0;
      const status: 'paid-on-time' | 'paid-late' | 'partial' | 'unpaid' =
        row.status === 'paid'
          ? delayDays > 0
            ? 'paid-late'
            : 'paid-on-time'
          : row.status === 'partial'
            ? 'partial'
            : 'unpaid';
      return {
        scheduledTxId: row.scheduledTxId,
        dueDateYmd: row.dueDateYmd,
        expectedYen: row.expectedAmountYen,
        paidYen: row.paidAmountYen,
        unpaidYen: row.unpaidAmountYen,
        status,
        delayDays,
      };
    });
  }, [activeCase, scheduledTxs, actualTxs, todayYmd]);

  const passbookAuditState = useMemo(() => {
    if (!auditCsvText.trim()) {
      return null;
    }
    const parsed = contractPaymentLedgerEngine.parsePassbookStatement(auditCsvText);
    if (!parsed.ok) {
      return {
        parseError: parsed.error.message,
        parsedRows: [] as readonly PassbookStatementRow[],
        parsedRowCount: 0,
        balanced: false,
        discrepancies: [] as {
          readonly rowNumber: number;
          readonly expectedBalanceYen: number;
          readonly reportedBalanceYen: number;
          readonly deltaYen: number;
        }[],
      };
    }
    const auditRes = contractPaymentLedgerEngine.auditPassbookBalances(auditInitBal, parsed.value);
    if (!auditRes.ok) {
      return {
        parseError: auditRes.error.message,
        parsedRows: parsed.value,
        parsedRowCount: parsed.value.length,
        balanced: false,
        discrepancies: [] as {
          readonly rowNumber: number;
          readonly expectedBalanceYen: number;
          readonly reportedBalanceYen: number;
          readonly deltaYen: number;
        }[],
      };
    }
    const discrepancySet = new Set(auditRes.value.discrepancyRowIndexes);
    const discrepancies: {
      readonly rowNumber: number;
      readonly expectedBalanceYen: number;
      readonly reportedBalanceYen: number;
      readonly deltaYen: number;
    }[] = [];
    let runningBalance = auditInitBal;
    for (const row of parsed.value) {
      const expectedBalanceYen = runningBalance + row.depositYen - row.withdrawalYen;
      if (discrepancySet.has(row.rowIndex)) {
        discrepancies.push({
          rowNumber: row.rowIndex,
          expectedBalanceYen,
          reportedBalanceYen: row.statedBalanceYen,
          deltaYen: row.statedBalanceYen - expectedBalanceYen,
        });
      }
      runningBalance = row.statedBalanceYen;
    }
    return {
      parseError: null,
      parsedRows: parsed.value,
      parsedRowCount: parsed.value.length,
      balanced: auditRes.value.balanced,
      discrepancies,
    };
  }, [auditInitBal, auditCsvText]);

  const defaultAnnualRateBps = activeAgreements[0]?.annualInterestRateBps ?? 300;

  const rowDamagesMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of reconciled) {
      if (r.unpaidYen <= 0 || r.dueDateYmd >= todayYmd) {
        map.set(r.scheduledTxId, 0);
        continue;
      }
      const calc = statutoryClaimCalculator.calculateDelayDamages({
        principalYen: r.unpaidYen,
        annualRateBps: defaultAnnualRateBps,
        dueDateYmd: r.dueDateYmd,
        asOfDateYmd: todayYmd,
        leapYearMode,
      });
      map.set(r.scheduledTxId, calc.ok ? calc.value.delayDamagesYen : 0);
    }
    return map;
  }, [reconciled, defaultAnnualRateBps, todayYmd, leapYearMode]);

  const totals = useMemo(() => {
    const unpaidPrincipal = reconciled.reduce((s, r) => s + r.unpaidYen, 0);
    const delayDamages = Array.from(rowDamagesMap.values()).reduce((a, b) => a + b, 0);
    const claimTotal = unpaidPrincipal + delayDamages;
    const capEval = statutoryClaimCalculator.evaluateSmallClaimsCap(claimTotal);
    const stampEval = statutoryClaimCalculator.calculateCourtStampFee(Math.max(1, claimTotal));
    const partialStampEval = statutoryClaimCalculator.calculateCourtStampFee(
      Math.max(1, Math.min(600000, partialClaimPrincipalYen)),
    );
    return {
      unpaidPrincipal,
      delayDamages,
      claimTotal,
      stampDutyYen: stampEval.ok ? stampEval.value.stampFeeYen : 0,
      withinSmallClaims: capEval.ok ? !capEval.value.exceedsCap : true,
      capGuidance: capEval.ok ? capEval.value.guidanceNote : '',
      partialStampYen: partialStampEval.ok ? partialStampEval.value.stampFeeYen : 6000,
    };
  }, [reconciled, rowDamagesMap, partialClaimPrincipalYen]);

  if (!activeCase) return null;

  const actorLabel = (actorId: string) => {
    const found = allActors.find((a) => a.id === actorId);
    if (!found) return actorId;
    return `${found.id} · ${livePseudonymMode ? found.aliasName : found.realName}`;
  };

  const handleAgreementSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAgrError(null);
    if (!agrTitle.trim()) return;
    const res = await addAgreementAndExpand({
      title: agrTitle.trim(),
      scheduleType: agrScheduleType,
      startDateYmd: agrStart,
      maturityDateYmd: agrMaturityDate.trim() || null,
      totalInstallments: agrScheduleType === 'lump-sum' ? 1 : agrCount,
      dueDayOfMonth: agrDueDay,
      amountYen: agrAmount,
      annualInterestRateBps: agrRateBps,
      basisEvidenceId: agrBasisRef.trim() || undefined,
      terminationClauseRef: agrTerminationClauseRef.trim() || undefined,
      payerActorId: agrPayerActorId || undefined,
      payeeActorId: agrPayeeActorId || undefined,
    });
    if (!res.ok) {
      setAgrError(res.error.message);
      return;
    }
    setAgrTitle('');
    setAgrMaturityDate('');
    setAgrBasisRef('');
    setAgrTerminationClauseRef('');
    setAgrPayerActorId('');
    setAgrPayeeActorId('');
  };

  const handleTxSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await addFinancialTransaction({
      kind: txKind,
      agreementId: txAgreementId || undefined,
      payerActorId: txPayerActorId || undefined,
      payeeActorId: txPayeeActorId || undefined,
      actualDateYmd: txKind === 'scheduled' ? undefined : txDate,
      dueDateYmd: txKind === 'scheduled' ? txDate : undefined,
      amountYen: txAmount,
      evidenceRef: txEvidenceRef.trim() || undefined,
      messageRef: txMessageRef.trim() || undefined,
      memo: txMemo.trim() || `${txKind} 記録`,
    });
    setTxEvidenceRef('');
    setTxMessageRef('');
    setTxMemo('');
  };

  const handleAllocationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocActualId || !allocScheduledId || allocAmount <= 0) return;
    await addPaymentAllocation({
      actualTxId: allocActualId,
      scheduledTxId: allocScheduledId,
      allocatedYen: allocAmount,
    });
  };

  const handleBankFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setImportFileError(null);
    setImportFeedback(null);

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    await runTrackedTask(
      isPdf ? '銀行明細 PDF 読込・OCR解析中' : '銀行明細 CSV/TSV ファイル読込中',
      async (setPct) => {
        setPct(25);
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (isPdf) {
          const inspectRes = await defaultBrowserOcrAndPdfInspectAdapter.inspectPdf(bytes);
          if (!inspectRes.ok) {
            setImportFileError(inspectRes.error.message);
            return;
          }
          if (inspectRes.value.isPasswordProtected) {
            setImportFileError(
              'パスワード保護された PDF は読み込めません。パスワード解除済み PDF または銀行 CSV をご使用ください。',
            );
            return;
          }
          setPct(45);
          const ocrRes = await defaultBrowserOcrAndPdfInspectAdapter.extractOcrText(
            bytes,
            'application/pdf',
            (pct) => setPct(45 + Math.round(pct * 0.5)),
          );
          if (!ocrRes.ok) {
            setImportFileError(ocrRes.error.message);
            return;
          }
          const extractedText = ocrRes.value
            .map((block) => block.text)
            .join('\n')
            .trim();
          setAuditCsvText(extractedText);
          setAuditSourceEvidenceId(null);
          setImportFeedback(
            `PDF (${file.name}) からテキストを抽出しました。内容を確認してください。`,
          );
          setPct(100);
          return;
        }

        const decoded = decodeBankStatementTextBytes(bytes);
        setAuditCsvText(decoded);
        setAuditSourceEvidenceId(null);
        setImportFeedback(
          `明細ファイル (${file.name}) を読み込みました。残高検算結果を確認してください。`,
        );
        setPct(100);
      },
    );
  };

  const executeBulkImportTransactions = async (rows: readonly PassbookStatementRow[]) => {
    setImportFileError(null);
    setImportFeedback(null);

    const candidateRes = contractPaymentLedgerEngine.buildTransactionsFromPassbookRows(rows, {
      direction: importDirection,
      ...(auditSourceEvidenceId ? { sourceEvidenceId: auditSourceEvidenceId } : {}),
      ...(importAgreementId ? { agreementId: importAgreementId } : {}),
      ...(importPayerActorId ? { payerActorId: importPayerActorId } : {}),
      ...(importPayeeActorId ? { payeeActorId: importPayeeActorId } : {}),
    });
    if (!candidateRes.ok) {
      setImportFileError(candidateRes.error.message);
      return;
    }

    const bulkInputs: Omit<FinancialTransaction, 'id' | 'recordedAtIso'>[] = candidateRes.value.map(
      (candidate) => ({
        kind: candidate.flow === 'withdrawal' ? 'refund' : 'actual-payment',
        actualDateYmd: candidate.actualDateYmd,
        amountYen: candidate.amountYen,
        agreementId: candidate.agreementId,
        payerActorId: candidate.payerActorId,
        payeeActorId: candidate.payeeActorId,
        evidenceRef: candidate.evidenceSubAnchor,
        memo:
          candidate.memo ||
          `銀行明細取込 (${candidate.flow === 'deposit' ? '入金' : '出金'} #row${candidate.rowIndex})`,
      }),
    );

    const saved = await addFinancialTransactionsBulk(
      bulkInputs,
      `銀行明細 ${bulkInputs.length} 件の金銭取引（TX-）を一括登録中`,
    );
    if (!saved.ok) {
      setImportFileError(saved.error.message);
      return;
    }
    setImportFeedback(
      `銀行明細から ${saved.value.length} 件の取引（TX-）を台帳へ一括登録しました。`,
    );
  };

  const handleBulkImportClick = () => {
    if (
      !passbookAuditState ||
      passbookAuditState.parseError ||
      passbookAuditState.parsedRows.length === 0
    ) {
      return;
    }
    if (!passbookAuditState.balanced) {
      const rowLabels = passbookAuditState.discrepancies
        .map((d) => `#row${d.rowNumber}`)
        .join(', ');
      requestConfirmation({
        title: '残高不連続が検出された銀行明細を一括登録しますか？',
        description: `行 ${rowLabels} で計算残高と記載残高に不一致が検出されています（抜粋漏れ・OCR誤読の可能性があります）。内容を確認済みで登録を続行する場合のみ承認してください。`,
        confirmLabel: '不整合を確認のうえ一括登録',
        onConfirm: async () => {
          await executeBulkImportTransactions(passbookAuditState.parsedRows);
        },
      });
      return;
    }
    void executeBulkImportTransactions(passbookAuditState.parsedRows);
  };

  const handleDownloadExcel = async () => {
    await runTrackedTask('支払経過計算書 Excel (.xlsx) 生成', async (setPct) => {
      setPct(40);
      const res = await paymentExcelExportAdapter.generateWorkbookBytes({
        caseTitle: maskText(activeCase.title),
        asOfDateYmd: todayYmd,
        rows: reconciled.map((r) => ({
          scheduledTxId: r.scheduledTxId,
          dueDateYmd: r.dueDateYmd,
          expectedAmountYen: r.expectedYen,
          paidAmountYen: r.paidYen,
          unpaidAmountYen: r.unpaidYen,
          statusLabel: r.status,
          overdueDays: r.delayDays,
          delayDamagesYen: rowDamagesMap.get(r.scheduledTxId) ?? 0,
          evidenceBasisRef: '',
        })),
        totalUnpaidPrincipalYen: totals.unpaidPrincipal,
        totalDelayDamagesYen: totals.delayDamages,
        stampFeeYen: totals.stampDutyYen,
      });
      setPct(90);
      if (res.ok) {
        triggerBrowserDownload(
          res.value,
          `shokoban_ledger_${todayYmd.replace(/-/g, '')}.xlsx`,
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
      }
    });
  };

  const handleDownloadLedgerPdf = async () => {
    setPdfExportError(null);
    await runTrackedTask('支払経過計算書 PDF 生成（日本語複数頁対応）', async (setPct) => {
      setPct(30);
      const summaryLines = [
        `事案名: ${maskText(activeCase.title)}`,
        `基準日: ${todayYmd}`,
        `未払元金合計: ¥${totals.unpaidPrincipal.toLocaleString('ja-JP')}`,
        `遅延損害金目安: ¥${totals.delayDamages.toLocaleString('ja-JP')}（年率 ${(defaultAnnualRateBps / 100).toFixed(2)}% / ${leapYearMode === 'fixed-365' ? '固定365日割' : 'うるう年実日数割'}）`,
        `請求合計目安: ¥${totals.claimTotal.toLocaleString('ja-JP')} / 収入印紙代目安: ¥${totals.stampDutyYen.toLocaleString('ja-JP')}`,
        `少額訴訟60万円上限判定: ${totals.withinSmallClaims ? '60万円以内（少額訴訟対象）' : '60万円超過（通常訴訟／一部請求検討）'}`,
      ];
      const tableLines = reconciled.map(
        (r) =>
          `${r.scheduledTxId} | ${r.dueDateYmd} | 約定¥${r.expectedYen.toLocaleString('ja-JP')} | 充当¥${r.paidYen.toLocaleString('ja-JP')} | 未払¥${r.unpaidYen.toLocaleString('ja-JP')} | 遅延${r.delayDays}日 | 損金¥${(rowDamagesMap.get(r.scheduledTxId) ?? 0).toLocaleString('ja-JP')}`,
      );
      setPct(65);
      const pdfRes = await browserCourtPdfAdapter.generatePaymentStatementPdf({
        title: '支払経過・残債計算書',
        subtitle: `事案: ${maskText(activeCase.title)} / 基準日: ${todayYmd}`,
        summaryLines,
        tableLines,
        disclaimerNote:
          '本計算書は登録された契約条件および取引履歴に基づく整理目安です。法定利率・一部請求・消滅時効等の法的判断は必ず弁護士へご確認ください。',
      });
      setPct(95);
      if (!pdfRes.ok) {
        setPdfExportError(pdfRes.error.message);
        return;
      }
      triggerBrowserDownload(
        pdfRes.value,
        `shokoban_ledger_${todayYmd.replace(/-/g, '')}.pdf`,
        'application/pdf',
      );
    });
  };

  const handleDownloadLedgerMarkdown = () => {
    const md = [
      `# 支払経過・残債計算書 (${todayYmd})`,
      '',
      `- 事案: ${maskText(activeCase.title)}`,
      `- 未払元金合計: ¥${totals.unpaidPrincipal.toLocaleString()}`,
      `- 遅延損害金目安（年${(defaultAnnualRateBps / 100).toFixed(2)}% / ${leapYearMode}）: ¥${totals.delayDamages.toLocaleString()}`,
      `- 収入印紙代目安: ¥${totals.stampDutyYen.toLocaleString()}`,
      '',
      '| 予定ID | 約定期日 | 約定金額 | 充当済 | 未払残高 | 状態 | 遅延日数 | 遅延損害金 |',
      '| :--- | :--- | ---: | ---: | ---: | :--- | ---: | ---: |',
      ...reconciled.map(
        (r) =>
          `| ${r.scheduledTxId} | ${r.dueDateYmd} | ¥${r.expectedYen.toLocaleString()} | ¥${r.paidYen.toLocaleString()} | ¥${r.unpaidYen.toLocaleString()} | ${r.status} | ${r.delayDays}日 | ¥${(rowDamagesMap.get(r.scheduledTxId) ?? 0).toLocaleString()} |`,
      ),
    ].join('\n');
    triggerBrowserDownload(
      md,
      `shokoban_ledger_${todayYmd.replace(/-/g, '')}.md`,
      'text/markdown;charset=utf-8',
    );
  };

  const contractFormDisclosureRes = flowPolicy.resolveScreenFormDisclosure({
    surface: 'payments',
    subViewId: 'contracts',
    existingRecordCount: activeAgreements.length,
    userRequestedOpen: showLedgerForms,
  });
  const contractFormDisclosure = contractFormDisclosureRes.ok
    ? contractFormDisclosureRes.value.showInlineForm
    : showLedgerForms || activeAgreements.length === 0;

  const paymentSpecRes = flowPolicy.getScreenWorkflowSpec('payments');
  const paymentSubViewTabs = paymentSpecRes.ok
    ? (paymentSpecRes.value.subViews as readonly {
        readonly id: 'ledger' | 'contracts' | 'bank-import';
        readonly label: string;
        readonly responsibility: string;
      }[])
    : ([
        { id: 'ledger', label: '消込台帳・KPI', responsibility: '' },
        { id: 'contracts', label: '契約・M:N充当管理', responsibility: '' },
        { id: 'bank-import', label: '銀行明細取込・残高監査', responsibility: '' },
      ] as const);

  return (
    <div className="space-y-4">
      {/* Scenario Sub-View Bar + Purpose-Separated Launchers (D-33 Rev.5) */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 dark:border-slate-800 pb-3">
        <div
          role="tablist"
          aria-label="精算・契約サブビュー"
          className={BUTTON_GROUP_TRACK.navSegment}
        >
          {paymentSubViewTabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={paymentsSubTab === t.id}
              onClick={() => setPaymentsSubTab(t.id)}
              title={t.responsibility}
              className={BUTTON_ROLE_CLASS.navSegmentItem(paymentsSubTab === t.id)}
            >
              {t.label}
              {t.id === 'ledger' ? ` (${reconciled.length})` : ''}
              {t.id === 'contracts' ? ` (${activeAgreements.length})` : ''}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              openWindow({
                dedupeKey: 'agr-quick:payments',
                kind: 'agreement-quick-register',
                title: '契約・支払合意を登録',
              })
            }
            className={BUTTON_ROLE_CLASS.workbenchLaunch}
          >
            <Calculator className="w-3.5 h-3.5 shrink-0" />
            <span>+ 合意を登録</span>
          </button>
          <button
            type="button"
            onClick={() =>
              openWindow({
                dedupeKey: 'tx-quick:ledger',
                kind: 'transaction-quick-record',
                title: '金銭取引を記録',
              })
            }
            className={BUTTON_ROLE_CLASS.primaryCreate}
          >
            <ReceiptJapaneseYen className="w-3.5 h-3.5 shrink-0" />
            <span>+ 取引を記録</span>
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: KPI & RECONCILED LEDGER */}
      {paymentsSubTab === 'ledger' && (
        <>
          {/* Clean 4-Metric KPI Strip (Single Elevation, Zero Controls Crammed Inside) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] text-slate-500">未払元金合計</div>
              <div className="text-xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                ¥{totals.unpaidPrincipal.toLocaleString()}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] text-slate-500">
                遅延損害金目安（年{(defaultAnnualRateBps / 100).toFixed(1)}%）
              </div>
              <div className="text-xl font-bold font-mono tabular-nums mt-1 text-amber-700 dark:text-amber-400">
                ¥{totals.delayDamages.toLocaleString()}
              </div>
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] text-slate-500">少額訴訟 60万円上限判定</div>
              <div
                className={`text-sm font-bold mt-1.5 ${
                  totals.withinSmallClaims
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-red-700 dark:text-red-400'
                }`}
              >
                {totals.withinSmallClaims ? '60万円以内（少額訴訟対象）' : '60万円超過（要検討）'}
              </div>
              {totals.capGuidance && (
                <div className="text-[10px] text-slate-500 mt-1 leading-snug">
                  {totals.capGuidance}
                </div>
              )}
            </div>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <div className="text-[11px] text-slate-500">収入印紙代目安</div>
              <div className="text-xl font-bold font-mono tabular-nums mt-1 text-slate-900 dark:text-white">
                ¥{totals.stampDutyYen.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Dedicated Ledger Export & Calculation Settings Bar */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="leap-year-mode" className="text-[11px] text-slate-500">
                日割算定:
              </label>
              <select
                id="leap-year-mode"
                aria-label="うるう年算定方式"
                value={leapYearMode}
                onChange={(e) =>
                  setLeapYearMode(parseOneOf(e.target.value, LEAP_YEAR_MODE_OPTIONS, 'fixed-365'))
                }
                className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
              >
                {DAY_COUNT_BASIS_CATALOG.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleDownloadExcel()}
                className="min-h-[44px] px-3 rounded-lg bg-brand text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" /> Excel出力
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadLedgerPdf()}
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <FileText className="w-3.5 h-3.5" /> PDF出力
              </button>
              <button
                type="button"
                onClick={handleDownloadLedgerMarkdown}
                className="min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Markdown
              </button>
            </div>
          </div>
          {pdfExportError && (
            <div className="p-2.5 rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-xs text-red-800 dark:text-red-200">
              {pdfExportError}
            </div>
          )}

          {/* 60万円一部請求シミュレーター */}
          {!totals.withinSmallClaims && (
            <div className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-800 rounded-xl p-4 space-y-2 text-xs">
              <div className="font-bold text-amber-900 dark:text-amber-200">
                少額訴訟「一部請求（上限60万円）」シミュレーター
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <label htmlFor="partial-claim-yen" className="text-slate-600 dark:text-slate-400">
                  一部請求額（上限60万円）:
                </label>
                <input
                  id="partial-claim-yen"
                  type="number"
                  min={1}
                  max={600000}
                  value={partialClaimPrincipalYen}
                  onChange={(e) =>
                    setPartialClaimPrincipalYen(
                      Math.min(600000, Math.max(1, Number(e.target.value))),
                    )
                  }
                  className="w-36 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
                <span className="font-mono">
                  残額（留保・別途検討）: ¥
                  {Math.max(0, totals.claimTotal - partialClaimPrincipalYen).toLocaleString()} ·
                  印紙代目安: ¥{totals.partialStampYen.toLocaleString()}
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                ※
                一部請求の明示や残部請求の可否（既判力の影響等）については必ず弁護士へご相談ください。
              </p>
            </div>
          )}
        </>
      )}

      {/* SUB-TAB 2: CONTRACTS & M:N ALLOCATION WORKBENCH */}
      {paymentsSubTab === 'contracts' && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-2.5 text-xs">
            <span className="text-slate-600 dark:text-slate-400">
              登録契約 <strong className="font-mono">{activeAgreements.length}</strong>件 · 取引{' '}
              <strong className="font-mono">{activeTransactions.length}</strong>件
            </span>
            <button
              type="button"
              onClick={() => setShowLedgerForms((prev) => !prev)}
              className="min-h-[44px] px-3.5 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 font-semibold hover:bg-sky-50 dark:hover:bg-sky-950/30 inline-flex items-center gap-1.5"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>
                {contractFormDisclosure
                  ? '詳細登録・充当フォームを閉じる'
                  : '詳細登録・M:N充当フォームを開く'}
              </span>
            </button>
          </div>

          {contractFormDisclosure && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Agreement Form (REQ-057) */}
              <form
                onSubmit={handleAgreementSubmit}
                className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <Calculator className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>契約・合意登録（AGR- / 予定TX自動展開）</span>
                </div>
                {agrError && (
                  <div className="p-2 rounded bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900 text-[11px] text-red-800 dark:text-red-200">
                    {agrError}
                  </div>
                )}
                <input
                  type="text"
                  required
                  value={agrTitle}
                  onChange={(e) => setAgrTitle(e.target.value)}
                  placeholder="合意名（例：分割返済合意書）"
                  className="w-full min-h-[44px] px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <label htmlFor="agr-schedule-type" className="block text-[11px] text-slate-500">
                      支払形態
                    </label>
                    <select
                      id="agr-schedule-type"
                      value={agrScheduleType}
                      onChange={(e) => {
                        const next = parseOneOf(
                          e.target.value,
                          PAYMENT_SCHEDULE_OPTIONS,
                          'installment',
                        );
                        setAgrScheduleType(next);
                        if (next === 'lump-sum') {
                          setAgrCount(1);
                        }
                      }}
                      className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      {PAYMENT_SCHEDULE_LEDGER_CATALOG.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="agr-count" className="block text-[11px] text-slate-500">
                      支払回数
                    </label>
                    <input
                      id="agr-count"
                      type="number"
                      min={1}
                      max={600}
                      disabled={agrScheduleType === 'lump-sum'}
                      value={agrScheduleType === 'lump-sum' ? 1 : agrCount}
                      onChange={(e) => setAgrCount(Number(e.target.value))}
                      className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono disabled:opacity-50"
                    />
                  </div>
                  <div>
                    <label htmlFor="agr-start" className="block text-[11px] text-slate-500">
                      開始日
                    </label>
                    <input
                      id="agr-start"
                      type="date"
                      value={agrStart}
                      onChange={(e) => setAgrStart(e.target.value)}
                      className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="agr-maturity" className="block text-[11px] text-slate-500">
                      満期日（任意）
                    </label>
                    <input
                      id="agr-maturity"
                      type="date"
                      value={agrMaturityDate}
                      onChange={(e) => setAgrMaturityDate(e.target.value)}
                      className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="agr-due-day" className="block text-[11px] text-slate-500">
                      毎月の約定日 (1-31)
                    </label>
                    <input
                      id="agr-due-day"
                      type="number"
                      min={1}
                      max={31}
                      value={agrDueDay}
                      onChange={(e) => setAgrDueDay(Number(e.target.value))}
                      className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="agr-amount" className="block text-[11px] text-slate-500">
                      1回あたり金額(円)
                    </label>
                    <input
                      id="agr-amount"
                      type="number"
                      min={1}
                      value={agrAmount}
                      onChange={(e) => setAgrAmount(Number(e.target.value))}
                      className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="agr-payer" className="block text-[11px] text-slate-500">
                      支払者 (任意 ACT-)
                    </label>
                    <select
                      id="agr-payer"
                      value={agrPayerActorId}
                      onChange={(e) => setAgrPayerActorId(e.target.value)}
                      className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">指定なし</option>
                      {allActors.map((a) => (
                        <option key={a.id} value={a.id}>
                          {actorLabel(a.id)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="agr-payee" className="block text-[11px] text-slate-500">
                      受取者 (任意 ACT-)
                    </label>
                    <select
                      id="agr-payee"
                      value={agrPayeeActorId}
                      onChange={(e) => setAgrPayeeActorId(e.target.value)}
                      className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">指定なし</option>
                      {allActors.map((a) => (
                        <option key={a.id} value={a.id}>
                          {actorLabel(a.id)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <input
                    type="text"
                    value={agrBasisRef}
                    onChange={(e) => setAgrBasisRef(e.target.value)}
                    placeholder="根拠証跡 (E-001 / MSG-...)"
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <input
                    type="text"
                    value={agrTerminationClauseRef}
                    onChange={(e) => setAgrTerminationClauseRef(e.target.value)}
                    placeholder="解除条項 (E-001#clause5)"
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="agr-rate-bps" className="block text-[11px] text-slate-500">
                    遅延損害金年率 (bps: 300 = 年3.0%)
                  </label>
                  <input
                    id="agr-rate-bps"
                    type="number"
                    min={0}
                    max={2000}
                    value={agrRateBps}
                    onChange={(e) => setAgrRateBps(Number(e.target.value))}
                    className="w-full min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover"
                >
                  AGR- 登録 & 予定TX展開
                </button>
              </form>

              {/* Financial Movement Form (REQ-058) */}
              <form
                onSubmit={handleTxSubmit}
                className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <ReceiptJapaneseYen className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>実入金・出金・取引履歴を記録（TX-）</span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <select
                    aria-label="取引種別"
                    value={txKind}
                    onChange={(e) =>
                      setTxKind(
                        parseOneOf(e.target.value, TRANSACTION_KIND_OPTIONS, 'actual-payment'),
                      )
                    }
                    className="col-span-2 min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {TRANSACTION_LEDGER_KIND_CATALOG.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <input
                    type="number"
                    required
                    min={1}
                    value={txAmount}
                    onChange={(e) => setTxAmount(Number(e.target.value))}
                    placeholder="金額(円)"
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <select
                    aria-label="紐づけ契約 AGR-"
                    value={txAgreementId}
                    onChange={(e) => setTxAgreementId(e.target.value)}
                    className="col-span-2 min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    <option value="">紐づけ契約 (任意 AGR-)</option>
                    {activeAgreements.map((agr) => (
                      <option key={agr.id} value={agr.id}>
                        {agr.id} · {maskText(agr.title)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="取引支払者 ACT-"
                    value={txPayerActorId}
                    onChange={(e) => setTxPayerActorId(e.target.value)}
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">支払者 (ACT-)</option>
                    {allActors.map((a) => (
                      <option key={a.id} value={a.id}>
                        {actorLabel(a.id)}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="取引受取者 ACT-"
                    value={txPayeeActorId}
                    onChange={(e) => setTxPayeeActorId(e.target.value)}
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="">受取者 (ACT-)</option>
                    {allActors.map((a) => (
                      <option key={a.id} value={a.id}>
                        {actorLabel(a.id)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <input
                    type="text"
                    value={txEvidenceRef}
                    onChange={(e) => setTxEvidenceRef(e.target.value)}
                    placeholder="証跡参照 (E-001#row12)"
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                  <input
                    type="text"
                    value={txMessageRef}
                    onChange={(e) => setTxMessageRef(e.target.value)}
                    placeholder="チャット参照 (MSG-...)"
                    className="min-h-[44px] px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
                <input
                  type="text"
                  value={txMemo}
                  onChange={(e) => setTxMemo(e.target.value)}
                  placeholder="摘要・振込依頼人名メモ"
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
                <button
                  type="submit"
                  className="w-full min-h-[44px] rounded-lg bg-brand text-white text-xs font-semibold hover:bg-brand-hover"
                >
                  金銭取引を台帳へ記録
                </button>
              </form>

              {/* M:N Allocation Form */}
              <form
                onSubmit={handleAllocationSubmit}
                className="lg:col-span-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5"
              >
                <div className="text-xs font-bold flex items-center gap-1.5">
                  <PlusCircle className="w-4 h-4 text-brand dark:text-sky-400" />
                  <span>M:N 充当消込（一部入金・合算入金対応）</span>
                </div>
                <select
                  aria-label="実入金TX"
                  value={allocActualId}
                  onChange={(e) => setAllocActualId(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                >
                  <option value="">実入金TXを選択</option>
                  {actualTxs.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id} (¥{t.amountYen.toLocaleString()})
                    </option>
                  ))}
                </select>
                <select
                  aria-label="予定支払TX"
                  value={allocScheduledId}
                  onChange={(e) => setAllocScheduledId(e.target.value)}
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono"
                >
                  <option value="">充当先の予定支払TXを選択</option>
                  {scheduledTxs.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.id} ({t.dueDateYmd} / ¥{t.amountYen.toLocaleString()})
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  min={1}
                  value={allocAmount}
                  onChange={(e) => setAllocAmount(Number(e.target.value))}
                  placeholder="充当金額(円)"
                  className="w-full min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
                />
                <button
                  type="submit"
                  disabled={!allocActualId || !allocScheduledId}
                  className="w-full min-h-[44px] rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 text-xs font-semibold hover:bg-sky-50 dark:hover:bg-sky-950/30 disabled:opacity-50"
                >
                  充当消込を実行
                </button>
              </form>
            </div>
          )}

          {/* Registered Agreements Summary (REQ-057) */}
          {activeAgreements.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2 text-xs">
              <div className="font-bold">
                登録済み契約・支払合意一覧（{activeAgreements.length}件）
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {activeAgreements.map((agr) => {
                  const isFocusedAgr = focusedEntityId === agr.id;
                  return (
                    <div
                      key={agr.id}
                      data-entity-id={agr.id}
                      className={`p-3 rounded-lg border space-y-1 ${
                        isFocusedAgr
                          ? 'border-brand dark:border-sky-400 bg-sky-50/70 dark:bg-sky-950/40 ring-1 ring-sky-400'
                          : 'border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <HumanFirstEntityTitle
                            title={maskText(agr.title)}
                            kindLabel={SCHEDULE_TYPE_LABELS[agr.scheduleType ?? 'installment']}
                            entityId={agr.id}
                            displayMode="inline"
                            showSubtleId={true}
                          />
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono tabular-nums font-semibold">
                            ¥{agr.amountYen.toLocaleString()} × {agr.totalInstallments}回
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              requestConfirmation({
                                title: `契約・合意 ${agr.id} をゴミ箱へ移動しますか？`,
                                description:
                                  '論理削除され、証跡タブの「統合ゴミ箱」からいつでも復元できます。',
                                confirmLabel: 'ゴミ箱へ移動',
                                onConfirm: async () => {
                                  await transitionEntityTrashState({
                                    entityKind: 'agreement',
                                    entityId: agr.id,
                                    action: 'move-to-trash',
                                  });
                                },
                              })
                            }
                            aria-label={`${agr.id} をゴミ箱へ移動`}
                            title="ゴミ箱へ移動"
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>開始: {agr.startDateYmd}</span>
                        {agr.maturityDateYmd && <span>満期: {agr.maturityDateYmd}</span>}
                        <span>約定日: 毎月{agr.dueDayOfMonth}日</span>
                        <span>年率: {(agr.annualInterestRateBps / 100).toFixed(2)}%</span>
                      </div>
                      {(agr.basisEvidenceId ||
                        agr.terminationClauseRef ||
                        agr.payerActorId ||
                        agr.payeeActorId) && (
                        <div className="font-mono text-[11px] text-brand dark:text-sky-400 flex flex-wrap gap-x-3 gap-y-0.5">
                          {agr.basisEvidenceId && <span>根拠: {agr.basisEvidenceId}</span>}
                          {agr.terminationClauseRef && (
                            <span>解除条項: {agr.terminationClauseRef}</span>
                          )}
                          {agr.payerActorId && <span>支払: {actorLabel(agr.payerActorId)}</span>}
                          {agr.payeeActorId && <span>受取: {actorLabel(agr.payeeActorId)}</span>}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {activeAgreements.length === 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 text-center text-xs text-slate-500">
              登録済みの契約・支払合意はまだありません。上のフォームまたは「+
              合意を登録」から登録できます。
            </div>
          )}
        </>
      )}

      {/* Reconciled Schedule Table (Desktop) / Card View (Mobile < md, CHK-J06) */}
      {paymentsSubTab === 'ledger' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold">
            支払経過・未払残高消込一覧（{reconciled.length}件）
          </div>
          {reconciled.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 space-y-3">
              <p>
                契約・支払合意を登録すると、分割・一括の支払予定と自動消込表がここに表示されます。
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    openWindow({
                      dedupeKey: 'agr-quick:payments',
                      kind: 'agreement-quick-register',
                      title: '契約・支払合意を登録',
                    })
                  }
                  className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold"
                >
                  + 契約・合意を登録
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentsSubTab('bank-import')}
                  className="min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  銀行CSV/PDF明細を取り込む
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Narrow-Screen Card Layout */}
              <div className="md:hidden divide-y divide-slate-200 dark:divide-slate-800 text-xs">
                {reconciled.map((r) => (
                  <div key={r.scheduledTxId} className="p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-brand dark:text-sky-300">
                        {r.scheduledTxId}
                      </span>
                      <span
                        className={
                          r.status === 'paid-on-time'
                            ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                            : r.status === 'paid-late'
                              ? 'text-sky-700 dark:text-sky-400 font-semibold'
                              : r.status === 'partial'
                                ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                : 'text-red-700 dark:text-red-400 font-semibold'
                        }
                      >
                        {r.status === 'paid-on-time'
                          ? '期日内完済'
                          : r.status === 'paid-late'
                            ? '遅延完済'
                            : r.status === 'partial'
                              ? '一部入金'
                              : '未払'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums text-[11px]">
                      <div className="text-slate-500">約定期日: {r.dueDateYmd}</div>
                      <div className="text-right text-slate-500">遅延: {r.delayDays}日</div>
                      <div>約定: ¥{r.expectedYen.toLocaleString()}</div>
                      <div className="text-right">充当: ¥{r.paidYen.toLocaleString()}</div>
                    </div>
                    <div className="pt-1 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between font-mono font-semibold">
                      <span className="font-sans text-slate-500 font-normal">未払残高</span>
                      <span>¥{r.unpaidYen.toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Table Layout */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-2.5 px-3 font-medium">予定ID</th>
                      <th className="py-2.5 px-3 font-medium">約定期日</th>
                      <th className="py-2.5 px-3 font-medium text-right">約定金額</th>
                      <th className="py-2.5 px-3 font-medium text-right">充当済</th>
                      <th className="py-2.5 px-3 font-medium text-right">未払残高</th>
                      <th className="py-2.5 px-3 font-medium">状態</th>
                      <th className="py-2.5 px-3 font-medium text-right">遅延日数</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                    {reconciled.map((r) => (
                      <tr
                        key={r.scheduledTxId}
                        className="hover:bg-slate-50 dark:hover:bg-slate-800/40"
                      >
                        <td className="py-2.5 px-3 text-brand dark:text-sky-300">
                          {r.scheduledTxId}
                        </td>
                        <td className="py-2.5 px-3">{r.dueDateYmd}</td>
                        <td className="py-2.5 px-3 text-right">
                          ¥{r.expectedYen.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right">¥{r.paidYen.toLocaleString()}</td>
                        <td className="py-2.5 px-3 text-right font-semibold">
                          ¥{r.unpaidYen.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 font-sans">
                          <span
                            className={
                              r.status === 'paid-on-time'
                                ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                                : r.status === 'paid-late'
                                  ? 'text-sky-700 dark:text-sky-400 font-semibold'
                                  : r.status === 'partial'
                                    ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                    : 'text-red-700 dark:text-red-400 font-semibold'
                            }
                          >
                            {r.status === 'paid-on-time'
                              ? '期日内完済'
                              : r.status === 'paid-late'
                                ? '遅延完済'
                                : r.status === 'partial'
                                  ? '一部入金'
                                  : '未払'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">{r.delayDays}日</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* SUB-TAB 3: BANK CSV / PDF DIRECT IMPORTER & BALANCE CONTINUITY AUDITOR (REQ-059) */}
      {paymentsSubTab === 'bank-import' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 text-xs text-sky-950 dark:text-sky-100 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-brand dark:text-sky-400 shrink-0 mt-0.5" />
            <span>
              <strong>証拠実務アドバイス（銀行明細CSV/PDF優先）</strong>
              ：ネットバンキングの入出金明細（CSV/PDF）や振込控えを「証跡」へ原本登録し、下の読込ツールで
              <code className="font-mono">E-001#row12</code>
              サブアンカー付き取引として一括登録すると立証力が高まります。
            </span>
          </div>

          {passbookAuditState && !passbookAuditState.parseError && !passbookAuditState.balanced && (
            <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-4 space-y-1 text-xs text-amber-950 dark:text-amber-200">
              <div className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  通帳残高の連続性チェックアラート（{passbookAuditState.discrepancies.length}
                  件の不整合
                  {auditSourceEvidenceId ? ` / 読込元: ${auditSourceEvidenceId}` : ''}）
                </span>
              </div>
              {passbookAuditState.discrepancies.map((w) => (
                <div key={w.rowNumber} className="font-mono">
                  ·{' '}
                  {auditSourceEvidenceId
                    ? `${auditSourceEvidenceId}#row${w.rowNumber}`
                    : `#row${w.rowNumber}`}
                  : 計算残高 ¥{w.expectedBalanceYen.toLocaleString()} ≠ 記載残高 ¥
                  {w.reportedBalanceYen.toLocaleString()} (差額 ¥{w.deltaYen.toLocaleString()})
                </div>
              ))}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold">
                銀行CSV・PDF明細の直接取込 ＆ 通帳残高検算・TX-一括登録
              </div>
              <div className="flex items-center gap-2">
                <label htmlFor="audit-init-bal" className="text-slate-500">
                  期首残高(円):
                </label>
                <input
                  id="audit-init-bal"
                  type="number"
                  value={auditInitBal}
                  onChange={(e) => setAuditInitBal(Number(e.target.value))}
                  className="w-32 min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                />
              </div>
            </div>

            {/* Direct File Upload (CSV/TSV/PDF) + Registered OCR Evidence Picker */}
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <label className="min-h-[44px] px-3.5 rounded-lg border border-brand text-brand dark:border-sky-400 dark:text-sky-300 font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-sky-50 dark:hover:bg-sky-950/30 whitespace-nowrap">
                <Upload className="w-3.5 h-3.5" />
                <span>CSV / PDF明細を選択</span>
                <input
                  type="file"
                  accept=".csv,.tsv,.txt,.pdf,text/csv,application/pdf"
                  onChange={(e) => void handleBankFileUpload(e)}
                  className="sr-only"
                />
              </label>
              <select
                aria-label="OCR読込元の証跡"
                value={selectedOcrEvidenceId}
                onChange={(e) => setSelectedOcrEvidenceId(e.target.value)}
                className="flex-1 min-w-[200px] min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="">
                  {ocrCapableEvidences.length > 0
                    ? '登録済み証跡（OCRテキスト付）から直接読み込む...'
                    : 'OCRテキスト付きの原本証跡がまだありません（証跡画面で登録可能）'}
                </option>
                {ocrCapableEvidences.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    [{ev.id}] {maskText(ev.title)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!selectedOcrEvidenceId}
                onClick={() => {
                  const target = ocrCapableEvidences.find((ev) => ev.id === selectedOcrEvidenceId);
                  if (!target?.ocrText) return;
                  setAuditCsvText(target.ocrText);
                  setAuditSourceEvidenceId(target.id);
                  setImportFileError(null);
                  setImportFeedback(null);
                }}
                className="min-h-[44px] px-3.5 rounded-lg bg-brand text-white font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                証跡OCRを読み込んで検算
              </button>
            </div>

            <textarea
              rows={4}
              value={auditCsvText}
              onChange={(e) => {
                setAuditCsvText(e.target.value);
                if (!e.target.value.trim()) {
                  setAuditSourceEvidenceId(null);
                }
              }}
              placeholder={`銀行CSV/TSV（BOM・ダブルクォート対応）・通帳OCRテキストを貼り付けまたは上からファイル選択\n例: 2026-04-25,"振込, 山田","50,000","0","150,000"\n例: R8.4.25 フリコミ 50,000 0 150,000`}
              className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono text-xs"
            />

            {importFileError && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900 text-red-800 dark:text-red-200">
                {importFileError}
              </div>
            )}
            {importFeedback && (
              <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200 font-semibold">
                {importFeedback}
              </div>
            )}
            {passbookAuditState?.parseError && (
              <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-300 dark:border-red-900 text-red-800 dark:text-red-200">
                解析エラー（不整合行をスキップせず停止）: {passbookAuditState.parseError}
              </div>
            )}
            {passbookAuditState &&
              !passbookAuditState.parseError &&
              passbookAuditState.balanced && (
                <p className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  ✓ 解析済 {passbookAuditState.parsedRowCount}{' '}
                  行すべての入出金差引と通帳記載残高が1円単位で完全一致しました
                  {auditSourceEvidenceId ? `（参照元: ${auditSourceEvidenceId}）` : ''}。
                </p>
              )}

            {/* Bulk Registration Controls (D-12 buildTransactionsFromPassbookRows -> TX-) */}
            {passbookAuditState &&
              !passbookAuditState.parseError &&
              passbookAuditState.parsedRowCount > 0 && (
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                  <div className="font-semibold text-slate-700 dark:text-slate-200">
                    解析済み {passbookAuditState.parsedRowCount} 行を金銭取引（TX-）へ一括登録
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                    <select
                      aria-label="一括取込対象方向"
                      value={importDirection}
                      onChange={(e) =>
                        setImportDirection(
                          parseOneOf(e.target.value, PASSBOOK_IMPORT_DIRECTION_OPTIONS, 'both'),
                        )
                      }
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      {BANK_CSV_IMPORT_MODE_CATALOG.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="一括登録の紐づけ契約"
                      value={importAgreementId}
                      onChange={(e) => setImportAgreementId(e.target.value)}
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono"
                    >
                      <option value="">紐づけ契約 (任意 AGR-)</option>
                      {activeAgreements.map((agr) => (
                        <option key={agr.id} value={agr.id}>
                          {agr.id} · {maskText(agr.title)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="一括登録の支払者"
                      value={importPayerActorId}
                      onChange={(e) => setImportPayerActorId(e.target.value)}
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="">支払者 (任意 ACT-)</option>
                      {allActors.map((a) => (
                        <option key={a.id} value={a.id}>
                          {actorLabel(a.id)}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="一括登録の受取者"
                      value={importPayeeActorId}
                      onChange={(e) => setImportPayeeActorId(e.target.value)}
                      className="min-h-[44px] px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                    >
                      <option value="">受取者 (任意 ACT-)</option>
                      {allActors.map((a) => (
                        <option key={a.id} value={a.id}>
                          {actorLabel(a.id)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {auditSourceEvidenceId
                        ? `各 TX- へ ${auditSourceEvidenceId}#rowN サブアンカーを自動付与します。`
                        : '証跡OCRから読み込むと各 TX- へ E-NNN#rowN サブアンカーを自動付与します。'}
                    </span>
                    <button
                      type="button"
                      onClick={handleBulkImportClick}
                      className="min-h-[44px] px-4 rounded-lg bg-brand text-white font-semibold hover:bg-brand-hover"
                    >
                      解析済明細を TX- へ一括登録
                    </button>
                  </div>
                </div>
              )}
          </div>
        </div>
      )}

      {/* All Raw Financial Movements (Ledger Sub-View, Collapsible Disclosure) */}
      {paymentsSubTab === 'ledger' && activeTransactions.length > 0 && (
        <details
          open={Boolean(focusedEntityId?.startsWith('TX-'))}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 text-xs"
        >
          <summary className="cursor-pointer font-bold select-none">
            全金銭取引ログ（{activeTransactions.length}件）を表示・管理
          </summary>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-72 overflow-y-auto mt-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            {activeTransactions.map((t) => {
              const isFocused = focusedEntityId === t.id;
              return (
                <div
                  key={t.id}
                  data-entity-id={t.id}
                  className={`py-2 px-2 rounded flex flex-wrap items-center justify-between gap-2 ${
                    isFocused ? 'bg-sky-50 dark:bg-sky-950/40 ring-1 ring-sky-400' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                    <HumanFirstEntityTitle
                      title={maskText(t.memo ?? '') || t.kind}
                      kindLabel={t.kind}
                      entityId={t.id}
                      displayMode="inline"
                      showSubtleId={true}
                    />
                    {t.agreementId && (
                      <span className="font-mono text-slate-500">({t.agreementId})</span>
                    )}
                    {t.evidenceRef && (
                      <span className="font-mono text-slate-400">[{t.evidenceRef}]</span>
                    )}
                    {t.messageRef && (
                      <span className="font-mono text-slate-400">[{t.messageRef}]</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 font-mono tabular-nums">
                    <span>
                      {t.actualDateYmd ?? t.dueDateYmd} · ¥{t.amountYen.toLocaleString()}
                    </span>
                    {onJumpToGraph && (
                      <button
                        type="button"
                        onClick={() => onJumpToGraph(t.id)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-brand dark:hover:text-sky-300"
                        aria-label={`${t.id} をノードグラフで表示`}
                        title="ノードグラフで表示"
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        requestConfirmation({
                          title: `金銭取引 ${t.id} をゴミ箱へ移動しますか？`,
                          description:
                            '論理削除され、証跡タブの「統合ゴミ箱」からいつでも復元できます。',
                          confirmLabel: 'ゴミ箱へ移動',
                          onConfirm: async () => {
                            await transitionEntityTrashState({
                              entityKind: 'transaction',
                              entityId: t.id,
                              action: 'move-to-trash',
                            });
                          },
                        })
                      }
                      aria-label={`${t.id} をゴミ箱へ移動`}
                      title="ゴミ箱へ移動"
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </details>
      )}

      {/* Unified Backlink Inspector for Financial Entities (AGR- / TX-) */}
      {(() => {
        const targetFinId =
          focusedEntityId &&
          (focusedEntityId.startsWith('AGR-') || focusedEntityId.startsWith('TX-'))
            ? focusedEntityId
            : (activeAgreements[0]?.id ?? activeTransactions[0]?.id ?? null);
        if (!targetFinId) return null;
        return (
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <BacklinkInspectorPanel
              activeCase={activeCase}
              targetEntityId={targetFinId}
              maskText={maskText}
              onJumpToEntity={onJumpToGraph}
            />
          </section>
        );
      })()}
    </div>
  );
};
