/**
 * 実装 D-22: DisputeProcedureGuideEngine
 * 参照IF定義書: docs/interfaces/D22-dispute-procedure-guide-engine.md
 * 所属抽象層: pure-logic-boundary (domain-legal)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import {
  CANONICAL_DISPUTE_TYPE_CATALOG,
  type CanonicalDisputeTypeKey,
  type ChecklistItemEvaluation,
  type CourtCatalogStats,
  type CourtPreset,
  type CourtSearchFilter,
  type DisputeProcedureGuideEngine,
  type DisputeTypeCatalogEntry,
  type DisputeTypeKey,
  type JapaneseCourtKind,
  LEGACY_DISPUTE_TYPE_ALIAS_MAP,
  type ResolvedCourtKind,
  type ResolvedSummaryCourtSpec,
  type SummaryCourtPreset,
  type SummaryCourtSelectionInput,
} from './disputeProcedureGuideEngine.contract';
import {
  JAPAN_COURTS_CATALOG,
  JIS_PREFECTURES,
  OFFICIAL_COURT_LOOKUP_URL,
} from './japanCourtsCatalog';

interface ChecklistPresetItem {
  readonly itemKey: string;
  readonly label: string;
  readonly required: boolean;
  readonly keywords: readonly string[];
  readonly guidanceNote: string;
}

const ATTORNEY_ACT_72_DISCLAIMER =
  '本機能は裁判手続および証拠整理に関する一般的な情報提供を目的としたものであり、弁護士法72条に基づく個別事案への法的判断・法律相談を行うものではありません。具体的な訴訟方針は弁護士または裁判所窓口へご相談ください。';

const CHECKLIST_PRESETS: Readonly<Record<DisputeTypeKey, readonly ChecklistPresetItem[]>> = {
  loan: [
    {
      itemKey: 'loan_agreement',
      label: '金銭消費貸借契約書・借用書（または貸付合意メッセージ）',
      required: true,
      keywords: ['借用書', '契約書', '金銭消費貸借', '貸付', 'loan', 'agreement'],
      guidanceNote: '返還合意と金額・返済期日を裏付ける基礎資料です。',
    },
    {
      itemKey: 'transfer_proof',
      label: '金銭交付の証明（銀行振込明細・通帳写し・領収書）',
      required: true,
      keywords: ['振込', '明細', '通帳', '領収書', '交付', 'transfer', 'receipt'],
      guidanceNote: '実際に金銭を交付した事実を証明するために必要です。',
    },
    {
      itemKey: 'demand_notice',
      label: '返還催告の記録（内容証明郵便・配達証明書等）',
      required: true,
      keywords: ['内容証明', '配達証明', '催告', '請求書', '通知書', 'demand'],
      guidanceNote: '履行遅滞の起算点や消滅時効の完成猶予を示す資料となります。',
    },
    {
      itemKey: 'corporate_registry',
      label: '登記事項証明書（相手方が法人の場合の資格証明書）',
      required: false,
      keywords: ['登記事項証明書', '資格証明書', '履歴事項全部証明書', '登記'],
      guidanceNote: '相手方が法人の場合、訴状添付用に発行後3か月以内のものが必要です。',
    },
  ],
  'security-deposit': [
    {
      itemKey: 'lease_contract',
      label: '賃貸借契約書（敷金・原状回復特約条項を含む）',
      required: true,
      keywords: ['賃貸借', '契約書', '特約', '敷金', 'lease'],
      guidanceNote: '敷金預託額と原状回復に関する合意内容を確認するために必須です。',
    },
    {
      itemKey: 'move_out_statement',
      label: '退去立会確認書・敷金精算書・原状回復見積書',
      required: true,
      keywords: ['精算書', '退去', '立会', '見積書', '原状回復'],
      guidanceNote: '相手方の控除内訳と争点を特定するために必要です。',
    },
    {
      itemKey: 'room_condition_photos',
      label: '入居時・退去時の室内写真および鍵返還記録',
      required: true,
      keywords: ['写真', '退去時', '入居時', '鍵', '室内', 'photo'],
      guidanceNote: '通常損耗と特別損耗の区別・明渡完了日の立証に有効です。',
    },
    {
      itemKey: 'demand_notice',
      label: '敷金返還請求通知（内容証明郵便・配達証明書等）',
      required: false,
      keywords: ['内容証明', '配達証明', '催告', '返還請求'],
      guidanceNote: '交渉経過と請求意思の明確化に役立ちます。',
    },
  ],
  'unpaid-invoice': [
    {
      itemKey: 'order_or_contract',
      label: '業務委託契約書・発注書・注文請書',
      required: true,
      keywords: ['契約書', '発注書', '注文書', '請書', '業務委託', '見積書'],
      guidanceNote: '報酬額・支払期日・業務範囲の合意を立証します。',
    },
    {
      itemKey: 'delivery_acceptance',
      label: '納品書・検収完了通知・成果物送付履歴',
      required: true,
      keywords: ['納品', '検収', '成果物', '完了', 'delivery'],
      guidanceNote: '義務履行が完了していることを示す中心資料です。',
    },
    {
      itemKey: 'invoice_and_demand',
      label: '請求書および支払督促履歴（内容証明・配達証明書等）',
      required: true,
      keywords: ['請求書', '督促', '内容証明', '配達証明', 'invoice'],
      guidanceNote: '請求額と支払期限経過を客観的に裏付けます。',
    },
    {
      itemKey: 'corporate_registry',
      label: '登記事項証明書（取引先が法人の場合の資格証明書）',
      required: true,
      keywords: ['登記事項証明書', '資格証明書', '履歴事項全部証明書', '登記'],
      guidanceNote: '法人相手の提訴では代表者資格の証明として原則必要です。',
    },
  ],
  'unpaid-wages': [
    {
      itemKey: 'employment_contract',
      label: '雇用契約書・労働条件通知書・就業規則（賃金規程）',
      required: true,
      keywords: ['雇用契約', '労働条件通知書', '就業規則', '賃金規程'],
      guidanceNote: '基本給・割増率・支払日の根拠となる資料です。',
    },
    {
      itemKey: 'attendance_records',
      label: '勤怠記録（タイムカード・シフト表・入退室ログ）',
      required: true,
      keywords: ['タイムカード', '勤怠', 'シフト', '出勤簿', '打刻'],
      guidanceNote: '実労働時間および残業時間の算定基礎になります。',
    },
    {
      itemKey: 'payslips',
      label: '給与明細・源泉徴収票・給与振込通帳履歴',
      required: true,
      keywords: ['給与明細', '源泉徴収', '振込', '通帳', '賃金台帳'],
      guidanceNote: '既払額と未払差額を特定するために必須です。',
    },
    {
      itemKey: 'demand_notice',
      label: '未払賃金請求書（内容証明郵便・配達証明書等）',
      required: false,
      keywords: ['内容証明', '配達証明', '催告', '請求書'],
      guidanceNote: '消滅時効の完成猶予および請求経過の証拠となります。',
    },
  ],
  'traffic-accident': [
    {
      itemKey: 'accident_certificate',
      label: '交通事故証明書（自動車安全運転センター発行）',
      required: true,
      keywords: ['交通事故証明書', '事故証明', '警察', '事故'],
      guidanceNote: '事故発生日時・場所・当事者を公的に証明する基礎資料です。',
    },
    {
      itemKey: 'damage_estimate',
      label: '修理見積書・修理請求書・診断書・治療費領収書',
      required: true,
      keywords: ['見積書', '修理', '診断書', '領収書', '治療費', '損害'],
      guidanceNote: '物損または人損の具体的な損害額を立証します。',
    },
    {
      itemKey: 'scene_records',
      label: 'ドライブレコーダー映像・現場写真・損傷部位写真',
      required: true,
      keywords: ['ドラレコ', 'ドライブレコーダー', '現場写真', '損傷', '写真', '動画'],
      guidanceNote: '過失割合と損傷の因果関係を裏付ける重要証拠です。',
    },
  ],
  unset: [
    {
      itemKey: 'basic_timeline_facts',
      label: '事実経過メモおよび主要なやり取り記録（メール・チャット・書面）',
      required: true,
      keywords: ['契約', '合意', 'メール', 'チャット', 'メモ', '記録', '資料'],
      guidanceNote: '紛争類型が未分類の段階では、まず時系列の事実関係と基礎資料を集約します。',
    },
    {
      itemKey: 'objective_supporting_docs',
      label: '金額・損害・合意内容を示す客観資料（明細・領収書・写真等）',
      required: false,
      keywords: ['請求書', '領収書', '明細', '写真', '通帳', '見積書'],
      guidanceNote: '類型が確定したら、対応する紛争類型へ切り替えて不足書類を確認できます。',
    },
  ],
  'labor-dismissal-harassment': [
    {
      itemKey: 'employment_and_notice',
      label: '雇用契約書・就業規則・解雇通知書（解雇理由証明書）',
      required: true,
      keywords: ['雇用契約', '就業規則', '解雇通知', '解雇理由', '退職勧奨'],
      guidanceNote: '雇用条件および解雇・処分の経緯と理由を特定するために必須です。',
    },
    {
      itemKey: 'harassment_or_conduct_log',
      label: 'ハラスメント・指導経緯の客観記録（録音・メール・チャット・業務日誌）',
      required: true,
      keywords: ['録音', '音声', 'メール', 'チャット', '日誌', 'パワハラ', 'セクハラ', '指導'],
      guidanceNote: '発言日時・内容・反復性を客観的に裏付ける中核資料です。',
    },
    {
      itemKey: 'medical_or_consultation_record',
      label: '診断書・通院履歴・社内相談窓口や労働局への相談記録',
      required: false,
      keywords: ['診断書', '通院', '相談', '労働局', '労基署', '産業医'],
      guidanceNote: '精神的損害や会社への申告経緯を裏付ける補助資料となります。',
    },
  ],
  'real-estate-neighbor': [
    {
      itemKey: 'property_and_boundary_docs',
      label: '登記事項証明書・賃貸借/売買契約書・測量図・管理規約',
      required: true,
      keywords: ['登記', '賃貸借', '売買契約', '測量図', '公図', '管理規約', '境界'],
      guidanceNote: '権利関係・使用範囲・管理ルールを明確にする基礎資料です。',
    },
    {
      itemKey: 'site_photos_and_logs',
      label: '現場写真・騒音/漏水等の発生記録・修繕見積書',
      required: true,
      keywords: ['写真', '騒音', '漏水', '破損', '現場', '見積書', '測定'],
      guidanceNote: '被害状況や受忍限度超過の程度を客観的に示します。',
    },
    {
      itemKey: 'neighbor_notice',
      label: '管理会社・相手方への申入書・内容証明郵便の控え',
      required: false,
      keywords: ['申入書', '内容証明', '配達証明', '管理会社', '通知'],
      guidanceNote: '是正要請の経過と相手方の対応履歴を裏付けます。',
    },
  ],
  'consumer-refund': [
    {
      itemKey: 'contract_and_advertisement',
      label: '申込書・契約書・利用規約・広告や勧誘時の説明画面/書面',
      required: true,
      keywords: ['申込書', '契約書', '利用規約', '広告', '画面', '勧誘', '重要事項'],
      guidanceNote: 'クーリング・オフ要件や不実告知・誤認勧誘の有無を確認します。',
    },
    {
      itemKey: 'payment_and_cancellation_notice',
      label: '支払明細（カード明細・振込控え）および解除/返金通知の記録',
      required: true,
      keywords: ['クレジット', '明細', '振込', '領収書', 'クーリング', '解約', '返金', '内容証明'],
      guidanceNote: '支払済金額および解除通知の発信日を客観的に立証します。',
    },
    {
      itemKey: 'consumer_center_log',
      label: '消費生活センター等への相談記録・事業者との交渉履歴',
      required: false,
      keywords: ['消費生活センター', '相談', 'メール', 'チャット', '問い合わせ'],
      guidanceNote: '事業者側の回答経緯や交渉不成立の状況を整理できます。',
    },
  ],
  'defamation-internet': [
    {
      itemKey: 'post_preservation',
      label: '該当投稿の証拠保全（URL・日時・前後文脈を含む全画面スクリーンショット/PDF）',
      required: true,
      keywords: ['URL', '投稿', 'スクリーンショット', 'スクショ', 'SNS', '口コミ', '掲示板'],
      guidanceNote: '削除・編集される前に投稿URLと閲覧日時を含めて保全することが重要です。',
    },
    {
      itemKey: 'disclosure_and_damage_docs',
      label: '発信者情報開示請求・削除要請記録および被害状況資料（売上推移・診断書等）',
      required: true,
      keywords: ['開示請求', '削除要請', 'プロバイダ', '売上', '診断書', '損害'],
      guidanceNote: '投稿者特定の手続経緯および社会的評価低下・実損の裏付けになります。',
    },
    {
      itemKey: 'truth_rebuttal_materials',
      label: '投稿内容の虚偽性を示す客観資料',
      required: false,
      keywords: ['反証', '事実', '資料', '記録', '証明'],
      guidanceNote: '真実性・真実相当性の抗弁に対する整理に役立ちます。',
    },
  ],
  'family-inheritance': [
    {
      itemKey: 'family_registry_and_will',
      label: '戸籍謄本一式・相続関係説明図・遺言書（検認調書含む）',
      required: true,
      keywords: ['戸籍', '相続', '遺言', '検認', '家族', '住民票'],
      guidanceNote: '当事者の身分関係や法定相続人・遺言の効力を確認する基礎資料です。',
    },
    {
      itemKey: 'asset_and_income_records',
      label: '財産目録根拠資料（通帳・残高証明書・不動産登記・固定資産評価証明書・源泉徴収票）',
      required: true,
      keywords: ['通帳', '残高証明', '不動産', '評価証明', '源泉徴収', '財産', '預金'],
      guidanceNote: '遺産分割・財産分与・養育費算定等の客観的基礎となります。',
    },
    {
      itemKey: 'agreement_or_mediation_docs',
      label: '遺産分割協議書案・公正証書・調停申立書控え・協議履歴',
      required: false,
      keywords: ['協議書', '公正証書', '調停', '家庭裁判所', '合意書'],
      guidanceNote: 'これまでの合意内容や協議の経過を整理します。',
    },
  ],
  'contract-breach-damages': [
    {
      itemKey: 'contract_terms',
      label: '契約書・覚書・仕様書（義務内容・違約金・損害賠償条項を含む）',
      required: true,
      keywords: ['契約書', '覚書', '仕様書', '条項', '合意', '違約金'],
      guidanceNote: '債務の本旨および契約違反の判定基準を明確にします。',
    },
    {
      itemKey: 'breach_and_causation_proof',
      label: '債務不履行・瑕疵の事実を示す記録（不具合記録・遅延連絡・催告書）',
      required: true,
      keywords: ['不履行', '瑕疵', '不具合', '遅延', '催告', '内容証明', 'メール'],
      guidanceNote: '違反事実と是正催告の経過を立証します。',
    },
    {
      itemKey: 'damage_calculation_proof',
      label: '損害額算定根拠（代替手配費用・修繕見積書・逸失利益計算資料）',
      required: true,
      keywords: ['損害', '見積書', '請求書', '領収書', '代替', '逸失利益'],
      guidanceNote: '契約違反と相当因果関係のある損害額を具体的に裏付けます。',
    },
  ],
  general: [
    {
      itemKey: 'basis_document',
      label: '合意・取引・事実関係の基礎資料（契約書・やり取り記録等）',
      required: true,
      keywords: ['契約', '合意', 'メール', 'チャット', '覚書', '資料'],
      guidanceNote: '請求や主張の根拠となる一次資料を整理します。',
    },
    {
      itemKey: 'amount_or_damage_proof',
      label: '金額・損害額の根拠資料（請求書・領収書・明細等）',
      required: true,
      keywords: ['請求書', '領収書', '明細', '見積書', '通帳'],
      guidanceNote: '請求金額の算出根拠を客観的に裏付けます。',
    },
    {
      itemKey: 'notice_and_registry',
      label: '催告通知（内容証明・配達証明書）および登記事項証明書（法人相手時）',
      required: false,
      keywords: ['内容証明', '配達証明', '登記事項証明書', '資格証明書'],
      guidanceNote: '催告事実の立証および法人相手方の資格確認に使用します。',
    },
  ],
  other: [
    {
      itemKey: 'other_primary_records',
      label: '事案の中心となる事実・合意の一次資料（書面・メール・チャット・写真等）',
      required: true,
      keywords: ['契約', '書面', 'メール', 'チャット', '写真', '記録', '資料'],
      guidanceNote: '定型類型に当てはまらない事案でも、客観的な一次資料を優先して保全します。',
    },
    {
      itemKey: 'other_supporting_details',
      label: '金銭・損害・時系列の補足資料（明細・領収書・通知控え等）',
      required: false,
      keywords: ['請求書', '領収書', '明細', '通知', '内容証明', '通帳'],
      guidanceNote: '必要に応じて弁護士や裁判所窓口へ提示できる整理表を作成します。',
    },
  ],
  'real-estate-lease-management': [
    {
      itemKey: 'lease_contract_mgmt',
      label: '賃貸借契約書・重要事項説明書・管理規約',
      required: true,
      keywords: ['賃貸借', '契約書', '特約', '修繕', '管理規約'],
      guidanceNote: '貸主・管理会社の修繕義務や費用負担区分を確認するための基礎資料です。',
    },
    {
      itemKey: 'defect_photos_and_logs',
      label: '不具合・漏水・設備故障の写真および管理会社への修繕依頼記録',
      required: true,
      keywords: ['写真', '漏水', '故障', '不具合', '修繕', 'メール', 'チャット', '通知'],
      guidanceNote: '発生時期と是正要請の経過を客観的に裏付けます。',
    },
    {
      itemKey: 'repair_estimate_notice',
      label: '修繕見積書・内容証明郵便控え',
      required: false,
      keywords: ['見積書', '請求書', '領収書', '内容証明', '配達証明'],
      guidanceNote: '費用償還請求や賃料減額の算定根拠として役立ちます。',
    },
  ],
  'construction-defect': [
    {
      itemKey: 'construction_contract',
      label: '工事請負契約書・見積書・設計図書・仕様書',
      required: true,
      keywords: ['請負', '契約書', '設計', '仕様書', '見積書', '工事'],
      guidanceNote: '合意された施工内容・品質基準を確認する基礎資料です。',
    },
    {
      itemKey: 'defect_inspection',
      label: '瑕疵箇所写真・点検報告書・補修見積書',
      required: true,
      keywords: ['瑕疵', '写真', '点検', '報告', '補修', '見積書', '雨漏り'],
      guidanceNote: '契約不適合の事実と補修費用の客観的裏付けとなります。',
    },
  ],
  'sales-contract-defect': [
    {
      itemKey: 'sales_contract_listing',
      label: '売買契約書・注文明細・出品画面/カタログ控え',
      required: true,
      keywords: ['売買', '契約書', '注文', '領収書', '画面', 'カタログ'],
      guidanceNote: '取引条件と説明内容を特定するための基礎資料です。',
    },
    {
      itemKey: 'product_defect_proof',
      label: '不具合写真・動画・修理見積書・返品/通知記録',
      required: true,
      keywords: ['写真', '動画', '不具合', '破損', '見積書', '返品', '通知'],
      guidanceNote: '引渡時の契約不適合と損害額を裏付けます。',
    },
  ],
  'fraud-investment-scam': [
    {
      itemKey: 'solicitation_records',
      label: '勧誘メッセージ・広告・説明資料・契約書',
      required: true,
      keywords: ['勧誘', '広告', '契約書', 'チャット', 'メール', 'SNS', '動画'],
      guidanceNote: '虚偽説明や断定的判断の提供を確認する中核資料です。',
    },
    {
      itemKey: 'fraud_payment_proof',
      label: '振込明細・決済履歴・暗号資産送付記録',
      required: true,
      keywords: ['振込', '明細', '決済', '領収書', '通帳', 'クレジット'],
      guidanceNote: '実損額と支払先口座・事業者の特定に必要です。',
    },
  ],
  'divorce-relationship': [
    {
      itemKey: 'family_status_and_income',
      label: '戸籍謄本・住民票・収入確認資料（源泉徴収票等）',
      required: true,
      keywords: ['戸籍', '住民票', '源泉徴収', '給与明細', '確定申告'],
      guidanceNote: '身分関係および財産分与・養育費算定の基礎となります。',
    },
    {
      itemKey: 'relationship_evidence',
      label: '経緯記録・メッセージ履歴・財産目録根拠資料',
      required: false,
      keywords: ['チャット', 'メール', '通帳', '写真', '日記', 'メモ', '合意'],
      guidanceNote: '協議経過や慰謝料・財産分与の整理に役立ちます。',
    },
  ],
  'guarantor-reimbursement': [
    {
      itemKey: 'guarantee_contract',
      label: '保証契約書・連帯保証条項を含む原契約書',
      required: true,
      keywords: ['保証', '契約書', '借用書', '賃貸借', '極度額'],
      guidanceNote: '保証範囲・極度額・主債務の特定に必須です。',
    },
    {
      itemKey: 'subrogation_payment_proof',
      label: '代位弁済の振込明細・領収書・催告記録',
      required: true,
      keywords: ['振込', '明細', '弁済', '領収書', '内容証明', '催告'],
      guidanceNote: '求償権発生の金額と時期を裏付けます。',
    },
  ],
  'medical-care-trouble': [
    {
      itemKey: 'medical_records',
      label: '診療録（カルテ）・看護記録・説明同意書・領収書',
      required: true,
      keywords: ['カルテ', '診療録', '診断書', '同意書', '領収書', '記録'],
      guidanceNote: '経過・説明内容・治療費の事実関係を確認する基礎資料です。',
    },
    {
      itemKey: 'care_timeline_log',
      label: '経過メモ・相談窓口履歴・連絡記録',
      required: false,
      keywords: ['メモ', '日記', 'メール', 'チャット', '相談', '通知'],
      guidanceNote: '時系列整理と専門家相談時の提示資料になります。',
    },
  ],
  'ip-copyright-unfair': [
    {
      itemKey: 'creation_and_rights_proof',
      label: 'オリジナル著作物/権利登録証・作成日時記録',
      required: true,
      keywords: ['著作', '登録', '特許', '商標', '原稿', 'データ', '契約'],
      guidanceNote: '権利帰属と創作時期を裏付ける基礎資料です。',
    },
    {
      itemKey: 'infringement_proof',
      label: '侵害箇所の保存資料（URL・画面写し・販売記録）・警告書控え',
      required: true,
      keywords: ['URL', 'スクショ', 'スクリーンショット', '画面', '写真', '内容証明', '警告'],
      guidanceNote: '依拠・類似性と損害範囲を特定するために必要です。',
    },
  ],
  deposit: [],
  receivable: [],
  wage: [],
  traffic: [],
  'consumer-contract': [],
  'defamation-privacy': [],
  'real-estate-lease': [],
  'inheritance-family': [],
  'loan-repayment': [],
};

const CANONICAL_DISPUTE_SET: ReadonlySet<string> = new Set(
  CANONICAL_DISPUTE_TYPE_CATALOG.map((entry) => entry.value),
);

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function isDisputeTypeKey(value: unknown): value is DisputeTypeKey {
  return typeof value === 'string' && Object.hasOwn(CHECKLIST_PRESETS, value);
}

function normalizeQueryText(value: string): string {
  return value.normalize('NFKC').trim().toLowerCase();
}

function isNonNegativeInteger(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isFinite(value) && Number.isInteger(value) && value >= 0
  );
}

export const disputeProcedureGuideEngine: DisputeProcedureGuideEngine = {
  evaluateChecklist(disputeType, evidences) {
    if (!isDisputeTypeKey(disputeType)) {
      return err('INVALID_INPUT', '未定義の紛争類型が指定されました。');
    }
    if (!Array.isArray(evidences)) {
      return err('INVALID_INPUT', 'evidences は配列である必要があります。');
    }

    const canonicalKey = Object.hasOwn(LEGACY_DISPUTE_TYPE_ALIAS_MAP, disputeType)
      ? LEGACY_DISPUTE_TYPE_ALIAS_MAP[disputeType as keyof typeof LEGACY_DISPUTE_TYPE_ALIAS_MAP]
      : disputeType;
    const presets = CHECKLIST_PRESETS[canonicalKey];
    const items: ChecklistItemEvaluation[] = presets.map((preset) => {
      const matchedEvidenceIds: string[] = [];
      for (const evidence of evidences) {
        const searchable =
          `${evidence.title} ${evidence.category} ${evidence.tags.join(' ')}`.toLowerCase();
        const matched = preset.keywords.some((keyword) =>
          searchable.includes(keyword.toLowerCase()),
        );
        if (matched) {
          matchedEvidenceIds.push(evidence.id);
        }
      }
      return {
        itemKey: preset.itemKey,
        label: preset.label,
        required: preset.required,
        satisfied: matchedEvidenceIds.length > 0,
        matchedEvidenceIds,
        guidanceNote: preset.guidanceNote,
      };
    });

    const missingRequiredCount = items.filter((item) => item.required && !item.satisfied).length;

    return ok({
      items,
      missingRequiredCount,
      disclaimer: ATTORNEY_ACT_72_DISCLAIMER,
    });
  },

  evaluateSmallClaimsAnnualLimit(priorFilingsThisYearAtSameCourt: number) {
    if (!isNonNegativeInteger(priorFilingsThisYearAtSameCourt)) {
      return err(
        'INVALID_INPUT',
        '同一簡易裁判所での本年少額訴訟利用回数は0以上の整数である必要があります。',
      );
    }

    const maxPerYear = 10 as const;
    const remainingCount = Math.max(0, maxPerYear - priorFilingsThisYearAtSameCourt);
    const limitReached = priorFilingsThisYearAtSameCourt >= maxPerYear;
    const guidanceNote = limitReached
      ? `同一簡易裁判所での年間10回上限（民事訴訟法第368条第1項ただし書）に到達しています。通常訴訟または支払督促等の一般手続について裁判所窓口または弁護士へご相談ください。${ATTORNEY_ACT_72_DISCLAIMER}`
      : `同一簡易裁判所での少額訴訟利用は残り${remainingCount}回（年間上限10回：民事訴訟法第368条第1項ただし書）です。${ATTORNEY_ACT_72_DISCLAIMER}`;

    return ok({
      maxPerYear,
      remainingCount,
      limitReached,
      guidanceNote,
    });
  },

  searchSummaryCourts(query: string): readonly SummaryCourtPreset[] {
    return this.searchCourts({ query, kind: 'summary' });
  },

  searchCourts(filter?: CourtSearchFilter): readonly CourtPreset[] {
    const requestedKind = filter?.kind ?? 'all';
    if (
      requestedKind !== 'all' &&
      requestedKind !== 'summary' &&
      requestedKind !== 'district-main' &&
      requestedKind !== 'district-branch' &&
      requestedKind !== 'high'
    ) {
      return [];
    }

    const normalizedQuery =
      typeof filter?.query === 'string' ? normalizeQueryText(filter.query) : '';
    const trimmedPrefecture =
      typeof filter?.prefecture === 'string' ? filter.prefecture.trim() : '';

    return JAPAN_COURTS_CATALOG.filter((court) => {
      if (requestedKind !== 'all' && court.kind !== requestedKind) {
        return false;
      }
      if (trimmedPrefecture.length > 0 && court.prefecture !== trimmedPrefecture) {
        return false;
      }
      if (normalizedQuery.length === 0) {
        return true;
      }
      return (
        normalizeQueryText(court.name).includes(normalizedQuery) ||
        normalizeQueryText(court.prefecture).includes(normalizedQuery) ||
        normalizeQueryText(court.highCourtRegion).includes(normalizedQuery) ||
        court.municipalityKeywords.some((keyword) =>
          normalizeQueryText(keyword).includes(normalizedQuery),
        )
      );
    }).map((court) => ({
      ...court,
      municipalityKeywords: [...court.municipalityKeywords],
    }));
  },

  listPrefectures(): readonly string[] {
    return [...JIS_PREFECTURES];
  },

  getCourtCatalogStats(): CourtCatalogStats {
    let summaryCount = 0;
    let districtMainCount = 0;
    let districtBranchCount = 0;
    let highCount = 0;
    const prefectures = new Set<string>();

    for (const court of JAPAN_COURTS_CATALOG) {
      prefectures.add(court.prefecture);
      if (court.kind === 'summary') summaryCount += 1;
      else if (court.kind === 'district-main') districtMainCount += 1;
      else if (court.kind === 'district-branch') districtBranchCount += 1;
      else if (court.kind === 'high') highCount += 1;
    }

    return {
      summaryCount,
      districtMainCount,
      districtBranchCount,
      highCount,
      totalCount: JAPAN_COURTS_CATALOG.length,
      prefectureCount: prefectures.size,
    };
  },

  resolveSummaryCourtSelection(
    input: SummaryCourtSelectionInput,
  ): Result<ResolvedSummaryCourtSpec> {
    if (!input || (input.mode !== 'preset' && input.mode !== 'manual')) {
      return err('INVALID_INPUT', '裁判所の選択モード（preset / manual）が不正です。');
    }

    if (input.mode === 'preset') {
      const trimmedPresetName = typeof input.presetName === 'string' ? input.presetName.trim() : '';
      if (trimmedPresetName.length === 0) {
        return err('INVALID_INPUT', 'プリセット裁判所名を入力してください。');
      }

      const preset = JAPAN_COURTS_CATALOG.find((court) => court.name === trimmedPresetName);
      if (!preset) {
        return err(
          'NOT_FOUND',
          `指定された裁判所プリセット（${trimmedPresetName}）が見つかりません。`,
        );
      }

      if (
        input.postageOverrideYen !== undefined &&
        !isNonNegativeInteger(input.postageOverrideYen)
      ) {
        return err('INVALID_INPUT', '予納郵券目安（円）は 0 以上の整数で指定してください。');
      }

      return ok({
        mode: 'preset',
        courtName: preset.name,
        courtKind: preset.kind,
        prefecture: preset.prefecture,
        postageHintYen: input.postageOverrideYen ?? preset.postageHintYen,
        jurisdictionMemo: input.jurisdictionMemo?.trim() ?? '',
        officialLookupUrl: preset.officialLookupUrl,
        disclaimer: ATTORNEY_ACT_72_DISCLAIMER,
      });
    }

    const trimmedCourtName = typeof input.courtName === 'string' ? input.courtName.trim() : '';
    if (trimmedCourtName.length === 0) {
      return err('INVALID_INPUT', '手入力の裁判所名を入力してください。');
    }

    const validResolvedKinds: ReadonlySet<ResolvedCourtKind> = new Set<JapaneseCourtKind | 'other'>(
      ['summary', 'district-main', 'district-branch', 'high', 'other'],
    );
    const courtKind: ResolvedCourtKind = input.courtKind ?? 'other';
    if (!validResolvedKinds.has(courtKind)) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: '手入力裁判所の種別（courtKind）が不正です。',
          field: 'courtKind',
        },
      };
    }

    if (!isNonNegativeInteger(input.postageHintYen)) {
      return err('INVALID_INPUT', '予納郵券目安（円）は 0 以上の整数で指定してください。');
    }

    return ok({
      mode: 'manual',
      courtName: trimmedCourtName,
      courtKind,
      prefecture: input.prefecture?.trim() ?? '',
      postageHintYen: input.postageHintYen,
      jurisdictionMemo: input.jurisdictionMemo?.trim() ?? '',
      officialLookupUrl: OFFICIAL_COURT_LOOKUP_URL,
      disclaimer: ATTORNEY_ACT_72_DISCLAIMER,
    });
  },

  listCanonicalDisputeTypes(): readonly DisputeTypeCatalogEntry[] {
    return CANONICAL_DISPUTE_TYPE_CATALOG.map((entry) => ({ ...entry }));
  },

  normalizeDisputeTypeKey(raw: string): CanonicalDisputeTypeKey {
    if (typeof raw !== 'string') return 'other';
    const trimmed = raw.trim();
    if (CANONICAL_DISPUTE_SET.has(trimmed)) {
      return trimmed as CanonicalDisputeTypeKey;
    }
    if (Object.hasOwn(LEGACY_DISPUTE_TYPE_ALIAS_MAP, trimmed)) {
      return LEGACY_DISPUTE_TYPE_ALIAS_MAP[trimmed as keyof typeof LEGACY_DISPUTE_TYPE_ALIAS_MAP];
    }
    return 'other';
  },

  isCanonicalDisputeTypeKey(raw: string): raw is CanonicalDisputeTypeKey {
    return typeof raw === 'string' && CANONICAL_DISPUTE_SET.has(raw);
  },
};
