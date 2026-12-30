/**
 * Phase 4 (Red) テスト: D-12 ContractPaymentLedgerEngine
 * SSOT: docs/interfaces/D12-contract-payment-ledger-engine.md
 * テスト設計: docs/test-designs/batch3-finance-timeline-graph-privacy.md (D12-C01..C03, D12-F01..F03)
 */
import { describe, expect, it } from 'vitest';
import { contractPaymentLedgerEngine } from '../contractPaymentLedgerEngine';
import type {
  ActualTransaction,
  PassbookRow,
  ScheduledTransaction,
} from '../contractPaymentLedgerEngine.contract';

describe('D-12: ContractPaymentLedgerEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D12-C01: expandPaymentSchedule はうるう年を含む 31 日約定を正確に月末クランプ展開する', () => {
      // Arrange
      const spec = {
        agreementId: 'AGR-001',
        startDateYmd: '2024-01-31',
        installmentCount: 4,
        monthlyDueDay: 31,
        amountYenPerInstallment: 50000,
      };

      // Act
      const result = contractPaymentLedgerEngine.expandPaymentSchedule(spec);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(4);
        expect(result.value.map((row: ScheduledTransaction) => row.dueDateYmd)).toEqual([
          '2024-01-31',
          '2024-02-29',
          '2024-03-31',
          '2024-04-30',
        ]);
        expect(result.value[0]?.expectedAmountYen).toBe(50000);
        expect(result.value[0]?.installmentIndex).toBe(1);
      }
    });

    it('[Confirmation] D12-C02: auditPassbookBalances は整合通帳と 1 円ズレ通帳を厳密に判別する', () => {
      // Arrange
      const balancedRows: readonly PassbookRow[] = [
        {
          rowIndex: 1,
          dateYmd: '2026-01-10',
          depositYen: 100000,
          withdrawalYen: 0,
          statedBalanceYen: 150000,
        },
        {
          rowIndex: 2,
          dateYmd: '2026-01-15',
          depositYen: 0,
          withdrawalYen: 30000,
          statedBalanceYen: 120000,
        },
        {
          rowIndex: 3,
          dateYmd: '2026-01-20',
          depositYen: 25000,
          withdrawalYen: 0,
          statedBalanceYen: 145000,
        },
        {
          rowIndex: 4,
          dateYmd: '2026-01-25',
          depositYen: 0,
          withdrawalYen: 45000,
          statedBalanceYen: 100000,
        },
        {
          rowIndex: 5,
          dateYmd: '2026-01-31',
          depositYen: 10000,
          withdrawalYen: 0,
          statedBalanceYen: 110000,
        },
      ];
      const offByOneRows: readonly PassbookRow[] = balancedRows.map((row: PassbookRow) =>
        row.rowIndex === 3 ? { ...row, statedBalanceYen: row.statedBalanceYen - 1 } : row,
      );

      // Act
      const okAudit = contractPaymentLedgerEngine.auditPassbookBalances(50000, balancedRows);
      const ngAudit = contractPaymentLedgerEngine.auditPassbookBalances(50000, offByOneRows);

      // Assert
      expect(okAudit.ok).toBe(true);
      expect(ngAudit.ok).toBe(true);
      if (okAudit.ok && ngAudit.ok) {
        expect(okAudit.value.balanced).toBe(true);
        expect(okAudit.value.discrepancyRowIndexes).toEqual([]);
        expect(ngAudit.value.balanced).toBe(false);
        expect(ngAudit.value.discrepancyRowIndexes).toContain(3);
      }
    });

    it('[Confirmation] D12-C03: reconcileMn は分割払・一括払・未払混在の M:N 充当を整数円で正確に突合する', () => {
      // Arrange
      const schedules: readonly ScheduledTransaction[] = [
        {
          txId: 'TX-20260131-0001',
          agreementId: 'AGR-001',
          installmentIndex: 1,
          dueDateYmd: '2026-01-31',
          expectedAmountYen: 50000,
        },
        {
          txId: 'TX-20260228-0001',
          agreementId: 'AGR-001',
          installmentIndex: 2,
          dueDateYmd: '2026-02-28',
          expectedAmountYen: 50000,
        },
        {
          txId: 'TX-20260331-0001',
          agreementId: 'AGR-001',
          installmentIndex: 3,
          dueDateYmd: '2026-03-31',
          expectedAmountYen: 50000,
        },
        {
          txId: 'TX-20260430-0001',
          agreementId: 'AGR-001',
          installmentIndex: 4,
          dueDateYmd: '2026-04-30',
          expectedAmountYen: 50000,
        },
      ];
      const actuals: readonly ActualTransaction[] = [
        {
          txId: 'TX-20260131-0002',
          actualDateYmd: '2026-01-31',
          amountYen: 20000,
          kind: 'partial-payment',
        },
        {
          txId: 'TX-20260205-0001',
          actualDateYmd: '2026-02-05',
          amountYen: 30000,
          kind: 'partial-payment',
        },
        {
          txId: 'TX-20260331-0002',
          actualDateYmd: '2026-03-31',
          amountYen: 80000,
          kind: 'actual-payment',
        },
      ];
      const allocations = [
        { scheduledTxId: 'TX-20260131-0001', actualTxId: 'TX-20260131-0002', allocatedYen: 20000 },
        { scheduledTxId: 'TX-20260131-0001', actualTxId: 'TX-20260205-0001', allocatedYen: 30000 },
        { scheduledTxId: 'TX-20260228-0001', actualTxId: 'TX-20260331-0002', allocatedYen: 50000 },
        { scheduledTxId: 'TX-20260331-0001', actualTxId: 'TX-20260331-0002', allocatedYen: 20000 },
      ];

      // Act
      const result = contractPaymentLedgerEngine.reconcileMn(schedules, actuals, allocations);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.totalExpectedYen).toBe(200000);
        expect(result.value.totalPaidYen).toBe(120000);
        expect(result.value.totalUnpaidYen).toBe(80000);
        expect(result.value.rows[0]?.status).toBe('paid');
        expect(result.value.rows[1]?.status).toBe('paid');
        expect(result.value.rows[2]?.status).toBe('partial');
        expect(result.value.rows[2]?.unpaidAmountYen).toBe(30000);
        expect(result.value.rows[3]?.status).toBe('unpaid');
        expect(result.value.unallocatedActualYenByTx['TX-20260331-0002']).toBe(10000);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・非整数金額・不正暦日・過剰充当', () => {
    it.each([
      ['負数金額', { amountYenPerInstallment: -1 }],
      ['小数金額', { amountYenPerInstallment: 100.5 }],
      ['NaN金額', { amountYenPerInstallment: Number.NaN }],
      ['Infinity金額', { amountYenPerInstallment: Number.POSITIVE_INFINITY }],
      ['約定日0', { monthlyDueDay: 0 }],
      ['約定日32', { monthlyDueDay: 32 }],
      ['分割回数0', { installmentCount: 0 }],
    ])(
      '[Falsification #2] D12-F01: 不正パラメータ (%s) は INVALID_INPUT を返す',
      (_label, override) => {
        // Arrange
        const spec = {
          agreementId: 'AGR-001',
          startDateYmd: '2026-01-15',
          installmentCount: 3,
          monthlyDueDay: 15,
          amountYenPerInstallment: 10000,
          ...override,
        };

        // Act
        const result = contractPaymentLedgerEngine.expandPaymentSchedule(spec);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it.each(['2026-02-30', '2026-13-01', '2025-02-29'])(
      '[Falsification #3] D12-F02: 不正暦日 (%s) は INVALID_INPUT を返す',
      (badDate) => {
        // Act
        const result = contractPaymentLedgerEngine.expandPaymentSchedule({
          agreementId: 'AGR-001',
          startDateYmd: badDate,
          installmentCount: 1,
          monthlyDueDay: 15,
          amountYenPerInstallment: 10000,
        });

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #7] D12-F03: 未知ID充当・予定額超過充当・実績額超過充当は INVARIANT_VIOLATION を返す', () => {
      // Arrange
      const schedules: readonly ScheduledTransaction[] = [
        {
          txId: 'TX-20260131-0001',
          agreementId: 'AGR-001',
          installmentIndex: 1,
          dueDateYmd: '2026-01-31',
          expectedAmountYen: 50000,
        },
      ];
      const actuals: readonly ActualTransaction[] = [
        {
          txId: 'TX-20260131-0002',
          actualDateYmd: '2026-01-31',
          amountYen: 40000,
          kind: 'partial-payment',
        },
        {
          txId: 'TX-20260131-0003',
          actualDateYmd: '2026-01-31',
          amountYen: 60000,
          kind: 'actual-payment',
        },
      ];

      // Act
      const missingSched = contractPaymentLedgerEngine.reconcileMn(schedules, actuals, [
        { scheduledTxId: 'TX-99999999-9999', actualTxId: 'TX-20260131-0002', allocatedYen: 10000 },
      ]);
      const overActual = contractPaymentLedgerEngine.reconcileMn(schedules, actuals, [
        { scheduledTxId: 'TX-20260131-0001', actualTxId: 'TX-20260131-0002', allocatedYen: 45000 },
      ]);
      const overExpected = contractPaymentLedgerEngine.reconcileMn(schedules, actuals, [
        { scheduledTxId: 'TX-20260131-0001', actualTxId: 'TX-20260131-0003', allocatedYen: 55000 },
      ]);

      // Assert
      for (const failure of [missingSched, overActual, overExpected]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVARIANT_VIOLATION');
        }
      }
    });

    it('[Confirmation] D12-C04: parsePassbookOcrText は CSV/TSV および全角・和暦を含む通帳 OCR テキストを整数円 PassbookRow[] へ変換し残高検算と連結できる', () => {
      // Arrange
      const csvInput = [
        '日付,摘要,入金額,出金額,残高',
        '2026-04-25,フリコミ,50000,0,150000',
        '2026/04/28,ヒキオトシ,0,20000,130000',
      ].join('\n');
      const ocrInput = [
        'Ｒ８．４．２５ 振込 入金 ５０，０００ 残高 １５０，０００',
        '令和8年4月28日 ATM出金 20,000 130,000',
        '2026.05.01 利息 100 0 130,100',
      ].join('\n');

      // Act
      const csvParsed = contractPaymentLedgerEngine.parsePassbookOcrText(csvInput);
      const ocrParsed = contractPaymentLedgerEngine.parsePassbookOcrText(ocrInput);

      // Assert
      expect(csvParsed.ok).toBe(true);
      expect(ocrParsed.ok).toBe(true);
      if (csvParsed.ok && ocrParsed.ok) {
        expect(csvParsed.value).toEqual([
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: 50000,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
          },
          {
            rowIndex: 2,
            dateYmd: '2026-04-28',
            depositYen: 0,
            withdrawalYen: 20000,
            statedBalanceYen: 130000,
          },
        ]);
        expect(ocrParsed.value).toEqual([
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: 50000,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
          },
          {
            rowIndex: 2,
            dateYmd: '2026-04-28',
            depositYen: 0,
            withdrawalYen: 20000,
            statedBalanceYen: 130000,
          },
          {
            rowIndex: 3,
            dateYmd: '2026-05-01',
            depositYen: 100,
            withdrawalYen: 0,
            statedBalanceYen: 130100,
          },
        ]);
        const audit = contractPaymentLedgerEngine.auditPassbookBalances(100000, ocrParsed.value);
        expect(audit.ok && audit.value.balanced).toBe(true);
      }
    });

    it.each([
      ['空文字', '   '],
      ['ヘッダ行のみ', '日付,摘要,入金,出金,残高'],
      ['不正暦日', '2026-02-30,振込,50000,0,150000'],
      ['小数金額', '2026-04-25,振込,50000.5,0,150000'],
      ['負数金額', '2026-04-25,振込,-50000,0,50000'],
    ])(
      '[Falsification #1/#2/#3] D12-F04: 不正な通帳OCRテキスト (%s) は INVALID_INPUT を返す',
      (_label, rawText) => {
        // Act
        const result = contractPaymentLedgerEngine.parsePassbookOcrText(rawText);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Confirmation] D12-C05: expandPaymentSchedule は 3 種 scheduleType・満期日境界・basisRef・terminationClauseRef・支払/受取人指定を受理して予定を展開する', () => {
      // Act
      const lumpSum = contractPaymentLedgerEngine.expandPaymentSchedule({
        agreementId: 'AGR-010',
        startDateYmd: '2026-04-01',
        installmentCount: 1,
        monthlyDueDay: 30,
        amountYenPerInstallment: 120000,
        scheduleType: 'lump-sum',
        maturityDateYmd: '2026-04-30',
        basisRef: 'E-001#p2',
        terminationClauseRef: 'E-001#clause5',
        payerActorId: 'ACT-001',
        payeeActorId: 'ACT-002',
      });
      const monthly = contractPaymentLedgerEngine.expandPaymentSchedule({
        agreementId: 'AGR-011',
        startDateYmd: '2026-01-31',
        installmentCount: 3,
        monthlyDueDay: 31,
        amountYenPerInstallment: 50000,
        scheduleType: 'monthly-recurring',
        maturityDateYmd: '2026-03-31',
        basisRef: 'MSG-20260425-0001',
        terminationClauseRef: '#clause12',
        payerActorId: 'ACT-001',
        payeeActorId: 'ACT-002',
      });
      const installment = contractPaymentLedgerEngine.expandPaymentSchedule({
        agreementId: 'AGR-012',
        startDateYmd: '2026-05-01',
        installmentCount: 2,
        monthlyDueDay: 25,
        amountYenPerInstallment: 30000,
        scheduleType: 'installment',
        maturityDateYmd: null,
        basisRef: 'DOC-001',
      });

      // Assert
      expect(lumpSum.ok && monthly.ok && installment.ok).toBe(true);
      if (lumpSum.ok && monthly.ok && installment.ok) {
        expect(lumpSum.value).toHaveLength(1);
        expect(lumpSum.value[0]?.dueDateYmd).toBe('2026-04-30');
        expect(monthly.value.map((row) => row.dueDateYmd)).toEqual([
          '2026-01-31',
          '2026-02-28',
          '2026-03-31',
        ]);
        expect(installment.value).toHaveLength(2);
      }
    });

    it('[Confirmation] D12-C06: parsePassbookStatement は UTF-8 BOM・RFC 4180 クォート CSV・和暦 OCR から摘要付明細を抽出し残高検算と連結できる', () => {
      // Arrange
      const quotedBankCsv = [
        '\uFEFF日付,摘要,入金額,出金額,残高',
        '2026-04-25,"振込, 山田 ""太郎""","50,000","0","150,000"',
        '2026/04/28,"ATM 出金, 本店","0","20,000","130,000"',
      ].join('\n');
      const ocrText = '令和8年5月1日 振込 入金 10,000 140,000';

      // Act
      const csvRes = contractPaymentLedgerEngine.parsePassbookStatement(quotedBankCsv);
      const ocrRes = contractPaymentLedgerEngine.parsePassbookStatement(ocrText);
      const compatRes = contractPaymentLedgerEngine.parsePassbookOcrText(quotedBankCsv);

      // Assert
      expect(csvRes.ok && ocrRes.ok && compatRes.ok).toBe(true);
      if (csvRes.ok && ocrRes.ok && compatRes.ok) {
        expect(csvRes.value).toEqual([
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: 50000,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
            memo: '振込, 山田 "太郎"',
          },
          {
            rowIndex: 2,
            dateYmd: '2026-04-28',
            depositYen: 0,
            withdrawalYen: 20000,
            statedBalanceYen: 130000,
            memo: 'ATM 出金, 本店',
          },
        ]);
        expect(ocrRes.value[0]?.memo).toContain('振込');
        expect(compatRes.value[0]).toEqual({
          rowIndex: 1,
          dateYmd: '2026-04-25',
          depositYen: 50000,
          withdrawalYen: 0,
          statedBalanceYen: 150000,
        });
        const audit = contractPaymentLedgerEngine.auditPassbookBalances(100000, csvRes.value);
        expect(audit.ok && audit.value.balanced).toBe(true);
      }
    });

    it('[Confirmation] D12-C07: buildTransactionsFromPassbookRows は 3 種 direction で 0 円スキップ・双方正値 2 件化・#rowN サブアンカー自動付与を行う', () => {
      // Arrange
      const rows = [
        {
          rowIndex: 1,
          dateYmd: '2026-04-25',
          depositYen: 50000,
          withdrawalYen: 0,
          statedBalanceYen: 150000,
          memo: '家賃入金',
        },
        {
          rowIndex: 2,
          dateYmd: '2026-04-26',
          depositYen: 0,
          withdrawalYen: 0,
          statedBalanceYen: 150000,
          memo: '残高照会',
        },
        {
          rowIndex: 3,
          dateYmd: '2026-04-28',
          depositYen: 10000,
          withdrawalYen: 20000,
          statedBalanceYen: 140000,
          memo: '相殺調整',
        },
      ];

      // Act
      const bothRes = contractPaymentLedgerEngine.buildTransactionsFromPassbookRows(rows, {
        direction: 'both',
        sourceEvidenceId: 'E-010',
        agreementId: 'AGR-001',
        payerActorId: 'ACT-001',
        payeeActorId: 'ACT-002',
      });
      const depositsOnly = contractPaymentLedgerEngine.buildTransactionsFromPassbookRows(rows, {
        direction: 'deposits-only',
        depositKind: 'partial-payment',
      });
      const withdrawalsOnly = contractPaymentLedgerEngine.buildTransactionsFromPassbookRows(rows, {
        direction: 'withdrawals-only',
        withdrawalKind: 'advance-or-refund',
      });

      // Assert
      expect(bothRes.ok && depositsOnly.ok && withdrawalsOnly.ok).toBe(true);
      if (bothRes.ok && depositsOnly.ok && withdrawalsOnly.ok) {
        expect(bothRes.value).toHaveLength(3);
        expect(bothRes.value[0]).toEqual({
          rowIndex: 1,
          actualDateYmd: '2026-04-25',
          amountYen: 50000,
          flow: 'deposit',
          kind: 'actual-payment',
          agreementId: 'AGR-001',
          payerActorId: 'ACT-001',
          payeeActorId: 'ACT-002',
          evidenceSubAnchor: 'E-010#row1',
          memo: '家賃入金',
        });
        expect(bothRes.value[1]?.flow).toBe('deposit');
        expect(bothRes.value[1]?.evidenceSubAnchor).toBe('E-010#row3');
        expect(bothRes.value[2]?.flow).toBe('withdrawal');
        expect(bothRes.value[2]?.evidenceSubAnchor).toBe('E-010#row3');
        expect(depositsOnly.value).toHaveLength(2);
        expect(depositsOnly.value[0]?.kind).toBe('partial-payment');
        expect(withdrawalsOnly.value).toHaveLength(1);
        expect(withdrawalsOnly.value[0]?.amountYen).toBe(20000);
      }
    });

    it('[Confirmation] D12-C08: reconcileMn は任意 agreementId・payerActorId・payeeActorId・memo 付実績取引を検証通過し恒等式を維持する', () => {
      // Act
      const result = contractPaymentLedgerEngine.reconcileMn(
        [
          {
            txId: 'TX-20260425-0001',
            agreementId: 'AGR-001',
            installmentIndex: 1,
            dueDateYmd: '2026-04-25',
            expectedAmountYen: 50000,
          },
        ],
        [
          {
            txId: 'TX-20260425-0002',
            actualDateYmd: '2026-04-25',
            amountYen: 50000,
            kind: 'actual-payment',
            agreementId: 'AGR-001',
            payerActorId: 'ACT-001',
            payeeActorId: 'ACT-002',
            evidenceSubAnchor: 'E-001#row1',
            memo: '銀行振込確認済',
          },
        ],
        [
          {
            scheduledTxId: 'TX-20260425-0001',
            actualTxId: 'TX-20260425-0002',
            allocatedYen: 50000,
          },
        ],
      );

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value.totalExpectedYen).toBe(
          result.value.totalPaidYen + result.value.totalUnpaidYen,
        );
        expect(result.value.totalPaidYen).toBe(50000);
      }
    });

    it.each([
      [
        'lump-sum で複数回指定',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-01',
          installmentCount: 2,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
          scheduleType: 'lump-sum' as const,
        },
      ],
      [
        '未知 scheduleType',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-01',
          installmentCount: 1,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
          scheduleType: 'weekly' as unknown as 'installment',
        },
      ],
      [
        '不正暦日 maturityDateYmd',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-01',
          installmentCount: 1,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
          maturityDateYmd: '2026-02-30',
        },
      ],
      [
        'maturityDateYmd < startDateYmd',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-10',
          installmentCount: 1,
          monthlyDueDay: 10,
          amountYenPerInstallment: 50000,
          maturityDateYmd: '2026-04-09',
        },
      ],
      [
        '展開最終期日が maturityDateYmd を1日超過',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-01-31',
          installmentCount: 3,
          monthlyDueDay: 31,
          amountYenPerInstallment: 50000,
          maturityDateYmd: '2026-03-30',
        },
      ],
      [
        '空 basisRef',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-01',
          installmentCount: 1,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
          basisRef: '   ',
        },
      ],
      [
        '不正形式 basisRef',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-01',
          installmentCount: 1,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
          basisRef: 'INVALID-1',
        },
      ],
      [
        '#clause0 の terminationClauseRef',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-01',
          installmentCount: 1,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
          terminationClauseRef: 'E-001#clause0',
        },
      ],
      [
        '# 欠落の terminationClauseRef',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-01',
          installmentCount: 1,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
          terminationClauseRef: 'clause5',
        },
      ],
      [
        '不正形式 payerActorId',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-01',
          installmentCount: 1,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
          payerActorId: 'PER-001',
        },
      ],
      [
        '支払者と受取者が同一',
        {
          agreementId: 'AGR-020',
          startDateYmd: '2026-04-01',
          installmentCount: 1,
          monthlyDueDay: 25,
          amountYenPerInstallment: 50000,
          payerActorId: 'ACT-001',
          payeeActorId: 'ACT-001',
        },
      ],
    ])(
      '[Falsification #1/#2/#3] D12-F05: expandPaymentSchedule は不正な契約条件 (%s) を INVALID_INPUT で拒否する',
      (_label, spec) => {
        // Act
        const result = contractPaymentLedgerEngine.expandPaymentSchedule(spec);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it.each([
      ['空配列', [], { direction: 'both' as const }],
      [
        '全行0円',
        [
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: 0,
            withdrawalYen: 0,
            statedBalanceYen: 100000,
            memo: '',
          },
        ],
        { direction: 'both' as const },
      ],
      [
        '方向フィルタ後0件',
        [
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: 50000,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
            memo: '入金',
          },
        ],
        { direction: 'withdrawals-only' as const },
      ],
      [
        '未知 direction',
        [
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: 50000,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
            memo: '入金',
          },
        ],
        { direction: 'unknown' as unknown as 'both' },
      ],
      [
        '不正 sourceEvidenceId',
        [
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: 50000,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
            memo: '入金',
          },
        ],
        { direction: 'both' as const, sourceEvidenceId: 'DOC-001' },
      ],
      [
        '不正 agreementId',
        [
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: 50000,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
            memo: '入金',
          },
        ],
        { direction: 'both' as const, agreementId: 'BAD-1' },
      ],
      [
        '支払者と受取者が同一',
        [
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: 50000,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
            memo: '入金',
          },
        ],
        { direction: 'both' as const, payerActorId: 'ACT-001', payeeActorId: 'ACT-001' },
      ],
      [
        '不正暦日行',
        [
          {
            rowIndex: 1,
            dateYmd: '2026-02-30',
            depositYen: 50000,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
            memo: '入金',
          },
        ],
        { direction: 'both' as const },
      ],
      [
        '負数金額行',
        [
          {
            rowIndex: 1,
            dateYmd: '2026-04-25',
            depositYen: -100,
            withdrawalYen: 0,
            statedBalanceYen: 150000,
            memo: '入金',
          },
        ],
        { direction: 'both' as const },
      ],
    ])(
      '[Falsification #1/#2/#3/#4] D12-F06: buildTransactionsFromPassbookRows は不正入力 (%s) を INVALID_INPUT で拒否する',
      (_label, rows, options) => {
        // Act
        const result = contractPaymentLedgerEngine.buildTransactionsFromPassbookRows(rows, options);

        // Assert
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe('INVALID_INPUT');
        }
      },
    );

    it('[Falsification #3/#4] D12-F07: reconcileMn は不正形式 agreementId・ACT-・支払/受取人同一の実績取引を INVALID_INPUT で拒否する', () => {
      // Arrange
      const schedule = [
        {
          txId: 'TX-20260425-0001',
          agreementId: 'AGR-001',
          installmentIndex: 1,
          dueDateYmd: '2026-04-25',
          expectedAmountYen: 50000,
        },
      ];

      // Act
      const badAgr = contractPaymentLedgerEngine.reconcileMn(
        schedule,
        [
          {
            txId: 'TX-20260425-0002',
            actualDateYmd: '2026-04-25',
            amountYen: 50000,
            kind: 'actual-payment',
            agreementId: 'INVALID',
          },
        ],
        [],
      );
      const sameActor = contractPaymentLedgerEngine.reconcileMn(
        schedule,
        [
          {
            txId: 'TX-20260425-0002',
            actualDateYmd: '2026-04-25',
            amountYen: 50000,
            kind: 'actual-payment',
            payerActorId: 'ACT-001',
            payeeActorId: 'ACT-001',
          },
        ],
        [],
      );

      // Assert
      for (const res of [badAgr, sameActor]) {
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
        }
      }
    });
  });

  describe('[v1.6] 拡充7種 PaymentScheduleType（unset/milestone/on-demand/other含む）契約', () => {
    it.each([
      'unset',
      'installment',
      'lump-sum',
      'monthly-recurring',
      'milestone',
      'on-demand',
      'other',
    ] as const)(
      '[Confirmation] D12-C09: expandPaymentSchedule は全7種 scheduleType (%s) を有効受理し整数円予定を返す',
      (scheduleType) => {
        // Act
        const result = contractPaymentLedgerEngine.expandPaymentSchedule({
          agreementId: 'AGR-100',
          startDateYmd: '2026-04-01',
          installmentCount: 1,
          monthlyDueDay: 25,
          amountYenPerInstallment: 30000,
          scheduleType,
        });

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value).toHaveLength(1);
          expect(result.value[0]?.expectedAmountYen).toBe(30000);
          expect(Number.isInteger(result.value[0]?.expectedAmountYen)).toBe(true);
        }
      },
    );
  });
});
