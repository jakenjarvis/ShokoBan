/**
 * 実装 D-31: RelayUrlSecurityPolicy
 * 参照IF定義書: docs/interfaces/D31-relay-url-security-policy.md
 * 所属抽象層: pure-logic-boundary (domain-security)
 */
import type { Result } from '../common/contracts';
import type {
  RelayUrlSecurityPolicy,
  ValidatedEndpointUrl,
} from './relayUrlSecurityPolicy.contract';

const MAX_URL_LENGTH = 2048;
const BLOCKED_INTERNAL_SUFFIXES = ['.localhost', '.local', '.internal', '.arpa'] as const;

function stripBracketsAndTrailingDot(hostname: string): string {
  let clean = hostname.toLowerCase();
  if (clean.startsWith('[') && clean.endsWith(']')) {
    clean = clean.slice(1, -1);
  }
  while (clean.endsWith('.')) {
    clean = clean.slice(0, -1);
  }
  return clean;
}

function parseIpv4Octets(host: string): readonly [number, number, number, number] | null {
  const parts = host.split('.');
  if (parts.length !== 4) {
    return null;
  }
  const octets: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const num = Number(part);
    if (num < 0 || num > 255) {
      return null;
    }
    octets.push(num);
  }
  return [octets[0], octets[1], octets[2], octets[3]];
}

function isBlockedIpv4Octets(octets: readonly [number, number, number, number]): boolean {
  const [a, b] = octets;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a === 127) return true; // 127.0.0.0/8 (Loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (Link-Local / Cloud Metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
  if (a === 192 && b === 0 && (octets[2] === 0 || octets[2] === 2)) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // Benchmarking
  if (a >= 224) return true; // Multicast & Reserved & Broadcast
  return false;
}

