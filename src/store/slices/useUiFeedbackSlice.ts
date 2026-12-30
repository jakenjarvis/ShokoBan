/**
 * Vault Store Slice 1: UI Feedback & Live Pseudonym 5 Leak Guards (O-05 synced)
 * 所属抽象層: orchestrator (store/slices)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PseudonymRule } from '../../domain/contracts';
import { pseudonymMappingEngine } from '../../domain/privacy/pseudonymMappingEngine';
import type { ResidualPiiWarning } from '../../domain/privacy/pseudonymMappingEngine.contract';
import type { BackgroundTaskProgress, CaseRecord, GlobalVaultPayload } from '../contracts';
import type { VaultOrchestratorBundle } from '../runtime/vaultOrchestratorRuntime.contract';
import { progressMaskingPolicy } from '../services/progressMaskingPolicy';
import {
  applyPseudonymsCanonical,
  type ConfirmDialogRequest,
  mergePseudonymRulesCanonical,
  type NoticeBannerState,
} from './vaultStoreTypes';

export interface UiFeedbackSliceDeps {
  readonly runtime: VaultOrchestratorBundle;
  readonly globalData: GlobalVaultPayload;
  readonly activeCase: CaseRecord | null;
}

export interface UiFeedbackSliceResult {
  readonly livePseudonymMode: boolean;
  readonly setLivePseudonymMode: (on: boolean) => void;
  readonly mergedPseudonymRules: readonly PseudonymRule[];
  readonly residualPiiWarnings: readonly ResidualPiiWarning[];
  readonly maskText: (raw: string) => string;
  readonly tasks: readonly (BackgroundTaskProgress & { readonly displayLabel: string })[];
  readonly runTrackedTask: <T>(
    rawLabel: string,
    work: (setPct: (pct: number, current?: number, total?: number) => void) => Promise<T>,
  ) => Promise<T>;
  readonly noticeBanner: NoticeBannerState | null;
  readonly setNoticeBanner: React.Dispatch<React.SetStateAction<NoticeBannerState | null>>;
  readonly clearNoticeBanner: () => void;
  readonly confirmDialog: ConfirmDialogRequest | null;
  readonly requestConfirmation: (req: ConfirmDialogRequest) => void;
  readonly closeConfirmDialog: () => void;
}

export function useUiFeedbackSlice(deps: UiFeedbackSliceDeps): UiFeedbackSliceResult {
  const { runtime, globalData, activeCase } = deps;

  const [livePseudonymMode, setLivePseudonymModeState] = useState(false);
  const [rawTasks, setRawTasks] = useState<readonly BackgroundTaskProgress[]>([]);
  const [noticeBanner, setNoticeBanner] = useState<NoticeBannerState | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<ConfirmDialogRequest | null>(null);

  const setLivePseudonymMode = useCallback(
    (on: boolean) => {
      setLivePseudonymModeState(on);
      runtime.o05UiFeedback.setNameDisplayMode(on ? 'pseudonym' : 'real-name');
    },
    [runtime],
  );

  // Merge global + active case pseudonym rules & actor name mappings (case side & actorOverrides take precedence)
  const mergedPseudonymRules = useMemo<readonly PseudonymRule[]>(() => {
    const actorOverrides = activeCase?.actorOverrides ?? {};
    const globalFromActors: PseudonymRule[] = [];
    const overrideFromActors: PseudonymRule[] = [];

    for (const a of globalData.actors) {
      if (a.softDeleted || !a.realName.trim()) continue;
      const category = a.kind === 'person' ? 'person' : 'org';
      if (a.aliasName.trim()) {
        globalFromActors.push({
          id: `actor_g_${a.id}`,
          realValue: a.realName,
          aliasValue: a.aliasName,
          scope: 'global',
          category,
        });
      }
      const ov = actorOverrides[a.id];
      if (ov) {
        const resolved = pseudonymMappingEngine.resolveActorCaseOverride({
          actorId: a.id,
          realName: a.realName,
          globalAliasName: a.aliasName,
          globalRoleLabel: a.roleLabel,
          caseAliasNameOverride: ov.aliasNameOverride,
          caseRoleLabelOverride: ov.roleLabelOverride,
        });
        if (resolved.ok && resolved.value.hasAliasOverride && resolved.value.effectiveAliasName) {
          overrideFromActors.push({
            id: `actor_ov_${a.id}`,
            realValue: a.realName,
            aliasValue: resolved.value.effectiveAliasName,
            scope: 'case',
            category,
          });
        }
      }
    }

    const caseFromActors: PseudonymRule[] = (activeCase?.actors ?? [])
      .filter((a) => !a.softDeleted && a.realName.trim() && a.aliasName.trim())
      .map((a) => ({
        id: `actor_c_${a.id}`,
        realValue: a.realName,
        aliasValue: a.aliasName,
        scope: 'case',
        category: a.kind === 'person' ? 'person' : 'org',
      }));
    return mergePseudonymRulesCanonical(
      [...globalFromActors, ...globalData.pseudonymRules],
      [...overrideFromActors, ...caseFromActors, ...(activeCase?.pseudonymRules ?? [])],
    );
  }, [globalData.actors, globalData.pseudonymRules, activeCase]);

  const maskText = useCallback(
    (raw: string): string => {
      if (!livePseudonymMode || !raw) return raw;
      return applyPseudonymsCanonical(raw, mergedPseudonymRules).outputText;
    },
    [livePseudonymMode, mergedPseudonymRules],
  );

  // Guard #5 of Live Pseudonym Mode: Scan masked active case text for residual unmasked PII
  const residualPiiWarnings = useMemo<readonly ResidualPiiWarning[]>(() => {
    if (!livePseudonymMode || !activeCase) return [];
    const corpusParts: string[] = [
      maskText(activeCase.title),
      maskText(activeCase.summary),
      ...activeCase.evidences
        .filter((e) => !e.softDeleted)
        .slice(0, 30)
        .flatMap((e) => [maskText(e.title), maskText(e.ocrText.slice(0, 400))]),
      ...activeCase.documents
        .filter((d) => !d.softDeleted)
        .slice(0, 15)
        .map((d) => maskText(d.content.slice(0, 500))),
      ...activeCase.timelineEvents
        .filter((e) => !e.softDeleted)
        .slice(0, 30)
        .flatMap((e) => [maskText(e.title), maskText(e.description)]),
      ...activeCase.messages.slice(0, 30).map((m) => maskText(m.body)),
    ];
    return pseudonymMappingEngine.detectResidualPii(corpusParts.join('\n')).slice(0, 12);
  }, [livePseudonymMode, activeCase, maskText]);

  const tasks = useMemo(
    () =>
      rawTasks.map((t) => ({
        ...t,
        displayLabel: progressMaskingPolicy.sanitizeTaskLabel(
          t,
          livePseudonymMode,
          mergedPseudonymRules,
        ),
      })),
    [rawTasks, livePseudonymMode, mergedPseudonymRules],
  );

  // Guard #1 of Live Pseudonym Mode: Neutral browser tab title
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = livePseudonymMode
      ? '証拠番 — ワークスペース'
      : '証拠番（ShokoBan）— 証拠保全・整理';
  }, [livePseudonymMode]);

  const prevDarkModeRef = useRef<boolean | null>(null);
  const themeTransitionTimerRef = useRef<number | null>(null);

  // Apply 3-stage root font size & smooth dark/light theme transition (~4.8s fade)
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    const px =
      globalData.fontSize === 'sm' ? '14px' : globalData.fontSize === 'lg' ? '19px' : '16px';
    root.style.setProperty('--app-font-size', px);
    if (prevDarkModeRef.current !== null && prevDarkModeRef.current !== globalData.darkMode) {
      root.classList.add('theme-transitioning');
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current);
      }
      themeTransitionTimerRef.current = window.setTimeout(() => {
        root.classList.remove('theme-transitioning');
        themeTransitionTimerRef.current = null;
      }, 5100);
    }
    prevDarkModeRef.current = globalData.darkMode;
    root.classList.toggle('dark', globalData.darkMode);
  }, [globalData.fontSize, globalData.darkMode]);

  useEffect(() => {
    return () => {
      if (themeTransitionTimerRef.current !== null) {
        window.clearTimeout(themeTransitionTimerRef.current);
      }
    };
  }, []);

  const runTrackedTask = useCallback(
    async <T>(
      rawLabel: string,
      work: (setPct: (pct: number, current?: number, total?: number) => void) => Promise<T>,
    ): Promise<T> => {
      const id = `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setRawTasks((prev) => [...prev, { id, rawLabel, percent: 12, status: 'running' }]);
      const updatePct = (percent: number, currentCount?: number, totalCount?: number) => {
        setRawTasks((prev) =>
          prev.map((t) =>
            t.id === id
              ? {
                  ...t,
                  percent: Math.min(100, Math.max(0, Math.round(percent))),
                  currentCount,
                  totalCount,
                }
              : t,
          ),
        );
      };
      try {
        const result = await work(updatePct);
        setRawTasks((prev) =>
          prev.map((t) => (t.id === id ? { ...t, percent: 100, status: 'done' } : t)),
        );
        setTimeout(() => {
          setRawTasks((prev) => prev.filter((t) => t.id !== id));
        }, 2200);
        return result;
      } catch (err) {
        const errDetail = err instanceof Error ? err.message : '処理エラー';
        setRawTasks((prev) =>
          prev.map((t) => (t.id === id ? { ...t, status: 'error', errorDetail: errDetail } : t)),
        );
        setTimeout(() => {
          setRawTasks((prev) => prev.filter((t) => t.id !== id));
        }, 4500);
        throw err;
      }
    },
    [],
  );

  const clearNoticeBanner = useCallback(() => setNoticeBanner(null), []);
  const requestConfirmation = useCallback((req: ConfirmDialogRequest) => setConfirmDialog(req), []);
  const closeConfirmDialog = useCallback(() => setConfirmDialog(null), []);

  return {
    livePseudonymMode,
    setLivePseudonymMode,
    mergedPseudonymRules,
    residualPiiWarnings,
    maskText,
    tasks,
    runTrackedTask,
    noticeBanner,
    setNoticeBanner,
    clearNoticeBanner,
    confirmDialog,
    requestConfirmation,
    closeConfirmDialog,
  };
}
