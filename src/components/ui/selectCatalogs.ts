import type { CatalogOption } from '../../domain/config/workspaceFlowAndWindowPolicy.contract';
import type { DataScope, StorageProviderId, TransactionKind } from '../../domain/contracts';
import type { PaymentScheduleType } from '../../domain/finance/contractPaymentLedgerEngine.contract';

export const DATA_SCOPE_SHORT_CATALOG: readonly CatalogOption<DataScope>[] = [
  { value: 'case', label: '事案' },
  { value: 'global', label: '共通' },
] as const;

export const DATA_SCOPE_CASE_FIRST_CATALOG: readonly CatalogOption<DataScope>[] = [
  { value: 'case', label: '対象ワークスペース固有' },
  { value: 'global', label: '全ワークスペース共通' },
] as const;

export const DATA_SCOPE_GLOBAL_FIRST_CATALOG: readonly CatalogOption<DataScope>[] = [
  { value: 'global', label: '全ワークスペース共通' },
  { value: 'case', label: '対象ワークスペース固有' },
] as const;

export const DATA_SCOPE_PERSONAL_CATALOG: readonly CatalogOption<DataScope>[] = [
  { value: 'case', label: 'この事案のみ' },
  { value: 'global', label: '全事案共通' },
] as const;

export const BYO_STORAGE_PRIORITY_CATALOG: readonly CatalogOption<StorageProviderId>[] = [
  { value: 'google-drive', label: 'Google Drive を優先' },
  { value: 'dropbox', label: 'Dropbox を優先' },
  { value: 'r2-s3', label: 'Cloudflare R2 / S3 を優先' },
  { value: 'indexeddb-local', label: '端末ローカル（IndexedDB）のみ' },
] as const;

export const BYO_STORAGE_LOCAL_FIRST_CATALOG: readonly CatalogOption<StorageProviderId>[] = [
  { value: 'indexeddb-local', label: 'ローカル端末のみ' },
  { value: 'google-drive', label: 'Google Drive 優先' },
  { value: 'dropbox', label: 'Dropbox 優先' },
  { value: 'r2-s3', label: 'Cloudflare R2 / S3互換 優先' },
] as const;

export const BYO_STORAGE_CLOUD_ONLY_CATALOG: readonly CatalogOption<
  Exclude<StorageProviderId, 'indexeddb-local'>
>[] = [
  { value: 'google-drive', label: 'Google Drive 優先' },
  { value: 'dropbox', label: 'Dropbox 優先' },
  { value: 'r2-s3', label: 'Cloudflare R2 / S3 優先' },
] as const;

export const BYO_STORAGE_MIGRATION_SOURCE_CATALOG: readonly CatalogOption<StorageProviderId>[] = [
  { value: 'indexeddb-local', label: '移行元: ローカル IndexedDB' },
  { value: 'google-drive', label: '移行元: Google Drive' },
  { value: 'dropbox', label: '移行元: Dropbox' },
  { value: 'r2-s3', label: '移行元: Cloudflare R2' },
] as const;

export const BYO_STORAGE_MIGRATION_TARGET_CATALOG: readonly CatalogOption<StorageProviderId>[] = [
  { value: 'google-drive', label: '移行先: Google Drive' },
  { value: 'dropbox', label: '移行先: Dropbox' },
  { value: 'r2-s3', label: '移行先: Cloudflare R2' },
  { value: 'indexeddb-local', label: '移行先: ローカル IndexedDB' },
] as const;

export const BYO_STORAGE_SIMPLE_CATALOG: readonly CatalogOption<
  Exclude<StorageProviderId, 'r2-s3'>
>[] = [
  { value: 'indexeddb-local', label: 'ローカル IndexedDB' },
  { value: 'google-drive', label: 'Google Drive' },
  { value: 'dropbox', label: 'Dropbox App Folder' },
] as const;

export const VAULT_STORAGE_MODE_CATALOG: readonly CatalogOption<
  'local' | 'byo-cloud' | 'byo-firebase' | 'owner-firebase'
