/**
 * 実装 B-05: R2SigV4Client
 * 参照IF定義書: docs/interfaces/B05-r2-sigv4-client.md
 * 所属抽象層: pure-logic-boundary (adapters-storage)
 */
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import type { DomainErrorCode, Result } from '../../domain/common/contracts';
import { dualHashDigestEngine } from '../../domain/crypto/dualHashDigestEngine';
import type { HttpFetchPort } from './googleDriveClient.contract';
import type {
  B05R2SigV4ClientDeps,
  R2ConnectionConfig,
  R2ObjectMeta,
  R2SigV4Client,
} from './r2SigV4Client.contract';

const DEFAULT_TIMEOUT_MS = 15000;
const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const EMPTY_PAYLOAD_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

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

function validateConfig(config: R2ConnectionConfig): Result<URL> {
  let endpoint: URL;
  try {
    endpoint = new URL(config.endpointUrl);
  } catch {
    return err('INVALID_INPUT', 'R2 endpointUrl の形式が不正です。');
  }
  if (endpoint.protocol !== 'https:') {
    return err('INVALID_INPUT', 'R2 endpointUrl は HTTPS プロトコルのみ許可されています。');
  }
  if (
    config.bucketName.trim().length === 0 ||
    config.region.trim().length === 0 ||
    config.accessKeyId.trim().length === 0 ||
    config.secretAccessKey.trim().length === 0
  ) {
    return err('INVALID_INPUT', 'R2 接続設定の必須項目が空です。');
  }
  if (config.bucketName.includes('/') || config.bucketName.includes('..')) {
    return err('INVALID_INPUT', 'R2 バケット名に不正な文字が含まれています。');
  }
  return ok(endpoint);
}

function isValidObjectKey(objectKey: string): boolean {
  if (typeof objectKey !== 'string' || objectKey.trim().length === 0) {
    return false;
  }
  if (objectKey.startsWith('/') || objectKey.includes('\\')) {
    return false;
  }
  return !objectKey.split('/').some((seg) => seg === '..');
}

function isValidObjectPrefix(prefix: string): boolean {
  if (typeof prefix !== 'string') {
    return false;
  }
  if (prefix.length === 0) {
    return true;
  }
  if (prefix.startsWith('/') || prefix.includes('\\')) {
    return false;
  }
  return !prefix.split('/').some((seg) => seg === '..');
}

function encodeUriPathSegment(segment: string): string {
  return encodeURIComponent(segment).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function extractXmlTag(block: string, tagName: string): string | null {
  const matcher = new RegExp(`<${tagName}>([\\s\\S]*?)</${tagName}>`);
  const match = matcher.exec(block);
  return match ? (match[1] ?? '') : null;
}

function stripOuterQuotes(value: string): string {
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1);
  }
  return value;
}

function parseListBucketResultXml(xml: string): Result<readonly R2ObjectMeta[]> {
  if (!xml.includes('<ListBucketResult')) {
    return err(
      'EXTERNAL_IO_ERROR',
      'R2/S3 ListObjectsV2 応答に ListBucketResult 要素がありません。',
    );
  }

  const contentsMatcher = /<Contents>([\s\S]*?)<\/Contents>/g;
  const items: R2ObjectMeta[] = [];
  let match = contentsMatcher.exec(xml);
  while (match !== null) {
    const block = match[1] ?? '';
    const rawKey = extractXmlTag(block, 'Key');
    const rawSize = extractXmlTag(block, 'Size');
    const rawEtag = extractXmlTag(block, 'ETag');
    const rawLastModified = extractXmlTag(block, 'LastModified');

    if (rawKey === null || rawSize === null) {
      return err('EXTERNAL_IO_ERROR', 'R2/S3 ListObjectsV2 応答の Contents 要素が不完全です。');
    }

    const objectKey = decodeXmlEntities(rawKey);
    if (objectKey.length === 0) {
      return err('EXTERNAL_IO_ERROR', 'R2/S3 ListObjectsV2 応答に空の Key が含まれています。');
    }

    const trimmedSize = rawSize.trim();
    if (!/^\d+$/.test(trimmedSize)) {
      return err('EXTERNAL_IO_ERROR', 'R2/S3 ListObjectsV2 応答の Size が非負整数ではありません。');
    }
    const sizeBytes = Number(trimmedSize);
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 0) {
      return err('EXTERNAL_IO_ERROR', 'R2/S3 ListObjectsV2 応答の Size が有効範囲外です。');
    }

    const etag = rawEtag !== null ? stripOuterQuotes(decodeXmlEntities(rawEtag.trim())) : '';
    const lastModifiedIso =
      rawLastModified !== null && rawLastModified.trim().length > 0
        ? decodeXmlEntities(rawLastModified.trim())
        : undefined;

    items.push({
      objectKey,
      etag,
      sizeBytes,
      ...(lastModifiedIso !== undefined ? { lastModifiedIso } : {}),
    });

    match = contentsMatcher.exec(xml);
  }

  items.sort((left, right) => {
    if (left.objectKey < right.objectKey) return -1;
    if (left.objectKey > right.objectKey) return 1;
    return 0;
  });

  return ok(items);
}

