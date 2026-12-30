/**
 * 実装 B-14: OfflineShareHtmlBuilder
 * 参照IF定義書: docs/interfaces/B14-offline-share-html-builder.md
 * 所属抽象層: pure-logic-boundary (adapters-export)
 */
import JSZip from 'jszip';
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import type {
  B14OfflineShareHtmlInput,
  OfflineShareHtmlBuilder,
  OfflineShareZipOutput,
} from './offlineShareHtmlBuilder.contract';

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err<T>(code: DomainErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } };
}

function isValidIsoTimestamp(iso: string): boolean {
  if (typeof iso !== 'string' || !ISO_TIMESTAMP_RE.test(iso)) {
    return false;
  }
  return !Number.isNaN(Date.parse(iso));
}

function escapeHtmlText(raw: string): string {
  return raw
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function serializeSafeInlineJson(payload: unknown): string {
  return JSON.stringify(payload)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

function validateInput(input: B14OfflineShareHtmlInput): Result<{ readonly cleanTitle: string }> {
  const cleanTitle = typeof input.shareTitle === 'string' ? input.shareTitle.trim() : '';
  if (cleanTitle.length === 0) {
    return err('INVALID_INPUT', 'shareTitle は空文字にできません。');
  }
  if (!isValidIsoTimestamp(input.exportedAtIso)) {
    return err('INVALID_INPUT', 'exportedAtIso は有効な ISO 8601 日時である必要があります。');
  }
  if (input.permission !== 'view-only' && input.permission !== 'download-allowed') {
    return err('INVALID_INPUT', '未対応の閲覧権限モード（permission）です。');
  }
  if (
    !input.envelope ||
    typeof input.envelope.ciphertextBase64 !== 'string' ||
    input.envelope.ciphertextBase64.trim().length === 0
  ) {
    return err('INVALID_INPUT', '暗号化エンベロープの ciphertextBase64 が空です。');
  }
  return ok({ cleanTitle });
}

function buildStandaloneDecryptorScript(): string {
  // Pure JS zero-dependency Cascade AEAD (XChaCha20-Poly1305 + WebCrypto HKDF-SHA-512 + AES-256-GCM)
  // Renders decrypted results strictly via document.createElement / textContent (zero innerHTML).
  return `(function () {
  var BASE32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var enc = new TextEncoder();
  var dec = new TextDecoder();

  function b64ToBytes(b64) {
    var bin = atob(b64);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function decodeShareKey(raw) {
    var clean = String(raw || '').trim().toUpperCase().replace(/^SKB-/, '').replace(/[\\s-]/g, '');
    if (!clean) throw new Error('共有鍵が空です。');
    var bits = 0, val = 0, out = [];
    for (var i = 0; i < clean.length; i++) {
      var idx = BASE32.indexOf(clean[i]);
      if (idx === -1) throw new Error('共有鍵に無効な文字が含まれています。');
      val = (val << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        out.push((val >>> (bits - 8)) & 255);
        bits -= 8;
      }
    }
    if (out.length !== 32) throw new Error('共有鍵の長さが不正です（32バイト鍵が必要です）。');
    return new Uint8Array(out);
  }

  function rotl32(v, c) { return ((v << c) | (v >>> (32 - c))) >>> 0; }
  function readU32LE(b, o) {
    return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
  }
  function writeU32LE(b, o, v) {
    b[o] = v & 255; b[o + 1] = (v >>> 8) & 255; b[o + 2] = (v >>> 16) & 255; b[o + 3] = (v >>> 24) & 255;
  }
  function qr(s, a, b, c, d) {
    s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl32(s[d] ^ s[a], 16);
    s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl32(s[b] ^ s[c], 12);
    s[a] = (s[a] + s[b]) >>> 0; s[d] = rotl32(s[d] ^ s[a], 8);
    s[c] = (s[c] + s[d]) >>> 0; s[b] = rotl32(s[b] ^ s[c], 7);
  }
  function chachaRounds(s) {
    for (var i = 0; i < 10; i++) {
      qr(s, 0, 4, 8, 12); qr(s, 1, 5, 9, 13); qr(s, 2, 6, 10, 14); qr(s, 3, 7, 11, 15);
      qr(s, 0, 5, 10, 15); qr(s, 1, 6, 11, 12); qr(s, 2, 7, 8, 13); qr(s, 3, 4, 9, 14);
    }
  }
  function hchacha20(key, nonce16) {
    var s = new Uint32Array(16);
    s[0] = 0x61707865; s[1] = 0x3320646e; s[2] = 0x79622d32; s[3] = 0x6b206574;
    for (var i = 0; i < 8; i++) s[4 + i] = readU32LE(key, i * 4);
    for (var j = 0; j < 4; j++) s[12 + j] = readU32LE(nonce16, j * 4);
    chachaRounds(s);
    var out = new Uint8Array(32);
    for (var k = 0; k < 4; k++) { writeU32LE(out, k * 4, s[k]); writeU32LE(out, 16 + k * 4, s[12 + k]); }
    return out;
  }
  function chacha20Block(key, counter, nonce12) {
    var init = new Uint32Array(16);
    init[0] = 0x61707865; init[1] = 0x3320646e; init[2] = 0x79622d32; init[3] = 0x6b206574;
    for (var i = 0; i < 8; i++) init[4 + i] = readU32LE(key, i * 4);
    init[12] = counter >>> 0;
    for (var j = 0; j < 3; j++) init[13 + j] = readU32LE(nonce12, j * 4);
    var w = new Uint32Array(init);
    chachaRounds(w);
    var out = new Uint8Array(64);
    for (var k = 0; k < 16; k++) writeU32LE(out, k * 4, (w[k] + init[k]) >>> 0);
    return out;
  }
  function leBytesToBigInt(bytes) {
    var res = 0n;
    for (var i = bytes.length - 1; i >= 0; i--) res = (res << 8n) | BigInt(bytes[i]);
    return res;
  }
  function poly1305Mac(msg, key32) {
    var rBytes = new Uint8Array(key32.slice(0, 16));
    rBytes[3] &= 15; rBytes[7] &= 15; rBytes[11] &= 15; rBytes[15] &= 15;
    rBytes[4] &= 252; rBytes[8] &= 252; rBytes[12] &= 252;
    var r = leBytesToBigInt(rBytes);
    var s = leBytesToBigInt(key32.slice(16, 32));
    var p = (1n << 130n) - 5n;
    var acc = 0n;
    for (var off = 0; off < msg.length; off += 16) {
      var chunk = msg.subarray(off, Math.min(off + 16, msg.length));
      var n = leBytesToBigInt(chunk) + (1n << BigInt(chunk.length * 8));
      acc = ((acc + n) * r) % p;
    }
    var tagVal = (acc + s) & ((1n << 128n) - 1n);
    var tag = new Uint8Array(16);
    for (var i = 0; i < 16; i++) { tag[i] = Number((tagVal >> BigInt(i * 8)) & 255n); }
    return tag;
  }
  function pad16Len(len) { return (16 - (len % 16)) % 16; }
  function writeU64LE(buf, off, n) {
    var lo = n >>> 0;
    var hi = Math.floor(n / 4294967296) >>> 0;
    writeU32LE(buf, off, lo);
    writeU32LE(buf, off + 4, hi);
  }
  function xchacha20Poly1305Decrypt(key32, nonce24, aad, sealed) {
    if (sealed.length < 16) throw new Error('暗号文が短すぎます。');
    var ct = sealed.subarray(0, sealed.length - 16);
    var expectedTag = sealed.subarray(sealed.length - 16);
    var subkey = hchacha20(key32, nonce24.subarray(0, 16));
    var ietfNonce = new Uint8Array(12);
    ietfNonce.set(nonce24.subarray(16, 24), 4);
    var polyKey = chacha20Block(subkey, 0, ietfNonce).subarray(0, 32);
    var macLen = aad.length + pad16Len(aad.length) + ct.length + pad16Len(ct.length) + 16;
    var macData = new Uint8Array(macLen);
    var pos = 0;
    macData.set(aad, pos); pos += aad.length + pad16Len(aad.length);
    macData.set(ct, pos); pos += ct.length + pad16Len(ct.length);
    writeU64LE(macData, pos, aad.length);
    writeU64LE(macData, pos + 8, ct.length);
    var actualTag = poly1305Mac(macData, polyKey);
    var diff = 0;
    for (var t = 0; t < 16; t++) diff |= actualTag[t] ^ expectedTag[t];
    if (diff !== 0) throw new Error('認証タグ検証に失敗しました（鍵・パスコード不一致または改ざん）。');
    var plain = new Uint8Array(ct.length);
    var blockCounter = 1;
    for (var off = 0; off < ct.length; off += 64) {
      var ks = chacha20Block(subkey, blockCounter++, ietfNonce);
      var end = Math.min(64, ct.length - off);
      for (var k = 0; k < end; k++) plain[off + k] = ct[off + k] ^ ks[k];
    }
    subkey.fill(0);
    return plain;
  }

  async function hkdfSha512(ikm, salt, infoStr, lengthBytes) {
    var baseKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    var bits = await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-512', salt: salt, info: enc.encode(infoStr) },
      baseKey,
      lengthBytes * 8
    );
    return new Uint8Array(bits);
  }

  async function decryptCascadeEnvelope(envelope, shareKeyText, passcodeText) {
    var baseKey = decodeShareKey(shareKeyText);
    var effectiveKey = baseKey;
    var trimmedPass = String(passcodeText || '').trim();
    if (trimmedPass.length > 0) {
      var aadParts = String(envelope.aadCanonical || '').split('|');
      var shareId = aadParts.length >= 7 ? aadParts[5] : (aadParts[4] || '');
      var passBytes = enc.encode(trimmedPass);
      var ikm = new Uint8Array(baseKey.length + passBytes.length);
      ikm.set(baseKey, 0);
      ikm.set(passBytes, baseKey.length);
      var passSalt = enc.encode('SHOKOBAN-V1-SHARE-PASSCODE-SALT:' + shareId);
      effectiveKey = await hkdfSha512(ikm, passSalt, 'SHOKOBAN-V1-SCOPED-SHARE-PASSCODE-KEY', 32);
      ikm.fill(0);
    }
    var salt = b64ToBytes(envelope.saltBase64);
    var aesIv = b64ToBytes(envelope.aesIvBase64);
    var xNonce = b64ToBytes(envelope.xchachaNonceBase64);
    var sealed = b64ToBytes(envelope.ciphertextBase64);
    var aadBytes = enc.encode(String(envelope.aadCanonical || ''));
    var aesInfoPrimary = envelope.suite === 'shokoban-cascade-v1'
      ? 'shokoban-aes-256-gcm-v1'
      : 'SHOKOBAN-V1-AES256GCM-KEY';
    var xchachaInfoPrimary = envelope.suite === 'shokoban-cascade-v1'
      ? 'shokoban-xchacha20-poly1305-v1'
      : 'SHOKOBAN-V1-XCHACHA20POLY1305-KEY';
    var aesKeyBytes = await hkdfSha512(effectiveKey, salt, aesInfoPrimary, 32);
    var xchachaKeyBytes = await hkdfSha512(effectiveKey, salt, xchachaInfoPrimary, 32);
    async function tryDecryptPair(aesK, xK) {
      var layer1 = xchacha20Poly1305Decrypt(xK, xNonce, aadBytes, sealed);
      var aesKey = await crypto.subtle.importKey('raw', aesK, 'AES-GCM', false, ['decrypt']);
      var paddedBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: aesIv, additionalData: aadBytes },
        aesKey,
        layer1
      );
      var padded = new Uint8Array(paddedBuf);
      if (padded.length < 4) throw new Error('復号パディング長が不正です。');
      var view = new DataView(padded.buffer, padded.byteOffset, padded.byteLength);
      var plainLen = view.getUint32(0, false);
      if (4 + plainLen > padded.length) throw new Error('復号後のデータ長が破損しています。');
      return dec.decode(padded.subarray(4, 4 + plainLen));
    }
    try {
      try {
        return await tryDecryptPair(aesKeyBytes, xchachaKeyBytes);
      } catch (primaryErr) {
        if (envelope.suite === 'shokoban-cascade-v1') throw primaryErr;
        var legacyAes = await hkdfSha512(effectiveKey, salt, 'shokoban-aes-256-gcm-v1', 32);
        var legacyXchacha = await hkdfSha512(effectiveKey, salt, 'shokoban-xchacha20-poly1305-v1', 32);
        try {
          return await tryDecryptPair(legacyAes, legacyXchacha);
        } finally {
          legacyAes.fill(0);
          legacyXchacha.fill(0);
        }
      }
    } finally {
      baseKey.fill(0);
      effectiveKey.fill(0);
      aesKeyBytes.fill(0);
      xchachaKeyBytes.fill(0);
    }
  }

  window.__shokobanOfflineDecrypt = decryptCascadeEnvelope;

  var ALLOWED_MIMES = {
    'image/png': true,
    'image/jpeg': true,
    'image/webp': true,
    'application/pdf': true,
    'text/plain': true
  };
  var activeObjectUrls = [];

  function revokeActiveUrls() {
    var revokeErrors = 0;
    for (var i = 0; i < activeObjectUrls.length; i++) {
      try { URL.revokeObjectURL(activeObjectUrls[i]); } catch (_e) { revokeErrors += 1; }
    }
    activeObjectUrls = [];
    return revokeErrors;
  }

  function sanitizeDownloadFileName(rawName, fallbackId) {
    var base = String(rawName || fallbackId || 'evidence').trim();
    var cleaned = base.replace(/[\\/\\\\\\u0000-\\u001f\\u007f]/g, '_').replace(/\\.\\./g, '_');
    return cleaned.length > 0 ? cleaned.slice(0, 180) : 'evidence';
  }

  function renderDecryptedPackage(container, pkg, outerPermission) {
    revokeActiveUrls();
    while (container.firstChild) container.removeChild(container.firstChild);

    var effectivePermission =
      pkg && (pkg.permission === 'view-only' || pkg.permission === 'download-allowed')
        ? pkg.permission
        : (outerPermission === 'download-allowed' ? 'download-allowed' : 'view-only');
    var isViewOnly = effectivePermission !== 'download-allowed';

    if (isViewOnly) {
      container.style.userSelect = 'none';
      container.addEventListener('contextmenu', function (ev) {
        if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      });
      var wm = document.createElement('div');
      wm.className = 'wm';
      wm.textContent = '閲覧専用透かし: ' + String(pkg.watermarkText || '閲覧専用（無断転載・ダウンロード禁止）');
      container.appendChild(wm);
    } else if (pkg.watermarkText) {
      var wmOpt = document.createElement('div');
      wmOpt.className = 'wm';
      wmOpt.textContent = '閲覧透かし: ' + String(pkg.watermarkText);
      container.appendChild(wmOpt);
    }

    var titleEl = document.createElement('h2');
    titleEl.textContent = String(pkg.title || pkg.caseTitle || '無題');
    container.appendChild(titleEl);
    if (pkg.summary) {
      var p = document.createElement('p');
      p.textContent = String(pkg.summary);
      container.appendChild(p);
    }
    var evTitle = document.createElement('h3');
    evTitle.textContent = '証跡一覧 (' + (Array.isArray(pkg.evidences) ? pkg.evidences.length : 0) + '件)';
    container.appendChild(evTitle);
    var evList = document.createElement('ul');
    (pkg.evidences || []).forEach(function (ev) {
      var li = document.createElement('li');
      li.textContent = '[' + ev.id + '] ' + ev.title + ' (SHA-256: ' + String(ev.sha256 || '').slice(0, 20) + '...)';
      evList.appendChild(li);
    });
    container.appendChild(evList);

    if (Array.isArray(pkg.attachments) && pkg.attachments.length > 0) {
      var attHeading = document.createElement('h3');
      attHeading.textContent = '添付証跡プレビュー (' + pkg.attachments.length + '件 / ' + (isViewOnly ? '閲覧専用' : 'ダウンロード許可') + ')';
      container.appendChild(attHeading);

      pkg.attachments.forEach(function (att) {
        if (!att || typeof att.mimeType !== 'string' || !ALLOWED_MIMES[att.mimeType]) {
          var blocked = document.createElement('p');
          blocked.textContent = '[' + String(att && att.evidenceId ? att.evidenceId : '不明') + '] 非許可形式のためプレビューを遮断しました。';
          container.appendChild(blocked);
          return;
        }
        if (typeof att.contentBase64 !== 'string' || att.contentBase64.length === 0) return;

        var card = document.createElement('div');
        card.className = 'att-card';
        if (isViewOnly) {
          card.style.userSelect = 'none';
          card.addEventListener('contextmenu', function (ev) {
            if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
          });
        }

        var meta = document.createElement('div');
        meta.className = 'att-meta';
        meta.textContent = '[' + String(att.evidenceId || '') + '] ' + String(att.title || att.fileName || '') + ' (' + att.mimeType + (att.redactedForShare ? ' / 黒塗り焼込済' : '') + ')';
        card.appendChild(meta);

        var bytes = b64ToBytes(att.contentBase64);
        var blob = new Blob([bytes], { type: att.mimeType });
        var objUrl = URL.createObjectURL(blob);
        activeObjectUrls.push(objUrl);

        if (att.mimeType === 'image/png' || att.mimeType === 'image/jpeg' || att.mimeType === 'image/webp') {
          var img = document.createElement('img');
          img.src = objUrl;
          img.alt = String(att.title || att.evidenceId || '証跡画像');
          img.style.maxWidth = '100%';
          if (isViewOnly) {
            img.addEventListener('contextmenu', function (ev) {
              if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
            });
          }
          card.appendChild(img);
        } else if (att.mimeType === 'application/pdf') {
          var iframe = document.createElement('iframe');
          iframe.src = isViewOnly ? objUrl + '#toolbar=0&navpanes=0' : objUrl;
          iframe.title = String(att.title || att.evidenceId || '証跡PDF');
          iframe.style.width = '100%';
          iframe.style.height = '480px';
          card.appendChild(iframe);
        } else if (att.mimeType === 'text/plain') {
          var pre = document.createElement('pre');
          pre.textContent = dec.decode(bytes);
          card.appendChild(pre);
        }

        if (!isViewOnly) {
          var dl = document.createElement('a');
          dl.href = objUrl;
          dl.download = sanitizeDownloadFileName(att.fileName, att.evidenceId);
          dl.setAttribute('download', dl.download);
          dl.textContent = 'ダウンロード: ' + dl.download;
          card.appendChild(dl);
        }

        container.appendChild(card);
      });
    }

    var tlTitle = document.createElement('h3');
    tlTitle.textContent = '時系列 (' + (Array.isArray(pkg.timelineEvents) ? pkg.timelineEvents.length : 0) + '件)';
    container.appendChild(tlTitle);
    var tlList = document.createElement('ul');
    (pkg.timelineEvents || []).forEach(function (t) {
      var li = document.createElement('li');
      li.textContent = (t.occurredAt || '日時不明') + ' [' + t.id + '] ' + t.title + ' — ' + (t.description || '');
      tlList.appendChild(li);
    });
    container.appendChild(tlList);
    if (Array.isArray(pkg.lawRefs) && pkg.lawRefs.length > 0) {
      var lawTitle = document.createElement('h3');
      lawTitle.textContent = '参照法令 (' + pkg.lawRefs.length + '件)';
      container.appendChild(lawTitle);
      var lawList = document.createElement('ul');
      pkg.lawRefs.forEach(function (l) {
        var li = document.createElement('li');
        li.textContent = '[' + l.id + '] ' + l.lawTitle + ' ' + l.articleNum + ' (' + l.attribution + ')';
        lawList.appendChild(li);
      });
      container.appendChild(lawList);
    }
  }

  var btn = document.getElementById('unlock-btn');
  var output = document.getElementById('status-output');
  var viewer = document.getElementById('decrypted-viewer');
  var dataEl = document.getElementById('shokoban-encrypted-envelope');
  if (!btn || !output || !dataEl) return;
  btn.addEventListener('click', function () {
    var keyEl = document.getElementById('share-key-input');
    var passEl = document.getElementById('share-passcode-input');
    var keyVal = keyEl && 'value' in keyEl ? String(keyEl.value).trim() : '';
    var passVal = passEl && 'value' in passEl ? String(passEl.value).trim() : '';
    if (!keyVal) {
      output.textContent = '共有鍵を入力してください。';
      return;
    }
    output.textContent = 'ブラウザ内で二重カスケード復号を実行中...';
    try {
      var parsed = JSON.parse(dataEl.textContent || '{}');
      var env = parsed.envelope || parsed;
      var outerPermission = parsed.permission || 'view-only';
      decryptCascadeEnvelope(env, keyVal, passVal)
        .then(function (plainJson) {
          var pkg = JSON.parse(plainJson);
          output.textContent = '復号に成功しました（外部通信ゼロ・ブラウザ単体検証済）。';
          if (viewer) renderDecryptedPackage(viewer, pkg, outerPermission);
        })
        .catch(function (errObj) {
          output.textContent = '復号に失敗しました: ' + (errObj && errObj.message ? errObj.message : '鍵またはパスコードが一致しません。');
        });
    } catch (_err) {
      output.textContent = '暗号化データの読込に失敗しました。';
    }
  });
})();`;
}

export const b14OfflineShareHtmlBuilder: OfflineShareHtmlBuilder = {
  buildSelfContainedHtml(input: B14OfflineShareHtmlInput): Result<string> {
    const validated = validateInput(input);
    if (!validated.ok) return validated;

    const { cleanTitle } = validated.value;
    const escapedTitle = escapeHtmlText(cleanTitle);
    const escapedExportedAt = escapeHtmlText(input.exportedAtIso);
    const permissionLabel = input.permission === 'view-only' ? '閲覧専用' : 'ダウンロード許可';
    const passcodeLabel = input.passcodeRequired ? 'パスコード必須' : 'パスコード不要';

    const embeddedPayloadJson = serializeSafeInlineJson({
      shareTitle: cleanTitle,
      exportedAtIso: input.exportedAtIso,
      permission: input.permission,
      passcodeRequired: input.passcodeRequired,
      envelope: input.envelope,
    });

    const decryptScript = buildStandaloneDecryptorScript();

    const html = `<!DOCTYPE html>
<html lang="ja">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src blob:; frame-src blob:;" />
  <title>証拠番 オフライン暗号化共有パッケージ</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 20px; color: #0f172a; background: #f8fafc; line-height: 1.6; }
    main { max-width: 780px; margin: 0 auto; background: #ffffff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 24px; }
    h1 { font-size: 1.2rem; margin-top: 0; color: #1e3a5f; }
    h2 { font-size: 1.05rem; margin-top: 20px; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; }
    h3 { font-size: 0.95rem; margin-top: 16px; }
    .meta { font-size: 0.85rem; color: #475569; margin-bottom: 16px; }
    .wm { background: #f1f5f9; border: 1px solid #cbd5e1; padding: 8px 12px; font-family: monospace; font-size: 0.8rem; margin-top: 16px; user-select: none; }
    .att-card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; margin-top: 12px; background: #f8fafc; }
    .att-meta { font-size: 0.85rem; font-weight: 600; margin-bottom: 8px; color: #1e293b; }
    label { display: block; font-weight: 600; margin-top: 12px; font-size: 0.875rem; }
    input { width: 100%; box-sizing: border-box; padding: 10px 12px; margin-top: 4px; border: 1px solid #94a3b8; border-radius: 6px; min-height: 44px; font-family: monospace; }
    button { margin-top: 16px; padding: 10px 18px; min-height: 44px; background: #1e3a5f; color: #ffffff; border: none; border-radius: 6px; font-weight: 600; cursor: pointer; }
    pre { background: #f1f5f9; padding: 12px; border-radius: 6px; overflow: auto; font-size: 0.85rem; white-space: pre-wrap; }
    ul { padding-left: 20px; }
    li { margin-bottom: 6px; font-size: 0.9rem; }
  </style>
</head>
<body>
  <main>
    <h1>${escapedTitle}</h1>
    <div class="meta">作成日時: ${escapedExportedAt} / 権限: ${permissionLabel} / ${passcodeLabel}</div>
    <p>このファイルは外部通信ゼロの完全オフライン自己完結型暗号化共有パッケージです。別経路で受領した使い捨て共有鍵（SK）を入力すると、このブラウザ単体で二重カスケード復号（AES-256-GCM × XChaCha20-Poly1305）を実行します。</p>
    <label for="share-key-input">使い捨て共有鍵（SKB-...）</label>
    <input id="share-key-input" type="password" autocomplete="off" placeholder="SKB-XXXX-XXXX-..." />
    ${
      input.passcodeRequired
        ? '<label for="share-passcode-input">別経路パスコード</label><input id="share-passcode-input" type="password" autocomplete="off" placeholder="発信者から別経路で受け取ったパスコード" />'
        : '<label for="share-passcode-input">別経路パスコード（設定時のみ）</label><input id="share-passcode-input" type="password" autocomplete="off" placeholder="未設定の場合は空欄のまま" />'
    }
    <button id="unlock-btn" type="button">オフライン単体復号して閲覧</button>
    <pre id="status-output" aria-live="polite"></pre>
    <section id="decrypted-viewer" aria-live="polite"></section>
  </main>
  <script id="shokoban-encrypted-envelope" type="application/json">${embeddedPayloadJson}</script>
  <script>${decryptScript}</script>
</body>
</html>`;

    return ok(html);
  },

  async buildOfflineShareZip(
    input: B14OfflineShareHtmlInput,
  ): Promise<Result<OfflineShareZipOutput>> {
    const htmlRes = this.buildSelfContainedHtml(input);
    if (!htmlRes.ok) return htmlRes;

    try {
      const zip = new JSZip();
      const safeDate = input.exportedAtIso.slice(0, 10).replaceAll('-', '');
      const readmeText = [
        '証拠番（ShokoBan）完全オフライン暗号化共有パッケージ',
        '====================================================',
        `件名: ${input.shareTitle.trim()}`,
        `作成日時: ${input.exportedAtIso}`,
        `閲覧権限: ${input.permission === 'view-only' ? '閲覧専用' : 'ダウンロード許可'}`,
        `パスコード保護: ${input.passcodeRequired ? '必須' : '任意/未設定'}`,
        '',
        '【閲覧手順（外部通信・インターネット接続不要）】',
        '1. 本 ZIP を展開し、index.html を Chrome / Safari / Edge / Firefox 等のブラウザで開きます。',
        '2. 発信者から別経路（SMS・電話・書面等）で伝えられた「使い捨て共有鍵（SKB-...）」およびパスコードを入力します。',
        '3. 「オフライン単体復号して閲覧」ボタンを押すと、ブラウザ内のみで復号・表示されます。',
        '',
        '※ 証拠番の「共有復号」画面から index.html または envelope.shokoban-share.json を読み込むことも可能です。',
        '※ 本パッケージには共有鍵・パスコード・平文データは 1 バイトも含まれていません。',
      ].join('\n');

      zip.file('index.html', htmlRes.value);
      zip.file('envelope.shokoban-share.json', JSON.stringify(input.envelope, null, 2));
      zip.file('README_HOW_TO_OPEN.txt', readmeText);

      const zipBytes = await zip.generateAsync({
        type: 'uint8array',
        compression: 'DEFLATE',
        compressionOptions: { level: 6 },
      });

      return ok({
        archiveFileName: `shokoban_offline_share_${safeDate}.zip`,
        zipBytes,
      });
    } catch {
      return err('EXTERNAL_IO_ERROR', 'オフライン暗号化共有 ZIP の生成に失敗しました。');
    }
  },
};
