/**
 * Phase 4 Green: B-09 OfflineShareHtmlBuilder
 * 参照IF定義書: docs/interfaces/B09-offline-share-html-builder.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { Result } from '../../domain/contracts';
import type {
  OfflineShareHtmlBuilderContract,
  OfflineShareHtmlInput,
} from './offlineShareHtmlBuilder.contract';

function sanitizeHeaderText(raw: string): string {
  return raw.replace(/[<>&"'`]/g, '');
}

function escapeJsonForHtmlScript(rawJson: string): string {
  return rawJson
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/-->/g, '--\\u003e');
}

export const offlineShareHtmlBuilder: OfflineShareHtmlBuilderContract = {
  build(params: OfflineShareHtmlInput): Result<string> {
    if (!params.envelopeJson.trim()) {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '暗号化エンベロープJSONが空です。' },
      };
    }
    try {
      JSON.parse(params.envelopeJson);
    } catch {
      return {
        ok: false,
        error: { code: 'INVALID_INPUT', message: '暗号化エンベロープのJSON構文が不正です。' },
      };
    }

    const safeTitle = sanitizeHeaderText(params.title || '無題共有パッケージ');
    const safeHint = sanitizeHeaderText(params.shareKeyHint);
    const safeJson = escapeJsonForHtmlScript(params.envelopeJson);

    const html = `<!doctype html>
<html lang="ja">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>${safeTitle} — 証拠番 オフライン暗号化共有</title>
<style>body{font-family:sans-serif;background:#F8FAFC;color:#0F172A;max-width:760px;margin:32px auto;padding:20px;line-height:1.6}
.card{background:#fff;border:1px solid #E2E8F0;border-radius:10px;padding:24px}code{background:#F1F5F9;padding:2px 6px;border-radius:4px}</style>
</head>
<body><div class="card">
<h1>証拠番（ShokoBan）オフライン暗号化共有パッケージ</h1>
<p>件名：<strong>${safeTitle}</strong></p>
<p>このファイルは二重カスケードAEAD（AES-256-GCM × XChaCha20-Poly1305）で暗号化されています。証拠番アプリの「共有パッケージ復号」画面へこのファイルと別経路で伝えられた共有鍵（ヒント：<code>${safeHint}</code>）を入力して閲覧してください。</p>
<script id="shokoban-encrypted-envelope" type="application/json">${safeJson}</script>
</div></body></html>`;
    return { ok: true, value: html };
  },
};