>[] = [
  { value: 'local', label: 'Mode A · 端末ローカル完結（IndexedDB / オフライン）' },
  {
    value: 'byo-cloud',
    label: 'Mode B · ご自身のクラウドストレージ（Google Drive / Dropbox / R2）',
  },
  { value: 'byo-firebase', label: 'Mode C-1 · BYO Firebase 同期' },
  { value: 'owner-firebase', label: 'Mode C-2 · セルフホストオーナー専用' },
] as const;

export const PSEUDONYM_CATEGORY_CATALOG: readonly CatalogOption<
  'person' | 'org' | 'phone' | 'email' | 'address' | 'bank' | 'other'
>[] = [
  { value: 'person', label: '氏名' },
  { value: 'org', label: '会社・組織' },
  { value: 'phone', label: '電話番号' },
  { value: 'email', label: 'メールアドレス' },
  { value: 'address', label: '住所' },
  { value: 'bank', label: '口座番号' },
  { value: 'other', label: 'その他' },
] as const;

export const GLOBAL_DOC_CATEGORY_CATALOG: readonly CatalogOption<
  'contract' | 'bank-passbook' | 'notice' | 'other'
>[] = [
  { value: 'contract', label: '契約書・基本約款' },
  { value: 'bank-passbook', label: '口座・振込基礎資料' },
  { value: 'notice', label: '定型通知・証明書' },
  { value: 'other', label: 'その他基礎資料' },
] as const;

export const TEMPLATE_KIND_CATALOG: readonly CatalogOption<'document-template' | 'ai-prompt'>[] = [
  { value: 'document-template', label: '書面テンプレート（DOC雛形）' },
  { value: 'ai-prompt', label: 'AI指示集（プロンプト）' },
] as const;

export const AI_PROVIDER_KIND_CATALOG: readonly CatalogOption<'local-openai' | 'cloud-openai'>[] = [
  { value: 'local-openai', label: 'ローカルLLM (localhost / LAN)' },
  { value: 'cloud-openai', label: 'ご自身のクラウドAI (OpenAI互換 HTTPS)' },
] as const;

export const AI_TOOL_PROTOCOL_CATALOG: readonly CatalogOption<
  'auto' | 'native-tools' | 'json-fallback'
>[] = [
  { value: 'auto', label: '自動判別（推奨）' },
  { value: 'native-tools', label: 'ネイティブ tools 固定' },
  { value: 'json-fallback', label: 'JSONフォールバック固定' },
] as const;

export const OCR_PDF_MODE_CATALOG: readonly CatalogOption<
  'text-only' | 'image-and-text' | 'image-only'
>[] = [
  { value: 'text-only', label: 'テキスト検索のみ（軽量）' },
  { value: 'image-and-text', label: '画像＋透明OCRテキスト層（推奨）' },
  { value: 'image-only', label: '画像焼き込みのみ（黒塗り安全）' },
] as const;

export const SPREAD_LAYOUT_MODE_CATALOG: readonly CatalogOption<
  'raw-a4-sequential' | 'a3-keep' | 'a4-split' | 'reference-stitch-with-warning'
>[] = [
  { value: 'raw-a4-sequential', label: 'A4連番そのまま出力' },
  { value: 'a3-keep', label: 'A3見開き保持出力' },
  { value: 'a4-split', label: 'A4自動分割出力（枝番連動）' },
  { value: 'reference-stitch-with-warning', label: '参考結合（改変注意注記付）' },
] as const;

export const PINPOINT_LOCATOR_KIND_CATALOG: readonly CatalogOption<
  'page' | 'time' | 'row' | 'heading' | 'version' | 'clause' | 'law-art'
>[] = [
  { value: 'page', label: 'ページ (#pN)' },
  { value: 'time', label: '時間 (@mm:ss-mm:ss)' },
  { value: 'row', label: '行番号 (#rowN)' },
  { value: 'heading', label: '見出し (#heading)' },
  { value: 'version', label: '版 (vN)' },
  { value: 'clause', label: '条項 (#clauseN)' },
  { value: 'law-art', label: '法令条項 (#artN-pM)' },
] as const;

export const CHAT_IMPORT_SOURCE_CATALOG: readonly CatalogOption<
  'line' | 'sms' | 'google-chat' | 'slack' | 'discord' | 'email' | 'generic-csv'
