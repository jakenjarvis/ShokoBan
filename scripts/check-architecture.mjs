import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();

export const UI_FOUNDATION_STAGE1_ALLOWLIST = [
  'src/components/EvidenceWorkspaceView.tsx',
  'src/components/PaymentsLedgerView.tsx',
  'src/components/AiAndLawView.tsx',
  'src/components/OutputAndShareView.tsx',
  'src/components/CrossScopeManagementHub.tsx',
  'src/components/LibrarySettingsGuideView.tsx',
  'src/components/AiConsultantLogViewer.tsx',
  'src/components/LandingPage.tsx',
  'src/components/VaultGateScreen.tsx',
  'src/components/ShareGuestViewer.tsx',
  'src/components/BuiltInUserGuide.tsx',
  'src/components/HelpPage.tsx',
  'src/components/TrashPermanentDeleteModal.tsx',
  'src/components/WorkspaceDeepCopyModal.tsx',
  'src/components/PwaInstallControl.tsx',
  'src/components/pure/EgovCachedLawsPanel.tsx',
  'src/components/ui/MaskedSecretInput.tsx',
];

const UI_FOUNDATION_ALLOWLIST_SET = new Set(UI_FOUNDATION_STAGE1_ALLOWLIST);
const UI_FOUNDATION_EXCLUDED_SET = new Set([
  'src/components/WorkspaceSkeleton.tsx',
  'src/components/ui/SafeMarkdownContent.tsx',
]);

