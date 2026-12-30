import type { ClockPort } from '../../domain/common/contracts';

/**
 * ランタイム境界用の現在時刻ポートブリッジ（非 VaultProvider 画面向け）
 */
export const browserRuntimeClockPort: ClockPort = {
  nowEpochMs: () => Date.now(),
  nowIso: () => new Date().toISOString(),
};