>[] = [
  { value: 'line', label: 'LINE トーク履歴 (.txt)' },
  { value: 'sms', label: 'SMS / メッセージ' },
  { value: 'google-chat', label: 'Google Chat' },
  { value: 'slack', label: 'Slack JSON' },
  { value: 'discord', label: 'Discord JSON' },
  { value: 'email', label: 'メール (.eml / テキスト)' },
  { value: 'generic-csv', label: '汎用CSV (UTF-8 / BOM対応)' },
] as const;

export const DAY_COUNT_BASIS_CATALOG: readonly CatalogOption<'fixed-365' | 'actual-year-days'>[] = [
  { value: 'fixed-365', label: '固定365日割（実務標準）' },
  { value: 'actual-year-days', label: 'うるう年実日数割（366日考慮）' },
] as const;

export const PAYMENT_SCHEDULE_LEDGER_CATALOG: readonly CatalogOption<PaymentScheduleType>[] = [
  { value: 'installment', label: '分割払 (installment)' },
  { value: 'lump-sum', label: '一括払 (lump-sum)' },
  { value: 'monthly-recurring', label: '月額継続 (monthly)' },
] as const;

export const TRANSACTION_LEDGER_KIND_CATALOG: readonly CatalogOption<TransactionKind>[] = [
  { value: 'actual-payment', label: '実入金・支払 (actual-payment)' },
  { value: 'partial', label: '一部入金 (partial)' },
  { value: 'one-time', label: '一時金・単発取引 (one-time)' },
  { value: 'refund', label: '返金・立替返還 (refund)' },
  { value: 'scheduled', label: '予定取引 (scheduled)' },
  { value: 'unpaid', label: '未払確定記録 (unpaid)' },
] as const;

export const BANK_CSV_IMPORT_MODE_CATALOG: readonly CatalogOption<
  'deposits-only' | 'withdrawals-only' | 'both'
>[] = [
  { value: 'deposits-only', label: '入金行のみ一括登録' },
  { value: 'withdrawals-only', label: '出金行のみ一括登録' },
  { value: 'both', label: '入金・出金の双方を一括登録' },
] as const;

export const COURT_PAGE_ORIENTATION_CATALOG: readonly CatalogOption<
  'a4-portrait-horizontal' | 'a4-landscape-vertical'
>[] = [
  { value: 'a4-portrait-horizontal', label: 'A4縦・横書き（既定）' },
  { value: 'a4-landscape-vertical', label: 'A4横・縦書き' },
] as const;

export const STAMP_EDGE_POSITION_CATALOG: readonly CatalogOption<
  'top' | 'bottom' | 'left' | 'right'
>[] = [
  { value: 'top', label: '上辺（top）' },
  { value: 'bottom', label: '下辺（bottom）' },
  { value: 'left', label: '左辺（left）' },
  { value: 'right', label: '右辺（right）' },
] as const;

export const CONSULTATION_SUMMARY_LIMIT_CATALOG: readonly CatalogOption<
  'short-400' | 'long-10000'
>[] = [
  { value: 'short-400', label: '400字上限（概要・要点欄）' },
  { value: 'long-10000', label: '10,000字上限（詳細申述欄）' },
] as const;

export const SHARE_PACKAGE_FORMAT_CATALOG: readonly CatalogOption<
  'offline-html' | 'offline-zip'
>[] = [
  { value: 'offline-html', label: 'オフライン自己完結HTML（単一ファイル・ブラウザ閲覧）' },
  { value: 'offline-zip', label: 'オフライン暗号化ZIP（HTML＋JSON＋閲覧手順書）' },
] as const;

export const SHARE_ACCESS_MODE_CATALOG: readonly CatalogOption<'view-only' | 'download-allowed'>[] =
  [
    { value: 'view-only', label: '閲覧のみ' },
    { value: 'download-allowed', label: 'DL許可' },
  ] as const;

export const SHARE_ATTACHMENT_MODE_CATALOG: readonly CatalogOption<
  'all-safe' | 'selected' | 'none'
>[] = [
  { value: 'all-safe', label: '安全な原本証跡をすべて添付（黒塗り優先）' },
  { value: 'selected', label: '個別に選択して添付' },
  { value: 'none', label: '添付なし（一覧・経緯・文書のみ）' },
] as const;
