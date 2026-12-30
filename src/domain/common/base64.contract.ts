/**
 * 共通純粋 Base64 変換契約（Domain Common）
 * 所属抽象層: pure-logic-boundary (Domain Common)
 *
 * 内部不変条件:
 * - 外部 I/O・ブラウザ専用 API に依存しない純粋決定論変換とする。
 * - `encodeBase64(new Uint8Array(0))` は必ず空文字列 `''` を返す（標準 RFC 4648 Base64）。
 * - `decodeBase64(encoded)` は以下を必ず `INVALID_INPUT` で拒否する:
 *   1. 空文字または空白のみ（`encoded.trim().length === 0`）
 *   2. 長さが 4 の倍数でない（`encoded.length % 4 !== 0`）
 *   3. 標準 Base64 文字集合以外を含む（`!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)`）
 */
import type { Result } from './contracts';

export interface Base64Codec {
  encodeBase64(bytes: Uint8Array): string;
  decodeBase64(encoded: string): Result<Uint8Array>;
}
