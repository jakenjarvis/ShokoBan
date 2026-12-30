/**
 * Phase 4 (Red) テスト: D-22 DisputeProcedureGuideEngine
 * SSOT: docs/interfaces/D22-dispute-procedure-guide-engine.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (D22-C01..C03, D22-F01)
 */
import { describe, expect, it } from 'vitest';
import { disputeProcedureGuideEngine } from '../disputeProcedureGuideEngine';
import {
  CANONICAL_DISPUTE_TYPE_CATALOG,
  type DisputeTypeKey,
  LEGACY_DISPUTE_TYPE_ALIAS_MAP,
  type SummaryCourtPreset,
} from '../disputeProcedureGuideEngine.contract';

const ALL_DISPUTE_TYPES: readonly DisputeTypeKey[] = [
  'loan',
  'security-deposit',
  'unpaid-invoice',
  'unpaid-wages',
  'traffic-accident',
  'general',
];

describe('D-22: DisputeProcedureGuideEngine', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it.each(ALL_DISPUTE_TYPES)(
      '[Confirmation] D22-C01: evaluateChecklist は事件類型 %s で不足必須項目数と弁護士法72条免責注記を返す',
      (disputeType) => {
        // Act
        const emptyRes = disputeProcedureGuideEngine.evaluateChecklist(disputeType, []);

        // Assert
        expect(emptyRes.ok).toBe(true);
        if (emptyRes.ok) {
          expect(emptyRes.value.items.length).toBeGreaterThan(0);
          expect(emptyRes.value.missingRequiredCount).toBeGreaterThan(0);
          expect(emptyRes.value.disclaimer.length).toBeGreaterThan(0);
        }
      },
    );

    it.each([
      [0, 10, false],
      [9, 1, false],
      [10, 0, true],
      [11, 0, true],
    ])(
      '[Confirmation] D22-C02: evaluateSmallClaimsAnnualLimit は本年利用回数 %i で残%i回・上限到達(%s)を正確に判定する',
      (priorFilings, expectedRemaining, expectedReached) => {
        // Act
        const result = disputeProcedureGuideEngine.evaluateSmallClaimsAnnualLimit(priorFilings);

        // Assert
        expect(result.ok).toBe(true);
        if (result.ok) {
          expect(result.value.maxPerYear).toBe(10);
          expect(result.value.remainingCount).toBe(expectedRemaining);
          expect(result.value.limitReached).toBe(expectedReached);
          expect(result.value.guidanceNote.length).toBeGreaterThan(0);
        }
      },
    );

    it('[Confirmation] D22-C03: searchSummaryCourts は東京・渋谷・大阪の主要簡裁プリセットと予納郵券目安を返す', () => {
      // Act
      const tokyo = disputeProcedureGuideEngine.searchSummaryCourts('東京');
      const shibuya = disputeProcedureGuideEngine.searchSummaryCourts('渋谷');
      const osaka = disputeProcedureGuideEngine.searchSummaryCourts('大阪');

      // Assert
      expect(tokyo.length).toBeGreaterThan(0);
      expect(shibuya.length).toBeGreaterThan(0);
      expect(osaka.length).toBeGreaterThan(0);
      expect(tokyo.every((court: SummaryCourtPreset) => court.postageHintYen > 0)).toBe(true);
    });
  });

  describe('[Falsification] 破壊的テスト・未定義類型・負数/非整数回数', () => {
    it('[Falsification #1/#2] D22-F01: 未定義 disputeType および負数・非整数の利用回数は INVALID_INPUT を返す', () => {
      // Act
      const badType = disputeProcedureGuideEngine.evaluateChecklist(
        'unknown-type' as unknown as DisputeTypeKey,
        [],
      );
      const negCount = disputeProcedureGuideEngine.evaluateSmallClaimsAnnualLimit(-1);
      const floatCount = disputeProcedureGuideEngine.evaluateSmallClaimsAnnualLimit(1.5);

      // Assert
      for (const failure of [badType, negCount, floatCount]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) {
          expect(failure.error.code).toBe('INVALID_INPUT');
        }
      }
    });

    it('[Confirmation] Wave5 D22-C04: searchSummaryCourts は全国 47 都道府県を JIS 都道府県コード順で網羅し、市区町村・NFKC クエリで一致する', () => {
      // Act
      const all = disputeProcedureGuideEngine.searchSummaryCourts('');
      const uniquePrefectures = Array.from(new Set(all.map((court) => court.prefecture)));
      const naha = disputeProcedureGuideEngine.searchSummaryCourts('那覇');
      const sapporo = disputeProcedureGuideEngine.searchSummaryCourts('札幌');
      const yokohama = disputeProcedureGuideEngine.searchSummaryCourts('横浜');
      const shinjukuFullWidth = disputeProcedureGuideEngine.searchSummaryCourts('新宿');

      // Assert
      expect(uniquePrefectures).toHaveLength(47);
      expect(uniquePrefectures[0]).toBe('北海道');
      expect(uniquePrefectures[46]).toBe('沖縄県');
      expect(naha.some((c) => c.prefecture === '沖縄県')).toBe(true);
      expect(sapporo.some((c) => c.prefecture === '北海道')).toBe(true);
      expect(yokohama.some((c) => c.prefecture === '神奈川県')).toBe(true);
      expect(shinjukuFullWidth.some((c) => c.name.includes('東京'))).toBe(true);
    });

    it('[Confirmation] Wave5 D22-C05: resolveSummaryCourtSelection(preset) は標準郵券・上書き郵券・0円有効・メモトリム・公式URL・72条免責を返す', () => {
      // Act
      const standard = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '  東京簡易裁判所  ',
        jurisdictionMemo: '  被告住所地（千代田区）管轄  ',
      });
      const zeroPostage = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '大阪簡易裁判所',
        postageOverrideYen: 0,
      });

      // Assert
      expect(standard.ok && zeroPostage.ok).toBe(true);
      if (standard.ok && zeroPostage.ok) {
        expect(standard.value.mode).toBe('preset');
        expect(standard.value.courtName).toBe('東京簡易裁判所');
        expect(standard.value.prefecture).toBe('東京都');
        expect(standard.value.postageHintYen).toBeGreaterThan(0);
        expect(standard.value.jurisdictionMemo).toBe('被告住所地（千代田区）管轄');
        expect(standard.value.officialLookupUrl).toMatch(/^https:\/\/www\.courts\.go\.jp\//);
        expect(standard.value.disclaimer).toContain('弁護士法72条');

        expect(zeroPostage.value.postageHintYen).toBe(0);
        expect(zeroPostage.value.jurisdictionMemo).toBe('');
      }
    });

    it('[Confirmation] Wave5 D22-C06: resolveSummaryCourtSelection(manual) は自由手入力裁判所・任意都道府県・0円含む整数郵券を正規化する', () => {
      // Act
      const manual = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'manual',
        courtName: '  八王子簡易裁判所  ',
        prefecture: '  東京都  ',
        postageHintYen: 6400,
        jurisdictionMemo: '  事前電話確認済  ',
      });
      const zeroManual = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'manual',
        courtName: '那覇簡易裁判所 沖縄支部管轄',
        postageHintYen: 0,
      });

      // Assert
      expect(manual.ok && zeroManual.ok).toBe(true);
      if (manual.ok && zeroManual.ok) {
        expect(manual.value.mode).toBe('manual');
        expect(manual.value.courtName).toBe('八王子簡易裁判所');
        expect(manual.value.prefecture).toBe('東京都');
        expect(manual.value.postageHintYen).toBe(6400);
        expect(manual.value.jurisdictionMemo).toBe('事前電話確認済');
        expect(manual.value.officialLookupUrl).toBe(
          'https://www.courts.go.jp/saiban/kankatu/index.html',
        );
        expect(manual.value.disclaimer).toContain('弁護士法72条');

        expect(zeroManual.value.prefecture).toBe('');
        expect(zeroManual.value.postageHintYen).toBe(0);
      }
    });

    it('[Falsification #1/#2] Wave5 D22-F02: resolveSummaryCourtSelection(preset) は空白名・不正郵券を INVALID_INPUT、未存在プリセットを NOT_FOUND で拒否する', () => {
      // Act
      const blankName = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '   ',
      });
      const missingPreset = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '存在しない簡易裁判所',
      });
      const negPostage = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '東京簡易裁判所',
        postageOverrideYen: -1,
      });
      const floatPostage = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '東京簡易裁判所',
        postageOverrideYen: 1200.5,
      });
      const nanPostage = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '東京簡易裁判所',
        postageOverrideYen: Number.NaN,
      });

      // Assert
      expect(missingPreset.ok).toBe(false);
      if (!missingPreset.ok) expect(missingPreset.error.code).toBe('NOT_FOUND');

      for (const failure of [blankName, negPostage, floatPostage, nanPostage]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
    });

    it('[Falsification #1/#2/#3] Wave5 D22-F03: resolveSummaryCourtSelection(manual/未知mode) は空白名・負数/小数/NaN郵券・未知modeを INVALID_INPUT で拒否する', () => {
      // Act
      const blankManual = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'manual',
        courtName: '   ',
        postageHintYen: 5000,
      });
      const negManual = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'manual',
        courtName: '立川簡易裁判所',
        postageHintYen: -100,
      });
      const floatManual = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'manual',
        courtName: '立川簡易裁判所',
        postageHintYen: 10.5,
      });
      const unknownMode = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'auto',
        courtName: '東京簡易裁判所',
        postageHintYen: 6000,
      } as unknown as Parameters<
        typeof disputeProcedureGuideEngine.resolveSummaryCourtSelection
      >[0]);

      // Assert
      for (const failure of [blankManual, negManual, floatManual, unknownMode]) {
        expect(failure.ok).toBe(false);
        if (!failure.ok) expect(failure.error.code).toBe('INVALID_INPUT');
      }
    });
  });

  describe('v1.4 Rev.2 (REQ-101): 全国裁判所プリセット完全網羅（全705庁）', () => {
    const EXPECTED_HIGH_COURT_REGIONS = new Set([
      '札幌',
      '仙台',
      '東京',
      '名古屋',
      '大阪',
      '広島',
      '高松',
      '福岡',
    ]);
    const EXPECTED_HIGH_COURT_NAMES = [
      '札幌高等裁判所',
      '仙台高等裁判所',
      '秋田支部',
      '東京高等裁判所',
      '名古屋高等裁判所',
      '金沢支部',
      '大阪高等裁判所',
      '広島高等裁判所',
      '岡山支部',
      '松江支部',
      '高松高等裁判所',
      '福岡高等裁判所',
      '宮崎支部',
      '那覇支部',
    ];

    it('[Confirmation] D22-C04: getCourtCatalogStats / searchCourts は法定総数705庁（簡438・地本50・地支203・高14）・重複ゼロ・47都道府県・8高裁管内を厳密に満たす', () => {
      // Act
      const stats = disputeProcedureGuideEngine.getCourtCatalogStats();
      const allCourts = disputeProcedureGuideEngine.searchCourts();
      const prefectures = disputeProcedureGuideEngine.listPrefectures();

      // Assert counts
      expect(stats).toEqual({
        summaryCount: 438,
        districtMainCount: 50,
        districtBranchCount: 203,
        highCount: 14,
        totalCount: 705,
        prefectureCount: 47,
      });
      expect(allCourts).toHaveLength(705);
      expect(allCourts.filter((c) => c.kind === 'summary')).toHaveLength(438);
      expect(allCourts.filter((c) => c.kind === 'district-main')).toHaveLength(50);
      expect(allCourts.filter((c) => c.kind === 'district-branch')).toHaveLength(203);
      expect(allCourts.filter((c) => c.kind === 'high')).toHaveLength(14);

      // Assert uniqueness and completeness
      const uniqueNames = new Set(allCourts.map((c) => c.name));
      expect(uniqueNames.size).toBe(705);
      expect(prefectures).toHaveLength(47);
      expect(prefectures[0]).toBe('北海道');
      expect(prefectures[46]).toBe('沖縄県');
      expect(new Set(allCourts.map((c) => c.prefecture))).toEqual(new Set(prefectures));
      expect(new Set(allCourts.map((c) => c.highCourtRegion))).toEqual(EXPECTED_HIGH_COURT_REGIONS);

      // Assert Hokkaido has 4 district-main courts and every other prefecture has 1
      expect(
        allCourts.filter((c) => c.kind === 'district-main' && c.prefecture === '北海道'),
      ).toHaveLength(4);
      for (const pref of prefectures.filter((p) => p !== '北海道')) {
        expect(
          allCourts.filter((c) => c.kind === 'district-main' && c.prefecture === pref),
        ).toHaveLength(1);
      }

      // Assert all 14 statutory High Court main/branch entries exist without IP High Court double-count
      const highCourts = allCourts.filter((c) => c.kind === 'high');
      for (const expectedPart of EXPECTED_HIGH_COURT_NAMES) {
        expect(highCourts.some((c) => c.name.includes(expectedPart))).toBe(true);
      }
      expect(highCourts.some((c) => c.name === '知的財産高等裁判所')).toBe(false);

      // Assert metadata integrity on every single entry
      for (const court of allCourts) {
        expect(court.name.trim().length).toBeGreaterThan(0);
        expect(court.prefecture.trim().length).toBeGreaterThan(0);
        expect(court.municipalityKeywords.length).toBeGreaterThan(0);
        expect(court.postageHintYen).toBeGreaterThan(0);
        expect(court.officialLookupUrl).toMatch(/^https:\/\/www\.courts\.go\.jp\//);
      }
    });

    it('[Confirmation] D22-C05: searchSummaryCourts は全438庁の簡易裁判所のみを返し listPrefectures はJIS順47都道府県を返す', () => {
      const summaries = disputeProcedureGuideEngine.searchSummaryCourts('');
      const tokyoSummaries = disputeProcedureGuideEngine.searchSummaryCourts('東京');
      const prefectures = disputeProcedureGuideEngine.listPrefectures();

      expect(summaries).toHaveLength(438);
      expect(summaries.every((c) => c.kind === 'summary')).toBe(true);
      expect(tokyoSummaries.length).toBeGreaterThan(0);
      expect(tokyoSummaries.every((c) => c.kind === 'summary')).toBe(true);
      expect(prefectures).toHaveLength(47);
      expect(prefectures[0]).toBe('北海道');
      expect(prefectures[12]).toBe('東京都');
      expect(prefectures[26]).toBe('大阪府');
      expect(prefectures[46]).toBe('沖縄県');
    });

    it('[Confirmation] D22-C06: searchCourts は種別・都道府県・NFKC正規化クエリで決定論的に絞り込む', () => {
      const allHigh = disputeProcedureGuideEngine.searchCourts({ kind: 'high' });
      const hokkaidoDistrictMain = disputeProcedureGuideEngine.searchCourts({
        kind: 'district-main',
        prefecture: '北海道',
      });
      const okinawaAll = disputeProcedureGuideEngine.searchCourts({ prefecture: '沖縄県' });
      const fullWidthQuery = disputeProcedureGuideEngine.searchCourts({
        query: '　ＴＯＫＹＯ　',
      });
      const kanjiQuery = disputeProcedureGuideEngine.searchCourts({
        kind: 'district-branch',
        query: '　立川　',
      });

      expect(allHigh).toHaveLength(14);
      expect(hokkaidoDistrictMain.map((c) => c.name)).toEqual([
        '札幌地方裁判所',
        '函館地方裁判所',
        '旭川地方裁判所',
        '釧路地方裁判所',
      ]);
      expect(okinawaAll.some((c) => c.name === '那覇地方裁判所')).toBe(true);
      expect(okinawaAll.some((c) => c.name.includes('那覇支部'))).toBe(true);
      expect(fullWidthQuery).toHaveLength(0);
      expect(kanjiQuery.some((c) => c.name === '東京地方裁判所立川支部')).toBe(true);

      // Verify sort order: JIS prefecture -> high > district-main > district-branch > summary
      const tokyoAll = disputeProcedureGuideEngine.searchCourts({ prefecture: '東京都' });
      const kindRank = { high: 0, 'district-main': 1, 'district-branch': 2, summary: 3 };
      for (let i = 1; i < tokyoAll.length; i += 1) {
        expect(kindRank[tokyoAll[i - 1].kind]).toBeLessThanOrEqual(kindRank[tokyoAll[i].kind]);
      }
    });

    it('[Confirmation] D22-C07: resolveSummaryCourtSelection は全4種別プリセットと手入力courtKindを正確に解決する', () => {
      const presetHigh = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '東京高等裁判所',
      });
      const presetDistrict = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '札幌地方裁判所',
      });
      const presetBranch = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'preset',
        presetName: '東京地方裁判所立川支部',
      });
      const manualWithKind = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'manual',
        courtName: '特別手入力裁判所',
        courtKind: 'district-branch',
        postageHintYen: 6000,
      });
      const manualDefaultKind = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'manual',
        courtName: 'その他機関',
        postageHintYen: 5000,
      });

      expect(
        presetHigh.ok &&
          presetDistrict.ok &&
          presetBranch.ok &&
          manualWithKind.ok &&
          manualDefaultKind.ok,
      ).toBe(true);
      if (presetHigh.ok) expect(presetHigh.value.courtKind).toBe('high');
      if (presetDistrict.ok) expect(presetDistrict.value.courtKind).toBe('district-main');
      if (presetBranch.ok) expect(presetBranch.value.courtKind).toBe('district-branch');
      if (manualWithKind.ok) expect(manualWithKind.value.courtKind).toBe('district-branch');
      if (manualDefaultKind.ok) expect(manualDefaultKind.value.courtKind).toBe('other');
    });

    it('[Falsification] D22-F04: 未知種別・規定外manual courtKind・防御的コピー不変性を検証する', () => {
      const unknownKind = disputeProcedureGuideEngine.searchCourts({
        kind: 'supreme' as unknown as 'summary',
      });
      expect(unknownKind).toEqual([]);

      const badManualKind = disputeProcedureGuideEngine.resolveSummaryCourtSelection({
        mode: 'manual',
        courtName: 'テスト裁判所',
        courtKind: 'invalid-kind' as unknown as 'other',
        postageHintYen: 5000,
      });
      expect(badManualKind.ok).toBe(false);
      if (!badManualKind.ok) {
        expect(badManualKind.error.code).toBe('INVALID_INPUT');
        expect(badManualKind.error.field).toBe('courtKind');
      }

      // Defensive copy check
      const listA = disputeProcedureGuideEngine.searchCourts({ kind: 'high' }) as unknown[];
      listA.length = 0;
      expect(disputeProcedureGuideEngine.searchCourts({ kind: 'high' })).toHaveLength(14);
    });

    it('[Confirmation] D22-C08: 法令API準拠の全47都道府県別簡裁庁数・実在/非実在地裁支部および簡裁・旧字/通称検索別名を厳密に検証する', () => {
      const EXPECTED_SUMMARY_COUNTS_BY_PREFECTURE: Readonly<Record<string, number>> = {
        北海道: 33,
        青森県: 8,
        岩手県: 10,
        宮城県: 7,
        秋田県: 10,
        山形県: 7,
        福島県: 9,
        茨城県: 12,
        栃木県: 6,
        群馬県: 10,
        埼玉県: 11,
        千葉県: 11,
        東京都: 9,
        神奈川県: 11,
        新潟県: 12,
        富山県: 4,
        石川県: 5,
        福井県: 5,
        山梨県: 4,
        長野県: 11,
        岐阜県: 7,
        静岡県: 10,
        愛知県: 12,
        三重県: 9,
        滋賀県: 6,
        京都府: 12,
        大阪府: 12,
        兵庫県: 14,
        奈良県: 5,
        和歌山県: 8,
        鳥取県: 3,
        島根県: 7,
        岡山県: 10,
        広島県: 11,
        山口県: 10,
        徳島県: 7,
        香川県: 5,
        愛媛県: 9,
        高知県: 4,
        福岡県: 14,
        佐賀県: 6,
        長崎県: 11,
        熊本県: 13,
        大分県: 9,
        宮崎県: 8,
        鹿児島県: 16,
        沖縄県: 5,
      };

      const allSummaries = disputeProcedureGuideEngine.searchCourts({ kind: 'summary' });
      const actualByPref: Record<string, number> = {};
      for (const court of allSummaries) {
        actualByPref[court.prefecture] = (actualByPref[court.prefecture] ?? 0) + 1;
      }
      expect(actualByPref).toEqual(EXPECTED_SUMMARY_COUNTS_BY_PREFECTURE);

      const allNames = new Set(disputeProcedureGuideEngine.searchCourts().map((c) => c.name));

      // Real district branches that must exist
      const requiredDistrictBranches = [
        '札幌地方裁判所小樽支部',
        '札幌地方裁判所岩内支部',
        '旭川地方裁判所稚内支部',
        '金沢地方裁判所輪島支部',
        '津地方裁判所伊賀支部',
        '和歌山地方裁判所御坊支部',
      ];
      for (const name of requiredDistrictBranches) {
        expect(allNames.has(name)).toBe(true);
      }

      // Non-existent / former district branches that must NOT exist
      const forbiddenDistrictBranches = [
        '前橋地方裁判所中之条支部',
        '福井地方裁判所大野支部',
        '甲府地方裁判所鰍沢支部',
        '名古屋地方裁判所新城支部',
        '津地方裁判所上野支部',
        '和歌山地方裁判所妙寺支部',
      ];
      for (const name of forbiddenDistrictBranches) {
        expect(allNames.has(name)).toBe(false);
      }

      // Real summary courts that must exist
      const requiredSummaryCourts = [
        '岡谷簡易裁判所',
        '新津簡易裁判所',
        '南魚沼簡易裁判所',
        '佐野簡易裁判所',
        '篠山簡易裁判所',
        '串本簡易裁判所',
        '伊賀簡易裁判所',
        '郡上簡易裁判所',
        '大竹簡易裁判所',
        '船木簡易裁判所',
        '玉島簡易裁判所',
        '川本簡易裁判所',
        '新上五島簡易裁判所',
        '上県簡易裁判所',
        '荒尾簡易裁判所',
        '高森簡易裁判所',
        '大隅簡易裁判所',
        '甑島簡易裁判所',
        '角館簡易裁判所',
        '夕張簡易裁判所',
        '松前簡易裁判所',
        '標津簡易裁判所',
        '徳島池田簡易裁判所',
        '吉野川簡易裁判所',
        '愛南簡易裁判所',
        '亀岡簡易裁判所',
      ];
      for (const name of requiredSummaryCourts) {
        expect(allNames.has(name)).toBe(true);
      }

      // Abolished / wrong summary court names that must NOT exist
      const forbiddenSummaryCourts = [
        '栃木佐野簡易裁判所',
        '大阪佐野簡易裁判所',
        '倶知安簡易裁判所',
        '東松山簡易裁判所',
        '焼津簡易裁判所',
        '上野簡易裁判所',
        '八幡簡易裁判所',
        '六日町簡易裁判所',
        '池田簡易裁判所',
      ];
      for (const name of forbiddenSummaryCourts) {
        expect(allNames.has(name)).toBe(false);
      }

      // Kyujitai / common alias searchability
      const aliasExpectations: readonly [string, string][] = [
        ['木曾福島', '木曽福島簡易裁判所'],
        ['龜岡', '亀岡簡易裁判所'],
        ['丸龜', '丸亀簡易裁判所'],
        ['鰺ケ沢', '鰺ヶ沢簡易裁判所'],
        ['泉佐野', '佐野簡易裁判所'],
        ['保土ヶ谷', '保土ケ谷簡易裁判所'],
      ];
      for (const [query, expectedName] of aliasExpectations) {
        const hits = disputeProcedureGuideEngine.searchSummaryCourts(query);
        expect(hits.some((c) => c.name === expectedName)).toBe(true);
      }
    });
  });

  describe('[v1.6] 拡充14種 DisputeTypeKey（unset/other含む）オフラインチェックリスト契約', () => {
    const expandedTypes: readonly DisputeTypeKey[] = [
      'unset',
      'labor-dismissal-harassment',
      'real-estate-neighbor',
      'consumer-refund',
      'defamation-internet',
      'family-inheritance',
      'contract-breach-damages',
      'other',
    ];

    it.each(expandedTypes)(
      '[Confirmation] D22-C09: evaluateChecklist は拡充事件類型 %s で非空チェックリストと弁護士法72条免責注記を返す',
      (disputeType) => {
        // Act
        const res = disputeProcedureGuideEngine.evaluateChecklist(disputeType, []);

        // Assert
        expect(res.ok).toBe(true);
        if (res.ok) {
          expect(res.value.items.length).toBeGreaterThan(0);
          expect(res.value.disclaimer).toContain('弁護士法72条');
        }
      },
    );
  });

  describe('[v1.9] REQ-144 正規21紛争類型＆旧互換10エイリアス', () => {
    it('[Confirmation] D22-C08: listCanonicalDisputeTypes が正規21類型を重複ゼロで返し全10旧エイリアスを一意写像する', () => {
      const types = disputeProcedureGuideEngine.listCanonicalDisputeTypes();
      expect(types).toHaveLength(21);
      expect(new Set(types.map((t) => t.value)).size).toBe(21);
      expect(types.length).toBe(CANONICAL_DISPUTE_TYPE_CATALOG.length);

      for (const t of types) {
        const checklist = disputeProcedureGuideEngine.evaluateChecklist(t.value, []);
        expect(checklist.ok, t.value).toBe(true);
      }

      const aliasEntries = Object.entries(LEGACY_DISPUTE_TYPE_ALIAS_MAP);
      expect(aliasEntries).toHaveLength(10);
      for (const [legacy, canonical] of aliasEntries) {
        expect(disputeProcedureGuideEngine.normalizeDisputeTypeKey(legacy)).toBe(canonical);
        expect(disputeProcedureGuideEngine.isCanonicalDisputeTypeKey(legacy)).toBe(false);
        expect(disputeProcedureGuideEngine.isCanonicalDisputeTypeKey(canonical)).toBe(true);
      }
    });

    it('[Falsification] D22-F05: 空文字・未知値・プロトタイプ名は安全に other へ写像されカタログは不変である', () => {
      expect(disputeProcedureGuideEngine.normalizeDisputeTypeKey('')).toBe('other');
      expect(disputeProcedureGuideEngine.normalizeDisputeTypeKey('__proto__')).toBe('other');
      expect(disputeProcedureGuideEngine.normalizeDisputeTypeKey('constructor')).toBe('other');
      expect(disputeProcedureGuideEngine.normalizeDisputeTypeKey('non-existent')).toBe('other');

      const copy = [...disputeProcedureGuideEngine.listCanonicalDisputeTypes()];
      copy.pop();
      expect(disputeProcedureGuideEngine.listCanonicalDisputeTypes()).toHaveLength(21);
    });
  });
});
