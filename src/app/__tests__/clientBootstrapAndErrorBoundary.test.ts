import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { ClientBootstrapDomPort, FatalRecoveryAction } from '../clientBootstrap.contract';
import {
  ClientErrorBoundary,
  createClientBootstrapBoundary,
  sanitizeFatalErrorCode,
} from '../clientBootstrapAndErrorBoundary';

describe('A-01 ClientBootstrapAndErrorBoundary (Phase 4 Red)', () => {
  it('A01-C01: mounts onto valid rootElementId and renders safe recovery actions on fatal error', () => {
    const mountReactTree = vi.fn();
    const renderMissingRootFallback = vi.fn();
    const domPort: ClientBootstrapDomPort = {
      getElementById: (id: string) => (id === 'root' ? { id: 'root' } : null),
      renderMissingRootFallback,
      mountReactTree,
    };

    const bootstrap = createClientBootstrapBoundary(domPort);
    bootstrap.mount({ rootElementId: 'root', guestShareQueryParam: 'share' });
    expect(mountReactTree).toHaveBeenCalledTimes(1);
    expect(renderMissingRootFallback).toHaveBeenCalledTimes(0);

    const actions: FatalRecoveryAction[] = [];
    const boundary = new ClientErrorBoundary({
      onRecoveryAction: (action) => actions.push(action),
      children: React.createElement('div', null, 'healthy'),
    });
    const derived = ClientErrorBoundary.getDerivedStateFromError(new Error('unexpected crash'));
    expect(derived.hasError).toBe(true);
    boundary.state = derived;

    const html = renderToStaticMarkup(boundary.render() as React.ReactElement);
    expect(html).toContain('再読み込み');
    expect(html).toContain('金庫をロック');
    expect(html).toContain('診断情報');

    boundary.triggerRecoveryAction({ kind: 'lock-and-clear-ram' });
    expect(actions).toEqual([{ kind: 'lock-and-clear-ram' }]);
  });

  it('A01-F01: renders explicit safe fallback without throwing when rootElementId is null', () => {
    const mountReactTree = vi.fn();
    const renderMissingRootFallback = vi.fn();
    const domPort: ClientBootstrapDomPort = {
      getElementById: () => null,
      renderMissingRootFallback,
      mountReactTree,
    };

    const bootstrap = createClientBootstrapBoundary(domPort);
    expect(() =>
      bootstrap.mount({ rootElementId: 'missing-root', guestShareQueryParam: 'share' }),
    ).not.toThrow();
    expect(mountReactTree).toHaveBeenCalledTimes(0);
    expect(renderMissingRootFallback).toHaveBeenCalledTimes(1);
  });

  it('A01-F02: never exposes raw PII, passphrases, or #key= fragments in UI or onFatalCaptured callback', () => {
    const sensitiveError = new Error(
      'Decrypt failed for 山田太郎 passphrase=SuperSecretPass123 url=https://app.example/?share=s1#key=RAW_SECRET_KEY_HEX',
    );
    const capturedCodes: string[] = [];
    const boundary = new ClientErrorBoundary({
      onFatalCaptured: (code) => capturedCodes.push(code),
      onRecoveryAction: () => undefined,
      children: React.createElement('div', null, 'child'),
    });

    const derived = ClientErrorBoundary.getDerivedStateFromError(sensitiveError);
    boundary.state = derived;
    boundary.componentDidCatch(sensitiveError);

    const html = renderToStaticMarkup(boundary.render() as React.ReactElement);
    const sanitized = sanitizeFatalErrorCode(sensitiveError);

    for (const leaked of ['山田太郎', 'SuperSecretPass123', '#key=', 'RAW_SECRET_KEY_HEX']) {
      expect(html).not.toContain(leaked);
      expect(sanitized).not.toContain(leaked);
      for (const code of capturedCodes) {
        expect(code).not.toContain(leaked);
      }
    }
    expect(capturedCodes.length).toBe(1);
    expect(capturedCodes[0]).toMatch(/^FATAL_[A-Z0-9_]+$/);
  });
});
