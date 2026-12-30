/**
 * 共通純粋 Base64 変換実装（Domain Common）
 * 所属抽象層: pure-logic-boundary (Domain Common)
 *
 * 標準 RFC 4648 Base64 の純粋決定論実装。
 * 外部 I/O・ブラウザ専用グローバル（atob/btoa/window）に一切依存しない。
 */

import type { Base64Codec } from './base64.contract';
import type { Result } from './contracts';

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const STRICT_BASE64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

const DECODE_TABLE = new Int16Array(128).fill(-1);
for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
  DECODE_TABLE[BASE64_ALPHABET.charCodeAt(i)] = i;
}

export const base64Codec: Base64Codec = {
  encodeBase64(bytes: Uint8Array): string {
    if (bytes.length === 0) {
      return '';
    }

    const parts: string[] = [];
    const len = bytes.length;
    for (let i = 0; i < len; i += 3) {
      const b0 = bytes[i];
      const hasB1 = i + 1 < len;
      const hasB2 = i + 2 < len;
      const b1 = hasB1 ? bytes[i + 1] : 0;
      const b2 = hasB2 ? bytes[i + 2] : 0;

      const triple = (b0 << 16) | (b1 << 8) | b2;
      parts.push(
        BASE64_ALPHABET[(triple >> 18) & 0x3f],
        BASE64_ALPHABET[(triple >> 12) & 0x3f],
        hasB1 ? BASE64_ALPHABET[(triple >> 6) & 0x3f] : '=',
        hasB2 ? BASE64_ALPHABET[triple & 0x3f] : '=',
      );
    }

    return parts.join('');
  },

  decodeBase64(encoded: string): Result<Uint8Array> {
    if (
      typeof encoded !== 'string' ||
      encoded.trim().length === 0 ||
      encoded.length % 4 !== 0 ||
      !STRICT_BASE64_RE.test(encoded)
    ) {
      return {
        ok: false,
        error: {
          code: 'INVALID_INPUT',
          message: 'Base64文字列の形式またはパディングが不正です。',
        },
      };
    }

    const padLength = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0;
    const byteLength = (encoded.length / 4) * 3 - padLength;
    const output = new Uint8Array(byteLength);
    let outIdx = 0;

    for (let i = 0; i < encoded.length; i += 4) {
      const c0 = DECODE_TABLE[encoded.charCodeAt(i)];
      const c1 = DECODE_TABLE[encoded.charCodeAt(i + 1)];
      const isPad2 = encoded[i + 2] === '=';
      const isPad3 = encoded[i + 3] === '=';
      const c2 = isPad2 ? 0 : DECODE_TABLE[encoded.charCodeAt(i + 2)];
      const c3 = isPad3 ? 0 : DECODE_TABLE[encoded.charCodeAt(i + 3)];

      if (c0 < 0 || c1 < 0 || c2 < 0 || c3 < 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'Base64文字列に許可外の文字が含まれています。',
          },
        };
      }

      const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
      output[outIdx] = (triple >> 16) & 0xff;
      outIdx += 1;
      if (!isPad2 && outIdx < byteLength) {
        output[outIdx] = (triple >> 8) & 0xff;
        outIdx += 1;
      }
      if (!isPad3 && outIdx < byteLength) {
        output[outIdx] = triple & 0xff;
        outIdx += 1;
      }
    }

    return { ok: true, value: output };
  },
};
