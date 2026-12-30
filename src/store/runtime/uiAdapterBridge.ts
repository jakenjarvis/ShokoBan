/**
 * Store-layer boundary bridge re-exporting adapter runtime instances and types
 * consumed by container views so UI components never directly import src/adapters/*.
 * 所属抽象層: orchestrator (store/runtime)
 */
export { createB08ByoAiClient } from '../../adapters/ai/b08ByoAiClient';
export { defaultByoAiClient } from '../../adapters/ai/byoAiClient';
export {
  type ByoAiConnectionTestReport,
  type ByoAiInlineImageInput,
  type ByoAiProfile,
  MAX_BYO_AI_INLINE_IMAGE_BYTES,
  type RegisteredAiProfile,
} from '../../adapters/ai/byoAiClient.contract';
export type { R2Config } from '../../adapters/contracts';
export { defaultCryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient';
export { createB07EgovLawApiClient } from '../../adapters/egov/b07EgovLawApiClient';
export { defaultEgovLawApiClient } from '../../adapters/egov/egovLawApiClient';
export type { EgovSearchItem } from '../../adapters/egov/egovLawApiClient.contract';
export { triggerBrowserDownload } from '../../adapters/export/browserDownload';
export {
  createBrowserJapaneseFontProvider,
  createCourtPdfExportAdapter,
} from '../../adapters/export/courtPdfExportAdapter';
export type { PdfExhibitPageInput } from '../../adapters/export/courtPdfExportAdapter.contract';
export { mintsZipExportAdapter } from '../../adapters/export/mintsZipExportAdapter';
export { officePreviewAdapter } from '../../adapters/export/officePreviewAdapter';
export { paymentExcelExportAdapter } from '../../adapters/export/paymentExcelExportAdapter';
export { createBrowserFirebaseSdkPort } from '../../adapters/firebase/browserFirebaseSdkPort';
export { createFirebaseVaultGateway } from '../../adapters/firebase/firebaseVaultGateway';
export { browserTextSheetRasterizerPort } from '../../adapters/media/browserCanvasRasterizer';
export { defaultBrowserOcrAndPdfInspectAdapter } from '../../adapters/media/browserOcrAndPdfInspectAdapter';
export type {
  OcrExtractedBlock,
  StitchableImageMimeType,
  StitchImageItemInput,
} from '../../adapters/media/browserOcrAndPdfInspectAdapter.contract';
export { defaultB02IndexedDbVaultStore } from '../../adapters/storage/b02IndexedDbVaultStore';
export type {
  EgovCacheEntryKind,
  EgovCacheEntryRecord,
  PublicLawCacheRecord,
} from '../../adapters/storage/indexedDbVaultStore.contract';