function formatAmzTimestamps(signingDateIso: string): {
  readonly amzDate: string;
  readonly dateStamp: string;
} {
  const date = new Date(Date.parse(signingDateIso));
  const year = String(date.getUTCFullYear()).padStart(4, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const minutes = String(date.getUTCMinutes()).padStart(2, '0');
  const seconds = String(date.getUTCSeconds()).padStart(2, '0');
  const dateStamp = `${year}${month}${day}`;
  return { amzDate: `${dateStamp}T${hours}${minutes}${seconds}Z`, dateStamp };
}

function buildSigV4Headers(params: {
  readonly method: 'PUT' | 'GET' | 'DELETE' | 'HEAD';
  readonly endpoint: URL;
  readonly canonicalUri: string;
  readonly canonicalQueryString?: string;
  readonly config: R2ConnectionConfig;
  readonly payloadSha256: string;
  readonly signingDateIso: string;
  readonly extraHeaders?: Readonly<Record<string, string>>;
}): Record<string, string> {
  const { amzDate, dateStamp } = formatAmzTimestamps(params.signingDateIso);
  const encoder = new TextEncoder();

  const headerMap: Record<string, string> = {
    host: params.endpoint.host,
    'x-amz-content-sha256': params.payloadSha256,
    'x-amz-date': amzDate,
  };
  if (params.extraHeaders) {
    for (const [k, v] of Object.entries(params.extraHeaders)) {
      headerMap[k.toLowerCase()] = v.trim();
    }
  }

  const sortedKeys = Object.keys(headerMap).sort();
  const canonicalHeaders = sortedKeys.map((k) => `${k}:${headerMap[k]}\n`).join('');
  const signedHeaders = sortedKeys.join(';');

  const canonicalRequest = [
    params.method,
    params.canonicalUri,
    params.canonicalQueryString ?? '',
    canonicalHeaders,
    signedHeaders,
    params.payloadSha256,
  ].join('\n');

  const canonicalRequestHash = bytesToHex(sha256(encoder.encode(canonicalRequest)));
  const credentialScope = `${dateStamp}/${params.config.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, canonicalRequestHash].join(
    '\n',
  );

  const kDate = hmac(
    sha256,
    encoder.encode(`AWS4${params.config.secretAccessKey}`),
    encoder.encode(dateStamp),
  );
  const kRegion = hmac(sha256, kDate, encoder.encode(params.config.region));
  const kService = hmac(sha256, kRegion, encoder.encode('s3'));
  const kSigning = hmac(sha256, kService, encoder.encode('aws4_request'));
  const signature = bytesToHex(hmac(sha256, kSigning, encoder.encode(stringToSign)));

  const headers: Record<string, string> = {
    'x-amz-content-sha256': params.payloadSha256,
    'x-amz-date': amzDate,
    Authorization: `AWS4-HMAC-SHA256 Credential=${params.config.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
  if (params.extraHeaders) {
    for (const [k, v] of Object.entries(params.extraHeaders)) {
      headers[k] = v;
    }
  }
  return headers;
}

function mapR2StatusError<T>(status: number): Result<T> {
  if (status === 401 || status === 403) {
    return err('AUTHENTICATION_FAILED', 'R2/S3 署名検証または認証に失敗しました。');
  }
  if (status === 404) {
    return err('NOT_FOUND', 'R2/S3 上に指定されたオブジェクトが見つかりません。');
  }
  if (status === 412) {
    return err('CONFLICT', 'R2/S3 オブジェクトの ETag が一致せず更新競合が発生しました。');
  }
  return err('EXTERNAL_IO_ERROR', `R2/S3 エンドポイントがステータス ${status} を返却しました。`);
}

function mapFetchException<T>(error: unknown): Result<T> {
  if (error instanceof Error && error.name === 'AbortError') {
    return err('TIMEOUT', 'R2/S3 との通信がタイムアウトしました。');
  }
  // 秘密鍵やURL内の機微情報を含まない固定メッセージのみ返却
  return err('EXTERNAL_IO_ERROR', 'R2/S3 との通信または CORS 接続に失敗しました。');
}

async function fetchWithTimeout(
  fetchFn: HttpFetchPort,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function createB05R2SigV4Client(deps: B05R2SigV4ClientDeps = {}): R2SigV4Client {
  const fetchFn: HttpFetchPort = deps.fetchFn ?? ((input, init) => fetch(input, init));
  const timeoutMs = deps.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  return {
    async putEncryptedObject(input) {
      const endpointRes = validateConfig(input.config);
      if (!endpointRes.ok) {
        return endpointRes;
      }
      if (!isValidObjectKey(input.objectKey)) {
        return err('INVALID_INPUT', 'objectKey が空またはパストラバーサルを含んでいます。');
      }
      if (!(input.encryptedBytes instanceof Uint8Array) || input.encryptedBytes.byteLength === 0) {
        return err('INVALID_INPUT', 'encryptedBytes は空でない Uint8Array である必要があります。');
      }
      if (!isValidIsoTimestamp(input.signingDateIso)) {
        return err('INVALID_INPUT', 'signingDateIso は有効な ISO 8601 日時である必要があります。');
      }

      const hashRes = dualHashDigestEngine.computeDualHash(input.encryptedBytes);
      if (!hashRes.ok) {
        return hashRes;
      }

      const encodedKey = input.objectKey.split('/').map(encodeUriPathSegment).join('/');
      const canonicalUri = `/${encodeUriPathSegment(input.config.bucketName)}/${encodedKey}`;
      const extraHeaders: Record<string, string> = { 'Content-Type': 'application/octet-stream' };
      if (input.expectedEtag && input.expectedEtag.trim().length > 0) {
        extraHeaders['If-Match'] = input.expectedEtag;
      }

      const headers = buildSigV4Headers({
        method: 'PUT',
        endpoint: endpointRes.value,
        canonicalUri,
        config: input.config,
        payloadSha256: hashRes.value.sha256,
        signingDateIso: input.signingDateIso,
        extraHeaders,
      });

      try {
        const bodyCopy = new Uint8Array(input.encryptedBytes);
        const res = await fetchWithTimeout(
          fetchFn,
          `${endpointRes.value.origin}${canonicalUri}`,
          { method: 'PUT', headers, body: bodyCopy },
          timeoutMs,
        );
        if (!res.ok) {
          return mapR2StatusError(res.status);
        }
        return ok({
          objectKey: input.objectKey,
          etag: res.headers.get('etag') ?? hashRes.value.sha256,
          sizeBytes: input.encryptedBytes.byteLength,
        });
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async getEncryptedObject(config, objectKey, signingDateIso) {
      const endpointRes = validateConfig(config);
      if (!endpointRes.ok) {
        return endpointRes;
      }
      if (!isValidObjectKey(objectKey)) {
        return err('INVALID_INPUT', 'objectKey が空またはパストラバーサルを含んでいます。');
      }
      if (!isValidIsoTimestamp(signingDateIso)) {
        return err('INVALID_INPUT', 'signingDateIso は有効な ISO 8601 日時である必要があります。');
      }

      const encodedKey = objectKey.split('/').map(encodeUriPathSegment).join('/');
      const canonicalUri = `/${encodeUriPathSegment(config.bucketName)}/${encodedKey}`;
      const headers = buildSigV4Headers({
        method: 'GET',
        endpoint: endpointRes.value,
        canonicalUri,
        config,
        payloadSha256: EMPTY_PAYLOAD_SHA256,
        signingDateIso,
      });

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${endpointRes.value.origin}${canonicalUri}`,
          { method: 'GET', headers },
          timeoutMs,
        );
        if (!res.ok) {
          return mapR2StatusError(res.status);
        }
        const bytes = new Uint8Array(await res.arrayBuffer());
        return ok({
          meta: {
            objectKey,
            etag: res.headers.get('etag') ?? '',
            sizeBytes: bytes.byteLength,
          },
          bytes,
        });
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async listObjects(config, prefix, signingDateIso) {
      const endpointRes = validateConfig(config);
      if (!endpointRes.ok) {
        return endpointRes;
      }
      if (!isValidObjectPrefix(prefix)) {
        return err(
          'INVALID_INPUT',
          'prefix にパストラバーサルまたは不正なパス文字が含まれています。',
        );
      }
      if (!isValidIsoTimestamp(signingDateIso)) {
        return err('INVALID_INPUT', 'signingDateIso は有効な ISO 8601 日時である必要があります。');
      }

      const canonicalUri = `/${encodeUriPathSegment(config.bucketName)}`;
      const canonicalQueryString =
        prefix.length > 0 ? `list-type=2&prefix=${encodeUriPathSegment(prefix)}` : 'list-type=2';

      const headers = buildSigV4Headers({
        method: 'GET',
        endpoint: endpointRes.value,
        canonicalUri,
        canonicalQueryString,
        config,
        payloadSha256: EMPTY_PAYLOAD_SHA256,
        signingDateIso,
      });

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${endpointRes.value.origin}${canonicalUri}?${canonicalQueryString}`,
          { method: 'GET', headers },
          timeoutMs,
        );
        if (!res.ok) {
          return mapR2StatusError(res.status);
        }
        const xmlText = await res.text();
        return parseListBucketResultXml(xmlText);
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async deleteObject(config, objectKey, signingDateIso): Promise<Result<void>> {
      const endpointRes = validateConfig(config);
      if (!endpointRes.ok) {
        return endpointRes;
      }
      if (!isValidObjectKey(objectKey)) {
        return err('INVALID_INPUT', 'objectKey が空またはパストラバーサルを含んでいます。');
      }
      if (!isValidIsoTimestamp(signingDateIso)) {
        return err('INVALID_INPUT', 'signingDateIso は有効な ISO 8601 日時である必要があります。');
      }

      const encodedKey = objectKey.split('/').map(encodeUriPathSegment).join('/');
      const canonicalUri = `/${encodeUriPathSegment(config.bucketName)}/${encodedKey}`;
      const headers = buildSigV4Headers({
        method: 'DELETE',
        endpoint: endpointRes.value,
        canonicalUri,
        config,
        payloadSha256: EMPTY_PAYLOAD_SHA256,
        signingDateIso,
      });

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${endpointRes.value.origin}${canonicalUri}`,
          { method: 'DELETE', headers },
          timeoutMs,
        );
        if (!res.ok) {
          return mapR2StatusError(res.status);
        }
        return ok(undefined);
      } catch (error) {
        return mapFetchException(error);
      }
    },

    async checkCorsReachability(config, signingDateIso) {
      const endpointRes = validateConfig(config);
      if (!endpointRes.ok) {
        return endpointRes;
      }
      if (!isValidIsoTimestamp(signingDateIso)) {
        return err('INVALID_INPUT', 'signingDateIso は有効な ISO 8601 日時である必要があります。');
      }

      const canonicalUri = `/${encodeUriPathSegment(config.bucketName)}`;
      const headers = buildSigV4Headers({
        method: 'HEAD',
        endpoint: endpointRes.value,
        canonicalUri,
        config,
        payloadSha256: EMPTY_PAYLOAD_SHA256,
        signingDateIso,
      });

      try {
        const res = await fetchWithTimeout(
          fetchFn,
          `${endpointRes.value.origin}${canonicalUri}`,
          { method: 'HEAD', headers },
          timeoutMs,
        );
        if (res.status === 401 || res.status === 403) {
          return mapR2StatusError(res.status);
        }
        return ok({ reachable: res.ok || res.status === 404 });
      } catch (error) {
        return mapFetchException(error);
      }
    },
  };
}
