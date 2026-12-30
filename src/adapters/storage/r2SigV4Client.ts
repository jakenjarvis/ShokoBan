/**
 * Phase 4 Green: B-04 R2SigV4Client
 * 参照IF定義書: docs/interfaces/B04-r2-sigv4-client.md
 * 所属抽象層: pure-logic-boundary (Boundary)
 */
import type { ClockPort, Result } from '../../domain/contracts';
import type { R2Config, R2SigV4ClientContract, R2SigV4ClientDeps } from './r2SigV4Client.contract';

const AWS_S3_SERVICE = 's3';
const AWS_REQUEST_SUFFIX = 'aws4_request';
const SIGNED_HEADERS = 'host;x-amz-content-sha256;x-amz-date';

const defaultClock: ClockPort = {
  nowIso: () => new Date().toISOString(),
  nowEpochMs: () => Date.now(),
};

async function hmacSha256(key: Uint8Array, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key.buffer as ArrayBuffer,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, new TextEncoder().encode(message));
  return new Uint8Array(sig);
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes.buffer as ArrayBuffer);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function createR2SigV4Client(deps: R2SigV4ClientDeps = {}): R2SigV4ClientContract {
  const fetchFn = deps.fetchFn ?? ((input, init) => fetch(input, init));
  const clock = deps.clock ?? defaultClock;

  return {
    async putEncryptedObject(
      cfg: R2Config,
      objectKey: string,
      payloadBytes: Uint8Array,
    ): Promise<Result<{ readonly etag: string }>> {
      if (
        !cfg.bucket.trim() ||
        !cfg.accessKeyId.trim() ||
        !cfg.secretAccessKey.trim() ||
        !objectKey.trim()
      ) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'R2/S3の接続情報またはオブジェクトキーが空です。',
          },
        };
      }
      if (objectKey.includes('..') || payloadBytes.byteLength === 0) {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'オブジェクトキー形式またはペイロード長が不正です。',
          },
        };
      }
      let endpoint: URL;
      try {
        endpoint = new URL(cfg.endpointUrl);
      } catch {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'R2/S3エンドポイントURLが不正です。' },
        };
      }
      if (endpoint.protocol !== 'https:') {
        return {
          ok: false,
          error: { code: 'INVALID_INPUT', message: 'R2/S3エンドポイントはHTTPSのみ許可されます。' },
        };
      }
      try {
        const amzDate = clock.nowIso().replace(/[:-]|\.\d{3}/g, '');
        const dateStamp = amzDate.slice(0, 8);
        const payloadHash = await sha256Hex(payloadBytes);
        const canonicalUri = `/${cfg.bucket.trim()}/${objectKey.replace(/^\/+/, '')}`;
        const canonicalHeaders = `host:${endpoint.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
        const canonicalRequest = `PUT\n${canonicalUri}\n\n${canonicalHeaders}\n${SIGNED_HEADERS}\n${payloadHash}`;
        const scope = `${dateStamp}/${cfg.region}/${AWS_S3_SERVICE}/${AWS_REQUEST_SUFFIX}`;
        const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${await sha256Hex(new TextEncoder().encode(canonicalRequest))}`;

        const kDate = await hmacSha256(
          new TextEncoder().encode(`AWS4${cfg.secretAccessKey}`),
          dateStamp,
        );
        const kRegion = await hmacSha256(kDate, cfg.region);
        const kService = await hmacSha256(kRegion, AWS_S3_SERVICE);
        const kSigning = await hmacSha256(kService, AWS_REQUEST_SUFFIX);
        const sigBytes = await hmacSha256(kSigning, stringToSign);
        const signature = Array.from(sigBytes)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');

        const res = await fetchFn(`${endpoint.origin}${canonicalUri}`, {
          method: 'PUT',
          headers: {
            'x-amz-content-sha256': payloadHash,
            'x-amz-date': amzDate,
            Authorization: `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${scope}, SignedHeaders=${SIGNED_HEADERS}, Signature=${signature}`,
            'Content-Type': 'application/octet-stream',
          },
          body: payloadBytes.buffer as ArrayBuffer,
        });
        if (!res.ok) {
          return {
            ok: false,
            error: { code: 'INVALID_INPUT', message: `R2/S3アップロード失敗 (${res.status})` },
          };
        }
        return { ok: true, value: { etag: res.headers.get('ETag') || '' } };
      } catch {
        return {
          ok: false,
          error: {
            code: 'INVALID_INPUT',
            message: 'R2/S3 SigV4送信時にエラー（CORS設定をご確認ください）。',
          },
        };
      }
    },
  };
}

export const defaultR2SigV4Client = createR2SigV4Client();
