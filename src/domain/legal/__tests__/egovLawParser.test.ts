/**
 * Phase 4 (Red) テスト: D-21 EgovLawParser
 * SSOT: docs/interfaces/D21-egov-law-parser.md
 * テスト設計: docs/test-designs/batch4-legal-output-sync-share.md (D21-C01..C02, D21-F01..F02)
 */
import { describe, expect, it } from 'vitest';
import { egovLawParser } from '../egovLawParser';

const SAMPLE_SEARCH_JSON = {
  laws: [
    {
      law_info: {
        law_id: '129AC0000000089',
        law_num: '明治二十九年法律第八十九号',
        promulgation_date: '1896-04-27',
      },
      revision_info: {
        law_title: '民法',
      },
    },
    {
      law_info: {
        law_id: '408AC0000000109',
        law_num: '平成八年法律第百九号',
        promulgation_date: '1996-06-26',
      },
      revision_info: {
        law_title: '民事訴訟法',
      },
    },
  ],
};

const SAMPLE_LAW_JSON = {
  law_info: {
    law_id: '129AC0000000089',
    law_num: '明治二十九年法律第八十九号',
  },
  revision_info: {
    law_revision_id: 'rev-2026',
    law_title: '民法',
  },
  law_full_text: {
    tag: 'Law',
    children: [
      {
        tag: 'Article',
        attr: { Num: '415' },
        children: [
          { tag: 'ArticleCaption', children: ['（債務不履行による損害賠償）'] },
          { tag: 'ArticleTitle', children: ['第四百十五条'] },
          {
            tag: 'Paragraph',
            attr: { Num: '1' },
            children: [
              {
                tag: 'ParagraphSentence',
                children: [
                  '債務者がその債務の本旨に従った履行をしないときは、債権者は、これによって生じた損害の賠償を請求することができる。',
                ],
              },
            ],
          },
        ],
      },
    ],
  },
};

const SAMPLE_LAW_XML = `<?xml version="1.0" encoding="UTF-8"?>
<DataRoot>
  <ApplData>
    <LawId>129AC0000000089</LawId>
    <LawNum>明治二十九年法律第八十九号</LawNum>
    <LawTitle>民法</LawTitle>
    <LawFullText>
      <Law>
        <LawBody>
          <MainProvision>
            <Article Num="415">
              <ArticleCaption>（債務不履行による損害賠償）</ArticleCaption>
              <ArticleTitle>第四百十五条</ArticleTitle>
              <Paragraph Num="1">
                <ParagraphSentence>
                  <Sentence>債務者がその債務の本旨に従った履行をしないときは、債権者は、これによって生じた損害の賠償を請求することができる。</Sentence>
                </ParagraphSentence>
              </Paragraph>
            </Article>
          </MainProvision>
        </LawBody>
      </Law>
    </LawFullText>
  </ApplData>
</DataRoot>`;

