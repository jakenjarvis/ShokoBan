/**
 * IF契約: A-01 ClientBootstrapAndErrorBoundary
 * 参照IF定義書: docs/interfaces/A01-client-bootstrap-error-boundary.md
 * 所属抽象層: survival-arbiter (client-bootstrap)
 */

import type { ReactNode } from 'react';

export interface ClientBootstrapConfig {
  readonly rootElementId: string;
  readonly guestShareQueryParam: string; // default: "share"
}

export interface FatalRecoveryAction {
  readonly kind: 'reload-safe' | 'lock-and-clear-ram' | 'export-diagnostics-redacted';
}

export interface ClientErrorBoundaryProps {
  readonly children?: ReactNode;
  readonly onFatalCaptured?: (sanitizedErrorCode: string) => void;
  readonly onRecoveryAction: (action: FatalRecoveryAction) => void;
}

export interface ClientBootstrapTargetElement {
  readonly id?: string;
}

export interface ClientBootstrapDomPort {
  getElementById(id: string): ClientBootstrapTargetElement | null;
  renderMissingRootFallback(message: string): void;
  mountReactTree(target: ClientBootstrapTargetElement, config: ClientBootstrapConfig): void;
}

export interface ClientBootstrapBoundary {
  mount(config: ClientBootstrapConfig): void;
}
