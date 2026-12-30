/**
 * IF契約 D-32: PwaInstallPolicy
 * 参照IF定義書: docs/interfaces/D32-pwa-install-policy.md
 * 所属抽象層: pure-logic-boundary (domain-config)
 */
import type { Result } from '../common/contracts';

export type PwaPlatformKind = 'android' | 'ios' | 'ipados' | 'desktop' | 'unknown';

export type PwaBrowserKind = 'chromium' | 'safari' | 'firefox' | 'in-app-webview' | 'other';

export interface PwaEnvironmentClassification {
  readonly platform: PwaPlatformKind;
  readonly browser: PwaBrowserKind;
}

export interface PwaEnvironmentSnapshot {
  readonly userAgent: string;
  readonly maxTouchPoints: number;
  readonly isStandalone: boolean;
  readonly hasNativeInstallPrompt: boolean;
}

export type PwaInstallGuidance =
  | {
      readonly status: 'installed';
      readonly platform: PwaPlatformKind;
    }
  | {
      readonly status: 'native-prompt';
      readonly platform: PwaPlatformKind;
      readonly browser: PwaBrowserKind;
      readonly buttonLabel: string;
      readonly guideTitle: string;
      readonly steps: readonly string[];
      readonly note: string;
    }
  | {
      readonly status: 'manual-guide';
      readonly platform: 'android' | 'ios' | 'ipados';
      readonly browser: PwaBrowserKind;
      readonly buttonLabel: string;
      readonly guideTitle: string;
      readonly steps: readonly string[];
      readonly note: string;
    }
  | {
      readonly status: 'unavailable';
      readonly platform: 'desktop' | 'unknown';
      readonly browser: PwaBrowserKind;
    };

export interface PwaInstallPolicy {
  classifyEnvironment(
    userAgent: string,
    maxTouchPoints: number,
  ): Result<PwaEnvironmentClassification>;
  resolveInstallGuidance(snapshot: PwaEnvironmentSnapshot): Result<PwaInstallGuidance>;
}