describe('D-21: EgovLawParser', () => {
  describe('[Confirmation] 仕様準拠の正規動作', () => {
    it('[Confirmation] D21-C01: parseSearchJson は e-Gov v2 検索 JSON から複数法令ヒットを抽出する', () => {
      // Act
      const result = egovLawParser.parseSearchJson(SAMPLE_SEARCH_JSON);

      // Assert
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.value).toHaveLength(2);
        expect(result.value[0]?.lawId).toBe('129AC0000000089');
        expect(result.value[0]?.lawTitle).toBe('民法');
        expect(result.value[1]?.lawTitle).toBe('民事訴訟法');
      }
    });

    it('[Confirmation] D21-C02: parseLawDataJson と parseLawDataXml は同一の条文構造・#art415-p1 アンカー・公式出典表記を生成する', () => {
      // Arrange
      const fetchedAtIso = '2026-04-01T00:00:00.000Z';

      // Act
      const fromJson = egovLawParser.parseLawDataJson(SAMPLE_LAW_JSON, fetchedAtIso);
      const fromXml = egovLawParser.parseLawDataXml(SAMPLE_LAW_XML, fetchedAtIso);

      // Assert
      expect(fromJson.ok).toBe(true);
      expect(fromXml.ok).toBe(true);
      if (fromJson.ok && fromXml.ok) {
        expect(fromJson.value.lawId).toBe('129AC0000000089');
        expect(fromXml.value.lawId).toBe('129AC0000000089');
        expect(fromJson.value.articles[0]?.articleNum).toBe('415');
        expect(fromXml.value.articles[0]?.articleNum).toBe('415');
        expect(fromJson.value.articles[0]?.paragraphs[0]?.anchor).toBe('#art415-p1');
        expect(fromXml.value.articles[0]?.paragraphs[0]?.anchor).toBe('#art415-p1');
        expect(fromJson.value.officialAttribution).toContain('e-Gov法令検索');
        expect(fromJson.value.officialAttribution).toContain('デジタル庁');
        expect(fromXml.value.officialAttribution).toBe(fromJson.value.officialAttribution);
      }
    });
  });

  describe('[Falsification] 破壊的テスト・欠落入力・破損構造・XXE拒否', () => {
    it('[Falsification #1/#3] D21-F01: 空XML・不正 fetchedAtIso・メタ欠落・不正型JSONは INVALID_INPUT または UNSUPPORTED_FORMAT を返す', () => {
      // Act
      const emptyXml = egovLawParser.parseLawDataXml('   ', '2026-04-01T00:00:00.000Z');
      const badIso = egovLawParser.parseLawDataJson(SAMPLE_LAW_JSON, 'invalid-date');
      const missingMeta = egovLawParser.parseLawDataJson(
        { law_info: {} },
        '2026-04-01T00:00:00.000Z',
      );
      const badSearchType = egovLawParser.parseSearchJson({ laws: 'not-an-array' });

      // Assert
      expect(emptyXml.ok).toBe(false);
      if (!emptyXml.ok) expect(emptyXml.error.code).toBe('INVALID_INPUT');

      expect(badIso.ok).toBe(false);
      if (!badIso.ok) expect(badIso.error.code).toBe('INVALID_INPUT');

      expect(missingMeta.ok).toBe(false);
      if (!missingMeta.ok) {
        expect(['INVALID_INPUT', 'UNSUPPORTED_FORMAT']).toContain(missingMeta.error.code);
      }

      expect(badSearchType.ok).toBe(false);
      if (!badSearchType.ok) expect(badSearchType.error.code).toBe('UNSUPPORTED_FORMAT');
    });

    it('[Falsification #11] D21-F02: DOCTYPE / ENTITY 宣言を含む XXE ペイロードは UNSUPPORTED_FORMAT で安全に拒否する', () => {
      // Arrange
      const xxePayload = `<?xml version="1.0"?>
<!DOCTYPE foo [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>
<DataRoot><ApplData><LawId>1</LawId><LawTitle>&xxe;</LawTitle></ApplData></DataRoot>`;

      // Act
      const result = egovLawParser.parseLawDataXml(xxePayload, '2026-04-01T00:00:00.000Z');

      // Assert
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error.code).toBe('UNSUPPORTED_FORMAT');
      }
    });

    it('[Confirmation] Wave5 D21-C03: parseLawDataJson / parseLawDataXml は 6 階層ツリー(Part..Article)と revision_info 初期履歴を同一構造で抽出する', () => {
      // Arrange
      const hierarchicalJson = {
        law_info: {
          law_id: '129AC0000000089',
          law_num: '明治二十九年法律第八十九号',
          promulgation_date: '1896-04-27',
        },
        revision_info: {
          law_revision_id: 'rev-2025',
          law_title: '民法',
          amendment_law_title: '令和五年法律第五十三号',
          amendment_enforcement_date: '2025-04-01',
          current_revision_status: 'CurrentEnforced',
        },
        law_full_text: {
          tag: 'Law',
          children: [
            {
              tag: 'Part',
              attr: { Num: '3' },
              children: [
                { tag: 'PartTitle', children: ['第三編 債権'] },
                {
                  tag: 'Chapter',
                  attr: { Num: '1' },
                  children: [
                    { tag: 'ChapterTitle', children: ['第一章 総則'] },
                    {
                      tag: 'Section',
                      attr: { Num: '2' },
                      children: [
                        { tag: 'SectionTitle', children: ['第二節 債権の効力'] },
                        {
                          tag: 'Subsection',
                          attr: { Num: '1' },
                          children: [
                            { tag: 'SubsectionTitle', children: ['第一款 債務不履行の責任等'] },
                            {
                              tag: 'Division',
                              attr: { Num: '1' },
                              children: [
                                { tag: 'DivisionTitle', children: ['第一目 損害賠償'] },
                                {
                                  tag: 'Article',
                                  attr: { Num: '415' },
                                  children: [
                                    {
                                      tag: 'ArticleCaption',
                                      children: ['（債務不履行による損害賠償）'],
                                    },
                                    { tag: 'ArticleTitle', children: ['第四百十五条'] },
                                    {
                                      tag: 'Paragraph',
                                      attr: { Num: '1' },
                                      children: [
                                        { tag: 'ParagraphSentence', children: ['第一項本文'] },
                                      ],
                                    },
                                  ],
                                },
                              ],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      };

      const hierarchicalXml = `<?xml version="1.0" encoding="UTF-8"?>
<DataRoot>
  <ApplData>
    <LawId>129AC0000000089</LawId>
    <LawNum>明治二十九年法律第八十九号</LawNum>
    <LawTitle>民法</LawTitle>
    <LawFullText>
      <Law>
        <LawBody>
          <MainProvision>
            <Part Num="3">
              <PartTitle>第三編 債権</PartTitle>
              <Chapter Num="1">
                <ChapterTitle>第一章 総則</ChapterTitle>
                <Section Num="2">
                  <SectionTitle>第二節 債権の効力</SectionTitle>
                  <Subsection Num="1">
                    <SubsectionTitle>第一款 債務不履行の責任等</SubsectionTitle>
                    <Division Num="1">
                      <DivisionTitle>第一目 損害賠償</DivisionTitle>
                      <Article Num="415">
                        <ArticleCaption>（債務不履行による損害賠償）</ArticleCaption>
                        <ArticleTitle>第四百十五条</ArticleTitle>
                        <Paragraph Num="1">
                          <ParagraphSentence><Sentence>第一項本文</Sentence></ParagraphSentence>
                        </Paragraph>
                      </Article>
                    </Division>
                  </Subsection>
                </Section>
              </Chapter>
            </Part>
          </MainProvision>
        </LawBody>
      </Law>
    </LawFullText>
  </ApplData>
</DataRoot>`;

      // Act
      const jsonRes = egovLawParser.parseLawDataJson(hierarchicalJson, '2026-04-01T00:00:00.000Z');
      const xmlRes = egovLawParser.parseLawDataXml(hierarchicalXml, '2026-04-01T00:00:00.000Z');

      // Assert
      expect(jsonRes.ok && xmlRes.ok).toBe(true);
      if (!jsonRes.ok || !xmlRes.ok) return;
      expect(jsonRes.value.promulgationDateYmd).toBe('1896-04-27');
      expect(jsonRes.value.enforcementDateYmd).toBe('2025-04-01');
      expect(jsonRes.value.revisionHistory?.[0]?.revisionId).toBe('rev-2025');

      for (const doc of [jsonRes.value, xmlRes.value]) {
        const part = doc.structureTree?.[0];
        const chapter = part?.children[0];
        const section = chapter?.children[0];
        const subsection = section?.children[0];
        const division = subsection?.children[0];
        const article = division?.children[0];
        expect(part?.kind).toBe('part');
        expect(part?.title).toBe('第三編 債権');
        expect(chapter?.kind).toBe('chapter');
        expect(section?.kind).toBe('section');
        expect(subsection?.kind).toBe('subsection');
        expect(division?.kind).toBe('division');
        expect(article?.kind).toBe('article');
        expect(article?.articleNum).toBe('415');
      }
    });

    it('[Confirmation] Wave5 D21-C04: parseRevisionsJson は施行日降順(日付欠落末尾)・同率時 revisionId 降順で整列し空配列で ok([]) を返す', () => {
      // Arrange
      const raw = {
        revisions: [
          {
            law_revision_id: 'rev-no-date',
            amendment_law_title: '日付なし改正',
          },
          {
            law_revision_id: 'rev-2020-a',
            amendment_law_title: '2020年改正A',
            amendment_enforcement_date: '2020-04-01',
          },
          {
            law_revision_id: 'rev-2020-b',
            amendment_law_title: '2020年改正B',
            amendment_enforcement_date: '2020-04-01',
          },
          {
            law_revision_id: 'rev-2025',
            amendment_law_title: '2025年改正',
            amendment_enforcement_date: '2025-04-01',
            current_revision_status: 'CurrentEnforced',
          },
        ],
      };

      // Act
      const res = egovLawParser.parseRevisionsJson(raw);
      const emptyRes = egovLawParser.parseRevisionsJson({ revisions: [] });

      // Assert
      expect(res.ok && emptyRes.ok).toBe(true);
      if (res.ok && emptyRes.ok) {
        expect(res.value.map((r) => r.revisionId)).toEqual([
          'rev-2025',
          'rev-2020-b',
          'rev-2020-a',
          'rev-no-date',
        ]);
        expect(emptyRes.value).toEqual([]);
      }
    });

    it('[Confirmation] Wave5 D21-C05: buildParagraphCitation は枝番条・複数項・前後空白トリムで厳密な #artN-pM と [LAW-NNN#artN-pM] を生成する', () => {
      // Act
      const branch = egovLawParser.buildParagraphCitation('  LAW-001 ', ' 404_2 ', 2);
      const multiDigit = egovLawParser.buildParagraphCitation('LAW-1234', '709', 10);

      // Assert
      expect(branch.ok && multiDigit.ok).toBe(true);
      if (branch.ok && multiDigit.ok) {
        expect(branch.value).toEqual({
          anchor: '#art404_2-p2',
          fullCitation: '[LAW-001#art404_2-p2]',
        });
        expect(multiDigit.value).toEqual({
          anchor: '#art709-p10',
          fullCitation: '[LAW-1234#art709-p10]',
        });
      }
    });

    it.each([
      ['null', null],
      ['revisions 欠落', {}],
      ['revisions 非配列', { revisions: 'invalid' }],
      ['law_revision_id 欠落要素', { revisions: [{ amendment_law_title: 'x' }] }],
      ['law_revision_id 空白要素', { revisions: [{ law_revision_id: '   ' }] }],
    ] as const)(
      '[Falsification #1/#3] Wave5 D21-F03: parseRevisionsJson は不正ペイロード (%s) を UNSUPPORTED_FORMAT で拒否する',
      (_label, raw) => {
        // Act
        const res = egovLawParser.parseRevisionsJson(raw);

        // Assert
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('UNSUPPORTED_FORMAT');
        }
      },
    );

    it.each([
      ['短すぎる LAW ID', 'LAW-1', '415', 1],
      ['別プレフィックス ID', 'E-001', '415', 1],
      ['空 LAW ID', '   ', '415', 1],
      ['ゼロ条番', 'LAW-001', '0', 1],
      ['先頭ゼロ条番', 'LAW-001', '0415', 1],
      ['末尾アンダースコア条番', 'LAW-001', '415_', 1],
      ['英字混入条番', 'LAW-001', '415a', 1],
      ['空条番', 'LAW-001', '', 1],
      ['項番 0', 'LAW-001', '415', 0],
      ['負の項番', 'LAW-001', '415', -2],
      ['小数項番', 'LAW-001', '415', 1.5],
      ['NaN 項番', 'LAW-001', '415', Number.NaN],
    ] as const)(
      '[Falsification #1/#2/#3] Wave5 D21-F04: buildParagraphCitation は不正引数 (%s) を INVALID_INPUT で拒否する',
      (_label, lawEntityId, articleNum, paragraphNum) => {
        // Act
        const res = egovLawParser.buildParagraphCitation(lawEntityId, articleNum, paragraphNum);

        // Assert
        expect(res.ok).toBe(false);
        if (!res.ok) {
          expect(res.error.code).toBe('INVALID_INPUT');
        }
      },
    );
  });

  describe('[v1.2 Rev.2] 廃止/現行ステータス保持・本文キーワード検索・ピンポイント条文抽出', () => {
    it('[Confirmation] [v1.2] D21-C05: parseSearchJson は repeal_status / current_revision_status / law_revision_id を保持する', () => {
      // Arrange
      const raw = {
        laws: [
          {
            law_info: {
              law_id: '129AC0000000089',
              law_num: '明治二十九年法律第八十九号',
              promulgation_date: '1896-04-27',
            },
            revision_info: {
              law_revision_id: 'rev-current',
              law_title: '民法',
              repeal_status: 'None',
              current_revision_status: 'CurrentEnforced',
            },
          },
          {
            law_info: {
              law_id: '322AC0000000001',
              law_num: '昭和二十二年法律第一号',
              promulgation_date: '1947-01-01',
            },
            revision_info: {
              law_revision_id: 'rev-repealed',
              law_title: '旧テスト法',
              repeal_status: 'Repeal',
              current_revision_status: 'Repealed',
            },
          },
        ],
      };

      // Act
      const res = egovLawParser.parseSearchJson(raw);

      // Assert
      expect(res.ok).toBe(true);
      if (!res.ok) return;
      expect(res.value[0]?.revisionId).toBe('rev-current');
      expect(res.value[0]?.repealStatus).toBe('None');
      expect(res.value[0]?.currentRevisionStatus).toBe('CurrentEnforced');
      expect(res.value[1]?.repealStatus).toBe('Repeal');
      expect(res.value[1]?.currentRevisionStatus).toBe('Repealed');
    });

    it('[Confirmation] [v1.2] D21-C06: parseKeywordSearchJson は HTML タグ除去・エンティティ復号・空配列 ok([]) を満たす', () => {
      // Arrange
      const raw = {
        total_count: 1,
        items: [
          {
            law_info: {
              law_id: '129AC0000000089',
              law_num: '明治二十九年法律第八十九号',
              promulgation_date: '1896-04-27',
            },
            revision_info: {
              law_revision_id: 'rev-2026',
              law_title: '民法',
              repeal_status: 'None',
              current_revision_status: 'CurrentEnforced',
            },
            sentences: [
              {
                position: 622,
                text: '<span>敷金</span> &amp; &lt;原状回復&gt; &quot;特約&quot; &#39;注&#39;',
              },
            ],
          },
        ],
      };

      // Act
      const res = egovLawParser.parseKeywordSearchJson(raw);
      const emptyRes = egovLawParser.parseKeywordSearchJson({ items: [] });

      // Assert
      expect(res.ok && emptyRes.ok).toBe(true);
      if (!res.ok || !emptyRes.ok) return;
      expect(res.value).toHaveLength(1);
      expect(res.value[0]?.repealStatus).toBe('None');
      expect(res.value[0]?.snippets[0]?.text).toBe('敷金 & <原状回復> "特約" \'注\'');
      expect(emptyRes.value).toEqual([]);
    });

    it('[Confirmation] [v1.2] D21-C07: extractArticles は条番号表記ゆれ・keyword 補完・maxArticles 上限を出現順で満たす', () => {
      // Arrange
      const doc = {
        lawId: '129AC0000000089',
        lawNum: '明治二十九年法律第八十九号',
        lawTitle: '民法',
        officialAttribution: '出典：e-Gov法令検索（デジタル庁）',
        articles: [
          {
            articleNum: '404',
            caption: '法定利率',
            title: '第四百四条',
            paragraphs: [
              { paragraphNum: 1, anchor: '#art404-p1', text: '法定利率は年三パーセント。' },
            ],
          },
          {
            articleNum: '415',
            caption: '債務不履行',
            title: '第四百十五条',
            paragraphs: [{ paragraphNum: 1, anchor: '#art415-p1', text: '損害の賠償請求。' }],
          },
          {
            articleNum: '622_2',
            caption: '敷金',
            title: '第六百二十二条の二',
            paragraphs: [
              { paragraphNum: 1, anchor: '#art622_2-p1', text: '賃貸人は敷金を返還する。' },
            ],
          },
        ],
      };

      // Act
      const variants = [
        egovLawParser.extractArticles(doc, { articleNums: ['404'] }),
        egovLawParser.extractArticles(doc, { articleNums: ['第404条'] }),
        egovLawParser.extractArticles(doc, { articleNums: ['第６２２条の２'] }),
        egovLawParser.extractArticles(doc, { articleNums: ['622-2'] }),
        egovLawParser.extractArticles(doc, { articleNums: ['622の2'] }),
        egovLawParser.extractArticles(doc, { articleNums: ['622_2'] }),
      ];
      const byKeyword = egovLawParser.extractArticles(doc, { keyword: '敷金' });
      const fallbackKeyword = egovLawParser.extractArticles(doc, {
        articleNums: ['999'],
        keyword: '損害',
      });
      const limited = egovLawParser.extractArticles(doc, { keyword: '条', maxArticles: 2 });

      // Assert
      expect(variants.every((r) => r.ok && r.value.length === 1)).toBe(true);
      if (variants[0]?.ok) expect(variants[0].value[0]?.articleNum).toBe('404');
      if (variants[2]?.ok) expect(variants[2].value[0]?.articleNum).toBe('622_2');
      expect(byKeyword.ok && byKeyword.value[0]?.articleNum === '622_2').toBe(true);
      expect(fallbackKeyword.ok && fallbackKeyword.value[0]?.articleNum === '415').toBe(true);
      expect(limited.ok && limited.value.map((a) => a.articleNum).join(',')).toBe('404,415');
    });

    it('[Falsification #1/#3/#11] [v1.2] D21-F05: parseKeywordSearchJson は不正構造を UNSUPPORTED_FORMAT で拒否し危険タグと欠落要素を安全処理する', () => {
      for (const bad of [null, [], 'str', {}]) {
        const res = egovLawParser.parseKeywordSearchJson(bad);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('UNSUPPORTED_FORMAT');
      }

      const mixed = egovLawParser.parseKeywordSearchJson({
        items: [
          { law_info: {}, revision_info: { law_title: '欠落ID' }, sentences: [] },
          {
            law_info: { law_id: '129AC0000000089', law_num: '号' },
            revision_info: { law_title: '民法' },
            sentences: [{ position: 1, text: '<script>alert(1)</script><b><span>条文</span></b>' }],
          },
        ],
      });
      expect(mixed.ok).toBe(true);
      if (mixed.ok) {
        expect(mixed.value).toHaveLength(1);
        expect(mixed.value[0]?.snippets[0]?.text).not.toContain('<');
        expect(mixed.value[0]?.snippets[0]?.text).not.toContain('>');
        expect(mixed.value[0]?.snippets[0]?.text).toContain('条文');
      }
    });

    it('[Falsification #1/#2/#3] [v1.2] D21-F06: extractArticles は空クエリ・maxArticles範囲外を INVALID_INPUT、未存在条番は ok([]) で返す', () => {
      const doc = {
        lawId: '129AC0000000089',
        lawNum: '号',
        lawTitle: '民法',
        officialAttribution: '出典：e-Gov法令検索（デジタル庁）',
        articles: [],
      };
      for (const badQuery of [
        {},
        { articleNums: [], keyword: '   ' },
        { articleNums: ['404'], maxArticles: 0 },
        { articleNums: ['404'], maxArticles: -1 },
        { articleNums: ['404'], maxArticles: 21 },
        { articleNums: ['404'], maxArticles: 1.5 },
        { articleNums: ['404'], maxArticles: Number.NaN },
      ]) {
        const res = egovLawParser.extractArticles(doc, badQuery);
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.error.code).toBe('INVALID_INPUT');
      }

      const missing = egovLawParser.extractArticles(doc, { articleNums: ['9999'] });
      expect(missing).toEqual({ ok: true, value: [] });
    });
  });
});
