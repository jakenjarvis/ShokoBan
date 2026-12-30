/**
 * ライブオーケストレータ構成ルート契約: VaultOrchestratorRuntime
 * 参照文書: docs/ARCHITECTURE_LAYERS.md §2, docs/interfaces/A01-client-bootstrap-error-boundary.md
 * 所属抽象層: orchestrator (store-runtime)
 *
 * 責務の要約:
 * 全7正規オーケストレータ（O-01〜O-07）と正規境界アダプタ（B-01〜B-14）・純粋ドメイン部品（D-01〜D-34）
 * を依存性注入ポート経由で組成し、React スライスおよび UI 層へ単一の型安全ランタイムハンドルを提供する。
 */
import type { ByoAiClient } from '../../adapters/ai/byoAiClient.contract';
import type { CryptoWorkerClient } from '../../adapters/crypto/cryptoWorkerClient.contract';
import type { EgovLawApiClient } from '../../adapters/egov/egovLawApiClient.contract';
import type { CourtPdfExportAdapter } from '../../adapters/export/courtPdfExportAdapter.contract';
import type { MintsZipExportAdapter } from '../../adapters/export/mintsZipExportAdapter.contract';
import type { OfficePreviewAdapter } from '../../adapters/export/officePreviewAdapter.contract';
import type { OfflineShareHtmlBuilder } from '../../adapters/export/offlineShareHtmlBuilder.contract';
import type { PaymentExcelExportAdapter } from '../../adapters/export/paymentExcelExportAdapter.contract';
import type {
  FirebaseSdkPort,
  FirebaseVaultGateway,
} from '../../adapters/firebase/firebaseVaultGateway.contract';
import type { BrowserOcrAndPdfInspectAdapter } from '../../adapters/media/browserOcrAndPdfInspectAdapter.contract';
import type { DropboxClient } from '../../adapters/storage/dropboxClient.contract';
import type { GoogleDriveClient } from '../../adapters/storage/googleDriveClient.contract';
import type { IndexedDbVaultStore } from '../../adapters/storage/indexedDbVaultStore.contract';
import type { R2SigV4Client } from '../../adapters/storage/r2SigV4Client.contract';
import type { ClockPort, CsprngPort, OperationMode } from '../../domain/common/contracts';
import type { FontSizePreset } from '../../domain/config/vaultConfigPolicy.contract';
import type {
  AiAndLegalContextPort,
  AiAndLegalGuidanceOrchestrator,
} from '../../orchestrators/aiAndLegalGuidanceOrchestrator.contract';
import type {
  CaseAnalysisAndLedgerOrchestrator,
  CaseAnalysisContextPort,
} from '../../orchestrators/caseAnalysisAndLedgerOrchestrator.contract';
import type {
  CaseWorkspaceOrchestrator,
  CaseWorkspaceSessionPort,
} from '../../orchestrators/caseWorkspaceOrchestrator.contract';
import type {
  SubmissionAndShareContextPort,
  SubmissionAndShareOrchestrator,
} from '../../orchestrators/submissionAndShareOrchestrator.contract';
import type {
  SyncAndPreservationContextPort,
  SyncAndPreservationOrchestrator,
} from '../../orchestrators/syncAndPreservationOrchestrator.contract';
import type { VaultSessionOrchestrator } from '../../orchestrators/vaultSessionOrchestrator.contract';
import type { WorkspaceUiFeedbackOrchestrator } from '../../orchestrators/workspaceUiFeedbackOrchestrator.contract';

export type VaultSliceDomainKey =
  | 'session'
  | 'workspace'
  | 'sync'
  | 'ai-legal'
  | 'ui-feedback'
  | 'submission-share'
  | 'analysis-ledger';

export interface VaultOrchestratorContextPorts {
  readonly workspace: CaseWorkspaceSessionPort;
  readonly sync: SyncAndPreservationContextPort;
  readonly aiLegal: AiAndLegalContextPort;
  readonly submissionShare: SubmissionAndShareContextPort;
  readonly analysisLedger: CaseAnalysisContextPort;
}

export interface VaultOrchestratorRuntimePorts {
  readonly clock?: ClockPort;
  readonly csprng?: CsprngPort;
  readonly initialMode?: OperationMode;
  readonly initialAutoLockMinutes?: number;
  readonly initialFontSize?: FontSizePreset;
  /**
   * Firebase ゲートウェイ解決優先順位:
   * 1. `firebaseGateway` が指定されている場合はそれを最優先で使用する。
   * 2. 未指定で `firebaseSdk` が指定されている場合は `createFirebaseVaultGateway({ sdk: firebaseSdk, clock })` を生成する。
   * 3. 双方未指定の場合は既定ブラウザ実装 `createBrowserFirebaseSdkPort()` を `createFirebaseVaultGateway` でラップする。
   */
  readonly firebaseSdk?: FirebaseSdkPort;
  readonly firebaseGateway?: FirebaseVaultGateway;
  readonly cryptoWorker?: CryptoWorkerClient;
  readonly idbStore?: IndexedDbVaultStore;
  readonly driveClient?: GoogleDriveClient;
  readonly dropboxClient?: DropboxClient;
  readonly r2Client?: R2SigV4Client;
  readonly egovClient?: EgovLawApiClient;
  readonly aiClient?: ByoAiClient;
  readonly ocrAdapter?: BrowserOcrAndPdfInspectAdapter;
  readonly pdfAdapter?: CourtPdfExportAdapter;
  readonly excelAdapter?: PaymentExcelExportAdapter;
  readonly zipAdapter?: MintsZipExportAdapter;
  readonly officeAdapter?: OfficePreviewAdapter;
  readonly offlineShareBuilder?: OfflineShareHtmlBuilder;
  /**
   * 省略時は DOM / React Provider なしでも独立起動・検証可能な
   * 安全な既定ロック状態・空コレクション読取専用フォールバックコンテキストを用いる。
   */
  readonly contextPorts?: Partial<VaultOrchestratorContextPorts>;
}

export interface VaultOrchestratorBundle {
  readonly o01Session: VaultSessionOrchestrator;
  readonly o02Workspace: CaseWorkspaceOrchestrator;
  readonly o03Sync: SyncAndPreservationOrchestrator;
  readonly o04AiLegal: AiAndLegalGuidanceOrchestrator;
  readonly o05UiFeedback: WorkspaceUiFeedbackOrchestrator;
  readonly o06SubmissionShare: SubmissionAndShareOrchestrator;
  readonly o07AnalysisLedger: CaseAnalysisAndLedgerOrchestrator;
  readonly b06Firebase: FirebaseVaultGateway;
  /**
   * React スライスが描画後に最新のリアクティブ状態参照ポートを差し替えるための動的バインド口。
   * 既存オーケストレータインスタンスを再生成せず、指定されたコンテキストポートのみ安全に差し替える。
   */
  readonly bindContextPorts: (partial: Partial<VaultOrchestratorContextPorts>) => void;
  /**
   * ランタイム破棄フック（冪等：複数回呼び出しても例外を投げない）。
   * 呼び出し時に即座に `o01Session.lockVaultImmediately()` を実行して RAM 鍵素材を Zeroize し、
   * 併せて `cryptoWorker.terminateWorker()` を安全に呼び出して Worker を終了する。
   */
  readonly dispose: () => void;
}

export type VaultOrchestratorRuntimeFactory = (
  ports?: VaultOrchestratorRuntimePorts,
) => VaultOrchestratorBundle;