// Helper: strip JS/TS comments while preserving line numbers and http(s):// URLs
function stripTsCommentsPreserveLines(content) {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

function isHiddenFileInputTag(tagText) {
  const hasTypeFile = /\btype\s*=\s*(?:['"]file['"]|\{\s*['"]file['"]\s*\})/.test(tagText);
  const hasHiddenClass =
    /\bclassName\s*=\s*(?:['"][^'"]*\bhidden\b[^'"]*['"]|\{[^}]*\bhidden\b[^}]*\})/.test(tagText);
  return hasTypeFile && hasHiddenClass;
}

function extractJsxOpeningTag(code, startIndex) {
  let braceDepth = 0;
  let quote = null;
  for (let i = startIndex; i < code.length; i += 1) {
    const ch = code[i];
    if (quote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '{') {
      braceDepth += 1;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      continue;
    }
    if (braceDepth === 0 && ch === '>') {
      return code.slice(startIndex, i + 1);
    }
  }
  return code.slice(startIndex);
}

/**
 * v2.5 (REQ-181, REQ-188): [UI/FOUNDATION-ONLY]
 * Inspects a single UI source file for raw interactive/overlay JSX primitives
 * forbidden outside src/components/primitives/.
 */
export function checkUiFoundationOnlyContent(relativePath, content) {
  const normalizedPath = relativePath.replaceAll('\\', '/');
  if (
    normalizedPath.startsWith('src/components/primitives/') ||
    normalizedPath.includes('/__tests__/') ||
    normalizedPath.endsWith('.contract.ts') ||
    UI_FOUNDATION_ALLOWLIST_SET.has(normalizedPath) ||
    UI_FOUNDATION_EXCLUDED_SET.has(normalizedPath)
  ) {
    return [];
  }

  const found = [];
  const codeOnly = stripTsCommentsPreserveLines(content);

  // 1. Raw <button
  for (const m of codeOnly.matchAll(/<button\b/g)) {
    const lineNo = codeOnly.slice(0, m.index ?? 0).split('\n').length;
    found.push(
      `[UI/FOUNDATION-ONLY] ${normalizedPath}:${lineNo}: raw <button> is forbidden — use UiButton / UiIconButton`,
    );
  }

  // 2. Raw <input (except hidden file picker <input type="file" className="hidden" ...>)
  for (const m of codeOnly.matchAll(/<input\b/g)) {
    const tagText = extractJsxOpeningTag(codeOnly, m.index ?? 0);
    if (isHiddenFileInputTag(tagText)) continue;
    const lineNo = codeOnly.slice(0, m.index ?? 0).split('\n').length;
    found.push(
      `[UI/FOUNDATION-ONLY] ${normalizedPath}:${lineNo}: raw <input> is forbidden — use UiTextField / UiToggle`,
    );
  }

  // 3. Raw <select
  for (const m of codeOnly.matchAll(/<select\b/g)) {
    const lineNo = codeOnly.slice(0, m.index ?? 0).split('\n').length;
    found.push(
      `[UI/FOUNDATION-ONLY] ${normalizedPath}:${lineNo}: raw <select> is forbidden — use UiSelect`,
    );
  }

  // 4. Raw <textarea
  for (const m of codeOnly.matchAll(/<textarea\b/g)) {
    const lineNo = codeOnly.slice(0, m.index ?? 0).split('\n').length;
    found.push(
      `[UI/FOUNDATION-ONLY] ${normalizedPath}:${lineNo}: raw <textarea> is forbidden — use UiTextArea`,
    );
  }

  // 5. Hand-written role="dialog"
  for (const m of codeOnly.matchAll(
    /(?<!\[)\brole\s*=\s*(?:['"]dialog['"]|\{\s*['"]dialog['"]\s*\})/g,
  )) {
    const lineNo = codeOnly.slice(0, m.index ?? 0).split('\n').length;
    found.push(
      `[UI/FOUNDATION-ONLY] ${normalizedPath}:${lineNo}: raw role="dialog" is forbidden — use UiModalDialog / UiDrawerPanel / UiPopoverPanel`,
    );
  }

  // 6. Hand-written role="tablist"
  for (const m of codeOnly.matchAll(
    /(?<!\[)\brole\s*=\s*(?:['"]tablist['"]|\{\s*['"]tablist['"]\s*\})/g,
  )) {
    const lineNo = codeOnly.slice(0, m.index ?? 0).split('\n').length;
    found.push(
      `[UI/FOUNDATION-ONLY] ${normalizedPath}:${lineNo}: raw role="tablist" is forbidden — use UiSegmentedTabs / UiSheetTabBar`,
    );
  }

  // 7. Hand-written top-full dropdown positioning
  for (const m of codeOnly.matchAll(/(?<![A-Za-z0-9_-])top-full(?![A-Za-z0-9_-])/g)) {
    const lineNo = codeOnly.slice(0, m.index ?? 0).split('\n').length;
    found.push(
      `[UI/FOUNDATION-ONLY] ${normalizedPath}:${lineNo}: hand-written top-full dropdown is forbidden — use UiDropdownMenu / UiPopoverPanel`,
    );
  }

  return found;
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(fullPath, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(fullPath);
    }
  }
  return out;
}

function rel(p) {
  return path.relative(ROOT, p).replaceAll('\\', '/');
}

function isConstantAllowlistedFile(relative) {
  return (
    relative.endsWith('.contract.ts') ||
    relative.endsWith('.constants.ts') ||
    relative.endsWith('.catalog.ts')
  );
}

export function runArchitectureCheck() {
  const violations = [];

  // 1. Pure domain & domain service layer boundary check (zero upward imports, zero external I/O)
  const pureDirs = [path.join(ROOT, 'src/domain'), path.join(ROOT, 'src/store/services')];
  const forbiddenPureImportRe =
    /from\s+['"][^'"]*(?:adapters|components|hooks|firebase\/|vaultStore)[^'"]*['"]/g;
  const forbiddenPureApiRe =
    /\b(?:Date\.now\s*\(|new\s+Date\s*\(\s*\)|Math\.random\s*\(|crypto\.getRandomValues\s*\(|fetch\s*\(|indexedDB\b|localStorage\b|sessionStorage\b|window\.|document\.)/g;

  for (const dir of pureDirs) {
    for (const file of walk(dir)) {
      const relative = rel(file);
      if (relative.includes('/__tests__/')) continue;
      const content = fs.readFileSync(file, 'utf8');
      const stripped = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

      for (const match of stripped.matchAll(forbiddenPureImportRe)) {
        violations.push(`[LAYER] ${relative}: forbidden upward/external import (${match[0]})`);
      }
      for (const match of stripped.matchAll(forbiddenPureApiRe)) {
        violations.push(
          `[PURITY] ${relative}: forbidden implicit I/O or non-deterministic API (${match[0]})`,
        );
      }
    }
  }

  // 2. Boundary adapter layer must not import upper layers (orchestrator / UI)
  for (const file of walk(path.join(ROOT, 'src/adapters'))) {
    const relative = rel(file);
    if (relative.includes('/__tests__/')) continue;
    const content = fs.readFileSync(file, 'utf8');
    const stripped = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    const forbiddenAdapterImportRe =
      /from\s+['"][^'"]*(?:components|hooks|vaultStore)[^'"]*['"]/g;
    for (const match of stripped.matchAll(forbiddenAdapterImportRe)) {
      violations.push(
        `[LAYER] ${relative}: boundary adapter must not import upper layer (${match[0]})`,
      );
    }
  }

  // 3. Prohibited browser APIs & zero-pill UI guard across all src/
  const prohibitedBrowserApiRe = /\bwindow\.(?:alert|confirm|open)\s*\(|dangerouslySetInnerHTML/g;
  const prohibitedZeroPillRe = /\b(?:rounded-full|border-l-4)\b/g;
  for (const file of walk(path.join(ROOT, 'src'))) {
    const relative = rel(file);
    if (relative.includes('/__tests__/')) continue;
    const content = fs.readFileSync(file, 'utf8');
    const stripped = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const match of stripped.matchAll(prohibitedBrowserApiRe)) {
      violations.push(`[SECURITY/UX] ${relative}: prohibited browser API (${match[0]})`);
    }
    for (const match of stripped.matchAll(prohibitedZeroPillRe)) {
      violations.push(
        `[UX/ZERO-PILL] ${relative}: prohibited pill or thick-accent utility (${match[0]})`,
      );
    }
  }

  // 4. Wave 8 (REQ-086): Zero legacy monolith files directly under src/domain or src/adapters (contracts.ts only)
  for (const dirRel of ['src/domain', 'src/adapters']) {
    const dirAbs = path.join(ROOT, dirRel);
    if (!fs.existsSync(dirAbs)) continue;
    for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
      if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && entry.name !== 'contracts.ts') {
        violations.push(
          `[LEGACY/FILE] ${dirRel}/${entry.name}: retired top-level monolith file must not exist (only contracts.ts is allowed)`,
        );
      }
    }
  }

  // 5. Wave 8 (REQ-086): Zero imports of the 17 retired legacy modules in non-test src/
  const retiredLegacyModules = [
    'domain/canvasDiff',
    'domain/cryptoPrimitives',
    'domain/egovAndGuide',
    'domain/evidenceIntegrity',
    'domain/factGraph',
    'domain/financialLedger',
    'domain/keyHierarchy',
    'domain/multiChatDiff',
    'domain/outputFormatting',
    'domain/pseudonymEngine',
    'domain/routerAndSync',
    'domain/timelineDuration',
    'domain/unifiedId',
    'adapters/firebaseAdapter',
    'adapters/egovAiExportAdapter',
    'adapters/cloudStorageAdapter',
    'adapters/cryptoClient',
  ];
  const retiredLegacyImportRe = new RegExp(
    `from\\s+['"][^'"]*(?:${retiredLegacyModules.join('|')})(?:\\.ts)?['"]`,
    'g',
  );
  for (const file of walk(path.join(ROOT, 'src'))) {
    const relative = rel(file);
    if (relative.includes('/__tests__/')) continue;
    const content = fs.readFileSync(file, 'utf8');
    const stripped = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    for (const match of stripped.matchAll(retiredLegacyImportRe)) {
      violations.push(`[LEGACY/IMPORT] ${relative}: retired legacy module import (${match[0]})`);
    }
  }

  // 6. Wave 8 (REQ-086): Thin src/store/vaultStore.tsx (<500 lines), live VaultOrchestratorRuntime & >=7 domain slices
  const vaultStorePath = path.join(ROOT, 'src/store/vaultStore.tsx');
  if (!fs.existsSync(vaultStorePath)) {
    violations.push('[ORCHESTRATOR/STORE] src/store/vaultStore.tsx is missing');
  } else {
    const storeContent = fs.readFileSync(vaultStorePath, 'utf8');
    const lineCount = storeContent.split('\n').length;
    if (lineCount >= 500) {
      violations.push(
        `[ORCHESTRATOR/STORE] src/store/vaultStore.tsx has ${lineCount} lines (must be < 500 lines)`,
      );
    }
    if (!storeContent.includes('createVaultOrchestratorRuntime')) {
      violations.push(
        '[ORCHESTRATOR/STORE] src/store/vaultStore.tsx must wire createVaultOrchestratorRuntime',
      );
    }
  }

  const slicesDir = path.join(ROOT, 'src/store/slices');
  const sliceFiles = fs.existsSync(slicesDir)
    ? fs
        .readdirSync(slicesDir)
        .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts') && !f.endsWith('.test.tsx'))
    : [];
  if (sliceFiles.length < 7) {
    violations.push(
      `[ORCHESTRATOR/STORE] src/store/slices/ must contain at least 7 domain slice files (found ${sliceFiles.length})`,
    );
  }

  // 7. v1.6/v1.9 (REQ-117, REQ-156): Zero internal specification IDs or engineering jargon exposed in UI copy
  const FORBIDDEN_UI_COPY_REGEX =
    /\bREQ-\d+\b|\b[DOBAU]-\d{2}\b|\bPhase\s*\d+\b|\bSSOT\b|\bRev\.\d+\b|本体/;
  const uiCopyTargets = [
    ...walk(path.join(ROOT, 'src/components')).filter(
      (f) => !rel(f).includes('/__tests__/') && !f.endsWith('.contract.ts'),
    ),
    path.join(ROOT, 'src/domain/ai/shokobanHelpKnowledgeBase.ts'),
  ];
  for (const file of uiCopyTargets) {
    if (!fs.existsSync(file)) continue;
    const relative = rel(file);
    const content = fs.readFileSync(file, 'utf8');
    const codeOnly = content
      .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
      .replace(/(^|[^:])\/\/.*$/gm, '$1');
    const lines = codeOnly.split('\n');
    lines.forEach((line, idx) => {
      if (/^\s*(import|export)\s/.test(line)) return;
      const literals = line.match(/'[^']*'|"[^"]*"|`[^`]*`|>[^<>{]+</g) ?? [];
      for (const lit of literals) {
        if (FORBIDDEN_UI_COPY_REGEX.test(lit)) {
          violations.push(
            `[UX/INTERNAL-ID] ${relative}:${idx + 1}: forbidden internal ID or term in UI copy (${lit.trim().slice(0, 80)})`,
          );
        }
      }
    });
  }

  // 8. v1.9 (REQ-155): [HARDCODE/Z-INDEX], [HARDCODE/COLOR], [HARDCODE/ENUM-CAST], [THEME/DARK-LOCKED] in src/components/**
  const rawTailwindZIndexRe =
    /(?<![A-Za-z0-9_-])z-(?:\[[^\]]+\]|10|20|30|40|50|60|70|80|90|100)\b/g;
  const rawInlineZIndexRe = /\bzIndex\s*:\s*(?:[2-9]|\d{2,})\b/g;
  const zIndexArithmeticRe = /\bWORKSPACE_LAYER_Z_INDEX\.[A-Za-z0-9_]+\s*[+-]\s*\d+/g;
  const hexColor6or8Re = /(?<![A-Za-z0-9_-])#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![A-Za-z0-9_-])/g;
  const hexColor3InColorCtxRe =
    /(?:\[|fill=|stroke=|color:\s*|background:\s*|borderColor:\s*|['"])#(?:[0-9a-fA-F]{3})(?![A-Za-z0-9_-])/g;
  const rgbaColorRe = /\brgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+/g;
  const unvalidatedTargetCastRe = /\btarget\.value\s+as\s+[A-Za-z0-9_|<>\s'"]+/g;
  const doubleUnknownCastRe = /\bas\s+unknown\s+as\b/g;
  const darkLockedSurfaceRe =
    /(?<![:\w-])bg-(?:slate|gray|zinc|neutral)-(?:900|950)(?:\/(?:8\d|9\d|100))?(?![/\w-])/;

  for (const file of walk(path.join(ROOT, 'src/components'))) {
    const relative = rel(file);
    if (relative.includes('/__tests__/')) continue;
    const content = fs.readFileSync(file, 'utf8');
    const codeOnly = stripTsCommentsPreserveLines(content);
    const lines = codeOnly.split('\n');

    const uiAdapterImportRe = /from\s+['"][^'"]*(?:\/adapters\/|^adapters\/)[^'"]*['"]/g;
    for (const match of codeOnly.matchAll(uiAdapterImportRe)) {
      violations.push(
        `[UI/ADAPTER-IMPORT] ${relative}: UI component must not directly import adapters/* (${match[0]})`,
      );
    }

    if (isConstantAllowlistedFile(relative)) continue;

    lines.forEach((line, idx) => {
      const lineNo = idx + 1;
      if (/^\s*import\s/.test(line)) return;

      for (const m of line.matchAll(rawTailwindZIndexRe)) {
        violations.push(
          `[HARDCODE/Z-INDEX] ${relative}:${lineNo}: raw Tailwind z-index (${m[0]}) — use WORKSPACE_LAYER_Z_INDEX`,
        );
      }
      for (const m of line.matchAll(rawInlineZIndexRe)) {
        violations.push(
          `[HARDCODE/Z-INDEX] ${relative}:${lineNo}: raw numeric zIndex (${m[0]}) — use WORKSPACE_LAYER_Z_INDEX`,
        );
      }
      for (const m of line.matchAll(zIndexArithmeticRe)) {
        violations.push(
          `[HARDCODE/Z-INDEX] ${relative}:${lineNo}: arithmetic on WORKSPACE_LAYER_Z_INDEX (${m[0]}) is forbidden`,
        );
      }

      for (const m of line.matchAll(hexColor6or8Re)) {
        violations.push(
          `[HARDCODE/COLOR] ${relative}:${lineNo}: raw hex color (${m[0]}) — use @theme or semantic theme tokens`,
        );
      }
      for (const m of line.matchAll(hexColor3InColorCtxRe)) {
        violations.push(
          `[HARDCODE/COLOR] ${relative}:${lineNo}: raw short hex color (${m[0]}) — use @theme or semantic theme tokens`,
        );
      }
      for (const m of line.matchAll(rgbaColorRe)) {
        violations.push(
          `[HARDCODE/COLOR] ${relative}:${lineNo}: raw rgb/rgba color (${m[0]}) — use @theme or semantic theme tokens`,
        );
      }

      for (const m of line.matchAll(unvalidatedTargetCastRe)) {
        violations.push(
          `[HARDCODE/ENUM-CAST] ${relative}:${lineNo}: unvalidated target.value cast (${m[0].trim()}) — use domain parser/type guard`,
        );
      }
      for (const m of line.matchAll(doubleUnknownCastRe)) {
        violations.push(
          `[HARDCODE/ENUM-CAST] ${relative}:${lineNo}: unsafe double cast (${m[0]}) in UI component`,
        );
      }

      const darkMatch = line.match(darkLockedSurfaceRe);
      if (darkMatch && !/\bdark:bg-/.test(line)) {
        violations.push(
          `[THEME/DARK-LOCKED] ${relative}:${lineNo}: dark-only opaque surface without light/dark theme pairing (${darkMatch[0]})`,
        );
      }
    });
  }

  // 9. v1.9 (REQ-155): [HARDCODE/CRYPTO] & [SAFETY/EMPTY-CATCH] across all non-test src/
  const hardcodedBlockSizePropRe =
    /\bblockSize\s*(?:(?:[:=]|\?\?)\s*\d+|(?:>=|<=|>|<)\s*(?:[2-9]|\d{2,}))\b/g;
  const hardcodedBlockSizeArgRe = /\bencryptCascade[A-Za-z0-9_]*\([^;{}]*,\s*\d+\s*\)/g;
  const duplicateBlockSizeConstRe = /\bconst\s+[A-Z0-9_]*BLOCK_SIZE[A-Z0-9_]*\s*=\s*\d+/g;
  const emptyCatchRe = /\bcatch\s*(?:\([^)]*\))?\s*\{\s*\}/g;

  for (const file of walk(path.join(ROOT, 'src'))) {
    const relative = rel(file);
    if (relative.includes('/__tests__/')) continue;
    const content = fs.readFileSync(file, 'utf8');
    const codeOnly = stripTsCommentsPreserveLines(content);

    if (!isConstantAllowlistedFile(relative)) {
      const lines = codeOnly.split('\n');
      lines.forEach((line, idx) => {
        const lineNo = idx + 1;
        for (const m of line.matchAll(hardcodedBlockSizePropRe)) {
          violations.push(
            `[HARDCODE/CRYPTO] ${relative}:${lineNo}: raw numeric blockSize (${m[0]}) — import SSOT constant from cascadeAeadCipher.contract`,
          );
        }
        for (const m of line.matchAll(hardcodedBlockSizeArgRe)) {
          violations.push(
            `[HARDCODE/CRYPTO] ${relative}:${lineNo}: raw numeric blockSize argument (${m[0].slice(0, 80)}) — import SSOT constant`,
          );
        }
        for (const m of line.matchAll(duplicateBlockSizeConstRe)) {
          violations.push(
            `[HARDCODE/CRYPTO] ${relative}:${lineNo}: duplicate local BLOCK_SIZE numeric constant (${m[0]}) — import SSOT constant`,
          );
        }
      });
    }

    if (!relative.endsWith('.contract.ts')) {
      for (const m of codeOnly.matchAll(emptyCatchRe)) {
        const lineNo = codeOnly.slice(0, m.index ?? 0).split('\n').length;
        violations.push(
          `[SAFETY/EMPTY-CATCH] ${relative}:${lineNo}: empty catch block (${m[0]}) swallows errors silently`,
        );
      }
    }
  }

  // 10. v1.9 (REQ-155): [CSS/UNLAYERED] Top-level utility classes in src/index.css must reside inside @layer
  const indexCssPath = path.join(ROOT, 'src/index.css');
  if (fs.existsSync(indexCssPath)) {
    const cssRaw = fs.readFileSync(indexCssPath, 'utf8');
    const cssNoComments = cssRaw.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '));
    let braceDepth = 0;
    let selectorBuffer = '';
    let selectorStartLine = 1;
    let currentLine = 1;
    for (let i = 0; i < cssNoComments.length; i += 1) {
      const ch = cssNoComments[i];
      if (ch === '\n') {
        currentLine += 1;
      }
      if (ch === '{') {
        if (braceDepth === 0) {
          const header = selectorBuffer.trim();
          if (header.length > 0 && !header.startsWith('@')) {
            const selectors = header.split(',').map((s) => s.trim());
            for (const sel of selectors) {
              if (/^\.[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(sel)) {
                violations.push(
                  `[CSS/UNLAYERED] src/index.css:${selectorStartLine}: unlayered utility class "${sel}" must be placed inside @layer utilities`,
                );
              }
            }
          }
        }
        braceDepth += 1;
        selectorBuffer = '';
      } else if (ch === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        selectorBuffer = '';
        selectorStartLine = currentLine;
      } else if (braceDepth === 0) {
        if (ch === ';') {
          selectorBuffer = '';
          selectorStartLine = currentLine;
        } else {
          if (selectorBuffer.trim().length === 0 && !/\s/.test(ch)) {
            selectorStartLine = currentLine;
          }
          selectorBuffer += ch;
        }
      }
    }
  }

  // 11. v1.9/v2.5 (REQ-156, REQ-181): [UI/PURE-COMPONENT] Strict purity & paired *.contract.ts guard for src/components/pure/** & src/components/primitives/**
  const pureUiDirs = [
    path.join(ROOT, 'src/components/pure'),
    path.join(ROOT, 'src/components/primitives'),
  ];
  const forbiddenPureUiImportRe =
    /from\s+['"][^'"]*(?:\/store\/|^store\/|\/adapters\/|^adapters\/|\/orchestrators\/|^orchestrators\/|\/hooks\/|^hooks\/|firebase\/|vaultStore)[^'"]*['"]/g;
  const forbiddenPureUiApiRe =
    /\b(?:Date\.now\s*\(|new\s+Date\s*\(\s*\)|Math\.random\s*\(|crypto\.getRandomValues\s*\(|fetch\s*\(|indexedDB\b|localStorage\b|sessionStorage\b|window\.|document\.)/g;

  for (const pureUiDir of pureUiDirs) {
    if (!fs.existsSync(pureUiDir)) continue;
    const pureUiFiles = walk(pureUiDir);
    const contractStems = new Set(
      pureUiFiles
        .filter((f) => f.endsWith('.contract.ts'))
        .map((f) => path.basename(f, '.contract.ts').toLowerCase()),
    );

    for (const file of pureUiFiles) {
      const relative = rel(file);
      if (relative.includes('/__tests__/')) continue;
      const content = fs.readFileSync(file, 'utf8');
      const codeOnly = stripTsCommentsPreserveLines(content);

      for (const m of codeOnly.matchAll(forbiddenPureUiImportRe)) {
        violations.push(
          `[UI/PURE-COMPONENT] ${relative}: pure UI component must not import store/adapters/orchestrators/hooks (${m[0]})`,
        );
      }
      for (const m of codeOnly.matchAll(forbiddenPureUiApiRe)) {
        violations.push(
          `[UI/PURE-COMPONENT] ${relative}: pure UI component must not call implicit time/random/I/O/DOM APIs (${m[0]})`,
        );
      }

      if (file.endsWith('.tsx')) {
        const stem = path.basename(file, '.tsx').toLowerCase();
        if (stem !== 'index' && !contractStems.has(stem)) {
          violations.push(
            `[UI/PURE-COMPONENT] ${relative}: missing co-located *.contract.ts file for pure UI component`,
          );
        }
      }
    }
  }

  // 12. v2.5 (REQ-181, REQ-188): [UI/FOUNDATION-ONLY] Enforce foundational primitives across src/components/** and src/App.tsx
  const foundationTargets = [
    path.join(ROOT, 'src/App.tsx'),
    ...walk(path.join(ROOT, 'src/components')),
  ];
  for (const file of foundationTargets) {
    if (!fs.existsSync(file)) continue;
    const relative = rel(file);
    const content = fs.readFileSync(file, 'utf8');
    const found = checkUiFoundationOnlyContent(relative, content);
    violations.push(...found);
  }

  return violations;
}

const isCliEntry =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  typeof process.argv[1] === 'string' &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCliEntry) {
  const violations = runArchitectureCheck();
  if (violations.length > 0) {
    console.error('Architecture guard violations detected:');
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.log('Architecture guard passed (0 violations).');
}