function parseIpv6Groups(host: string): readonly number[] | null {
  if (!host.includes(':')) {
    return null;
  }

  let working = host;
  // Convert trailing embedded IPv4 (e.g. ::ffff:127.0.0.1) to two 16-bit hex groups
  const lastColon = working.lastIndexOf(':');
  const tail = working.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIpv4Octets(tail);
    if (!v4) {
      return null;
    }
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    working = `${working.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const doubleColonSplit = working.split('::');
  if (doubleColonSplit.length > 2) {
    return null;
  }

  const parseSegment = (segment: string): number[] | null => {
    if (segment === '') return [];
    const tokens = segment.split(':');
    const nums: number[] = [];
    for (const token of tokens) {
      if (!/^[0-9a-f]{1,4}$/i.test(token)) {
        return null;
      }
      nums.push(Number.parseInt(token, 16));
    }
    return nums;
  };

  const left = parseSegment(doubleColonSplit[0]);
  const right = doubleColonSplit.length === 2 ? parseSegment(doubleColonSplit[1]) : [];
  if (!left || !right) {
    return null;
  }

  if (doubleColonSplit.length === 1) {
    return left.length === 8 ? left : null;
  }

  const missing = 8 - (left.length + right.length);
  if (missing < 1) {
    return null;
  }
  return [...left, ...new Array<number>(missing).fill(0), ...right];
}

function isBlockedIpv6(host: string): boolean {
  const groups = parseIpv6Groups(host);
  if (!groups) {
    // Any malformed colon-bearing hostname is rejected conservatively
    return host.includes(':');
  }

  const allZero = groups.every((g) => g === 0);
  if (allZero) return true; // :: unspecified

  const isLoopback = groups.slice(0, 7).every((g) => g === 0) && groups[7] === 1;
  if (isLoopback) return true; // ::1 loopback

  if ((groups[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 ULA
  if ((groups[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 Link-Local
  if ((groups[0] & 0xff00) === 0xff00) return true; // ff00::/8 Multicast

  // IPv4-mapped IPv6 (::ffff:0:0/96)
  const isIpv4Mapped = groups.slice(0, 5).every((g) => g === 0) && groups[5] === 0xffff;
  if (isIpv4Mapped) {
    const embedded: readonly [number, number, number, number] = [
      (groups[6] >>> 8) & 0xff,
      groups[6] & 0xff,
      (groups[7] >>> 8) & 0xff,
      groups[7] & 0xff,
    ];
    return isBlockedIpv4Octets(embedded);
  }

  return false;
}

function isObfuscatedNumericHost(host: string): boolean {
  if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return true;
  }
  const parts = host.split('.');
  if (parts.length >= 2 && parts.every((p) => /^(?:0x[0-9a-f]+|0[0-7]*|\d+)$/i.test(p))) {
    // Octal, hex, or shorthand IPv4 (fewer than 4 parts)
    if (parts.length !== 4) {
      return true;
    }
    if (parts.some((p) => /^0x/i.test(p) || (p.length > 1 && p.startsWith('0')))) {
      return true;
    }
  }
  return false;
}

function isStrictLoopbackHost(cleanHost: string): boolean {
  if (cleanHost === 'localhost' || cleanHost === '127.0.0.1' || cleanHost === '::1') {
    return true;
  }
  const v6 = parseIpv6Groups(cleanHost);
  if (v6?.slice(0, 7).every((g) => g === 0) && v6[7] === 1) {
    return true;
  }
  return false;
}

function isBlockedHostForPublicRelay(cleanHost: string): boolean {
  if (cleanHost.length === 0 || cleanHost === 'localhost') {
    return true;
  }
  for (const suffix of BLOCKED_INTERNAL_SUFFIXES) {
    if (cleanHost.endsWith(suffix)) {
      return true;
    }
  }
  if (cleanHost.includes(':')) {
    return isBlockedIpv6(cleanHost);
  }
  if (isObfuscatedNumericHost(cleanHost)) {
    return true;
  }
  const v4 = parseIpv4Octets(cleanHost);
  if (v4) {
    return isBlockedIpv4Octets(v4);
  }
  // Reject single-label internal hostnames without a public dot separator
  if (!cleanHost.includes('.')) {
    return true;
  }
  return false;
}

function parseBasicUrl(rawUrl: string): Result<URL> {
  if (typeof rawUrl !== 'string') {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', message: 'URLは文字列で指定してください。' },
    };
  }
  const trimmed = rawUrl.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_URL_LENGTH) {
    return {
      ok: false,
      error: {
        code: 'INVALID_INPUT',
        message: 'URLは1〜2048文字の範囲で指定してください。',
      },
    };
  }

  try {
    return { ok: true, value: new URL(trimmed) };
  } catch {
    return {
      ok: false,
      error: { code: 'INVALID_INPUT', message: 'URLの構文が不正です。' },
    };
  }
}

export const relayUrlSecurityPolicy: RelayUrlSecurityPolicy = {
  validateRelayTargetUrl(rawUrl: string): Result<ValidatedEndpointUrl> {
    const parsedResult = parseBasicUrl(rawUrl);
    if (!parsedResult.ok) {
      return parsedResult;
    }
    const parsed = parsedResult.value;

    if (parsed.protocol !== 'https:') {
      return {
        ok: false,
        error: {
          code: 'SSRF_BLOCKED',
          message: '中継転送先はHTTPSプロトコルのみ許可されています。',
        },
      };
    }
    if (parsed.username.length > 0 || parsed.password.length > 0) {
      return {
        ok: false,
        error: {
          code: 'SSRF_BLOCKED',
          message: 'URL内に認証情報を含むエンドポイントは禁止されています。',
        },
      };
    }

    const cleanHost = stripBracketsAndTrailingDot(parsed.hostname);
    if (isBlockedHostForPublicRelay(cleanHost)) {
      return {
        ok: false,
        error: {
          code: 'SSRF_BLOCKED',
          message: '内部ネットワークまたはループバック宛先への転送は遮断されました。',
        },
      };
    }

    return {
      ok: true,
      value: {
        normalizedUrl: parsed.toString(),
        hostname: cleanHost,
        port: parsed.port || '443',
        isLocalLoopback: false,
      },
    };
  },

  validateBrowserDirectLocalLlmUrl(rawUrl: string): Result<ValidatedEndpointUrl> {
    const parsedResult = parseBasicUrl(rawUrl);
    if (!parsedResult.ok) {
      return parsedResult;
    }
    const parsed = parsedResult.value;

    if (parsed.username.length > 0 || parsed.password.length > 0) {
      return {
        ok: false,
        error: {
          code: 'SSRF_BLOCKED',
          message: 'URL内に認証情報を含むエンドポイントは禁止されています。',
        },
      };
    }

    const cleanHost = stripBracketsAndTrailingDot(parsed.hostname);
    if (isStrictLoopbackHost(cleanHost)) {
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return {
          ok: false,
          error: {
            code: 'SSRF_BLOCKED',
            message: 'ローカルLLM接続はHTTPまたはHTTPSのみ許可されています。',
          },
        };
      }
      return {
        ok: true,
        value: {
          normalizedUrl: parsed.toString(),
          hostname: cleanHost,
          port: parsed.port || (parsed.protocol === 'https:' ? '443' : '80'),
          isLocalLoopback: true,
        },
      };
    }

    return this.validateRelayTargetUrl(rawUrl);
  },
};
