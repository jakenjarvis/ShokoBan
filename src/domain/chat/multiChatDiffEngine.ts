/**
 * 実装 D-11: MultiChatDiffEngine
 * 参照IF定義書: docs/interfaces/D11-multi-chat-diff-engine.md
 * 所属抽象層: pure-logic-boundary (domain-chat)
 */
import type { DomainErrorCode, Result } from '../common/contracts';
import { dualHashDigestEngine } from '../crypto/dualHashDigestEngine';
import type {
  ChatDiffReport,
  ChatPlatformKind,
  MultiChatDiffEngine,
  ParsedChatMessage,
} from './multiChatDiffEngine.contract';

function ok<T>(value: T): Result<T> {
  return { ok: true, value };
}

function err(code: DomainErrorCode, message: string): Result<never> {
  return { ok: false, error: { code, message } };
}

const MIN_TZ_OFFSET_MINUTES = -720;
const MAX_TZ_OFFSET_MINUTES = 840;
const TEXT_ENCODER = new TextEncoder();

interface RawChatEntry {
  readonly occurredAtIso: string;
  readonly senderRawName: string;
  bodyText: string;
}

const LINE_DATE_PATTERN = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})(?:\([^)]*\))?\s*$/;
const LINE_MSG_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\t([^\t]+)\t(.*)$/;
const BRACKET_MSG_PATTERN =
  /^\[(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\]\s+([^:]+):\s*(.*)$/;
const SLACK_MSG_PATTERN =
  /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*\|\s*([^|]+?)\s*\|\s*(.*)$/;
const CSV_TIMESTAMP_PATTERN =
  /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/;

function toUtcIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  offsetMinutes: number,
): string | null {
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }
  const localAsUtc = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    localAsUtc.getUTCFullYear() !== year ||
    localAsUtc.getUTCMonth() !== month - 1 ||
    localAsUtc.getUTCDate() !== day
  ) {
    return null;
  }
  const adjustedMs = localAsUtc.getTime() - offsetMinutes * 60_000;
  return new Date(adjustedMs).toISOString();
}

function parseTimestampToken(raw: string, offsetMinutes: number): string | null {
  const match = CSV_TIMESTAMP_PATTERN.exec(raw.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = match[6] ? Number(match[6]) : 0;
  return toUtcIso(year, month, day, hour, minute, second, offsetMinutes);
}

function parseCsvRow(line: string): readonly string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      fields.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function parseLineLog(lines: readonly string[], offsetMinutes: number): RawChatEntry[] {
  const entries: RawChatEntry[] = [];
  let currentDate: { readonly year: number; readonly month: number; readonly day: number } | null =
    null;

  for (const line of lines) {
    const dateMatch = LINE_DATE_PATTERN.exec(line.trim());
    if (dateMatch) {
      currentDate = {
        year: Number(dateMatch[1]),
        month: Number(dateMatch[2]),
        day: Number(dateMatch[3]),
      };
      continue;
    }

    const msgMatch = LINE_MSG_PATTERN.exec(line);
    if (msgMatch && currentDate) {
      const iso = toUtcIso(
        currentDate.year,
        currentDate.month,
        currentDate.day,
        Number(msgMatch[1]),
        Number(msgMatch[2]),
        msgMatch[3] ? Number(msgMatch[3]) : 0,
        offsetMinutes,
      );
      if (iso) {
        entries.push({
          occurredAtIso: iso,
          senderRawName: msgMatch[4].trim(),
          bodyText: msgMatch[5],
        });
      }
      continue;
    }

    const lastEntry = entries[entries.length - 1];
    if (lastEntry && line.length > 0) {
      lastEntry.bodyText = `${lastEntry.bodyText}\n${line}`;
    }
  }

  return entries;
}

function parseCsvLikeLog(lines: readonly string[], offsetMinutes: number): RawChatEntry[] {
  const entries: RawChatEntry[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      continue;
    }
    if (/^timestamp\s*,\s*sender\s*,\s*body$/i.test(trimmed)) {
      continue;
    }
    const fields = parseCsvRow(rawLine);
    if (fields.length < 3) {
      continue;
    }
    const iso = parseTimestampToken(fields[0] ?? '', offsetMinutes);
    const sender = (fields[1] ?? '').trim();
    const body = fields.slice(2).join(',');
    if (iso && sender.length > 0) {
      entries.push({
        occurredAtIso: iso,
        senderRawName: sender,
        bodyText: body,
      });
    }
  }

  return entries;
}

function parsePatternLog(
  lines: readonly string[],
  pattern: RegExp,
  offsetMinutes: number,
): RawChatEntry[] {
  const entries: RawChatEntry[] = [];

  for (const line of lines) {
    const match = pattern.exec(line);
    if (match) {
      const iso = toUtcIso(
        Number(match[1]),
        Number(match[2]),
        Number(match[3]),
        Number(match[4]),
        Number(match[5]),
        match[6] ? Number(match[6]) : 0,
        offsetMinutes,
      );
      if (iso) {
        entries.push({
          occurredAtIso: iso,
          senderRawName: match[7].trim(),
          bodyText: match[8],
        });
      }
      continue;
    }

    const lastEntry = entries[entries.length - 1];
    if (lastEntry && line.length > 0) {
      lastEntry.bodyText = `${lastEntry.bodyText}\n${line}`;
    }
  }

  return entries;
}

function parseEmailLog(lines: readonly string[], offsetMinutes: number): RawChatEntry[] {
  const entries: RawChatEntry[] = [];
  let pendingDateIso: string | null = null;
  let pendingSender: string | null = null;
  let inBody = false;

  for (const line of lines) {
    const dateMatch = /^Date:\s*(.+)$/i.exec(line);
    if (dateMatch) {
      pendingDateIso = parseTimestampToken(dateMatch[1], offsetMinutes);
      pendingSender = null;
      inBody = false;
      continue;
    }
    const fromMatch = /^From:\s*(.+)$/i.exec(line);
    if (fromMatch && !inBody) {
      pendingSender = fromMatch[1].trim();
      continue;
    }
    const bodyMatch = /^Body:\s*(.*)$/i.exec(line);
    if (bodyMatch && pendingDateIso && pendingSender) {
      entries.push({
        occurredAtIso: pendingDateIso,
        senderRawName: pendingSender,
        bodyText: bodyMatch[1],
      });
      inBody = true;
      continue;
    }
    if (inBody) {
      const lastEntry = entries[entries.length - 1];
      if (lastEntry && line.length > 0) {
        lastEntry.bodyText = `${lastEntry.bodyText}\n${line}`;
      }
    }
  }

  return entries;
}

const VALID_CHAT_PLATFORMS: ReadonlySet<ChatPlatformKind> = new Set<ChatPlatformKind>([
  'line',
  'sms',
  'google-chat',
  'slack',
  'discord',
  'teams',
  'x-dm',
  'instagram-dm',
  'email',
  'csv',
  'generic-csv',
  'other',
]);

function parseGenericFallbackLog(lines: readonly string[], offsetMinutes: number): RawChatEntry[] {
  const bracketEntries = parsePatternLog(lines, BRACKET_MSG_PATTERN, offsetMinutes);
  if (bracketEntries.length > 0) {
    return bracketEntries;
  }
  const slackEntries = parsePatternLog(lines, SLACK_MSG_PATTERN, offsetMinutes);
  if (slackEntries.length > 0) {
    return slackEntries;
  }
  const csvEntries = parseCsvLikeLog(lines, offsetMinutes);
  if (csvEntries.length > 0) {
    return csvEntries;
  }
  const lineEntries = parseLineLog(lines, offsetMinutes);
  if (lineEntries.length > 0) {
    return lineEntries;
  }
  return parseEmailLog(lines, offsetMinutes);
}

function parsePlatformEntries(
  lines: readonly string[],
  platform: ChatPlatformKind,
  offsetMinutes: number,
): RawChatEntry[] {
  switch (platform) {
    case 'line':
      return parseLineLog(lines, offsetMinutes);
    case 'sms':
    case 'csv':
    case 'generic-csv':
      return parseCsvLikeLog(lines, offsetMinutes);
    case 'google-chat':
    case 'discord':
      return parsePatternLog(lines, BRACKET_MSG_PATTERN, offsetMinutes);
    case 'slack':
      return parsePatternLog(lines, SLACK_MSG_PATTERN, offsetMinutes);
    case 'teams':
    case 'x-dm':
    case 'instagram-dm':
    case 'other':
      return parseGenericFallbackLog(lines, offsetMinutes);
    case 'email':
      return parseEmailLog(lines, offsetMinutes);
  }
}

function buildAnchorKey(
  message: Pick<ParsedChatMessage, 'occurredAtIso' | 'senderRawName' | 'sameSecondOrdinal'>,
): string {
  return `${message.occurredAtIso}\0${message.senderRawName}\0${message.sameSecondOrdinal}`;
}

export const multiChatDiffEngine: MultiChatDiffEngine = {
  parseTranscript(
    rawText,
    platform,
    sourceTimeZoneOffsetMinutes,
  ): Result<readonly ParsedChatMessage[]> {
    if (!VALID_CHAT_PLATFORMS.has(platform)) {
      return err(
        'INVALID_INPUT',
        `未対応のチャットプラットフォーム種別 (${String(platform)}) です。`,
      );
    }
    if (
      !Number.isInteger(sourceTimeZoneOffsetMinutes) ||
      sourceTimeZoneOffsetMinutes < MIN_TZ_OFFSET_MINUTES ||
      sourceTimeZoneOffsetMinutes > MAX_TZ_OFFSET_MINUTES
    ) {
      return err(
        'INVALID_INPUT',
        `タイムゾーンオフセットは ${MIN_TZ_OFFSET_MINUTES}〜${MAX_TZ_OFFSET_MINUTES} 分の整数である必要があります。`,
      );
    }

    const withoutBom = rawText.startsWith('\uFEFF') ? rawText.slice(1) : rawText;
    const normalized = withoutBom.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    if (normalized.trim().length === 0) {
      return err('INVALID_INPUT', '解析対象のチャットログテキストが空です。');
    }

    const lines = normalized.split('\n');
    const rawEntries = parsePlatformEntries(lines, platform, sourceTimeZoneOffsetMinutes);
    if (rawEntries.length === 0) {
      return err(
        'UNSUPPORTED_FORMAT',
        `プラットフォーム ${platform} として解釈可能な発言行が見つかりませんでした。`,
      );
    }

    const ordinalCounter = new Map<string, number>();
    const parsedMessages: ParsedChatMessage[] = [];

    for (const entry of rawEntries) {
      const slotKey = `${entry.occurredAtIso}\0${entry.senderRawName}`;
      const sameSecondOrdinal = ordinalCounter.get(slotKey) ?? 0;
      ordinalCounter.set(slotKey, sameSecondOrdinal + 1);

      const fingerprintInput = `${entry.occurredAtIso}\0${sameSecondOrdinal}\0${entry.senderRawName}\0${entry.bodyText}`;
      const digestRes = dualHashDigestEngine.computeDualHash(TEXT_ENCODER.encode(fingerprintInput));
      if (!digestRes.ok) {
        return digestRes;
      }

      parsedMessages.push({
        occurredAtIso: entry.occurredAtIso,
        sameSecondOrdinal,
        senderRawName: entry.senderRawName,
        bodyText: entry.bodyText,
        contentFingerprint: digestRes.value.sha256,
      });
    }

    return ok(parsedMessages);
  },

  diffAgainstExisting(existingMessages, incomingMessages, knownActors): Result<ChatDiffReport> {
    const existingByAnchor = new Map<string, ParsedChatMessage & { readonly messageId: string }>();
    for (const existing of existingMessages) {
      existingByAnchor.set(buildAnchorKey(existing), existing);
    }

    const incomingAnchors = new Set<string>();
    const newMessages: ParsedChatMessage[] = [];
    const tamperedCandidates: {
      readonly existingMessageId: string;
      readonly beforeText: string;
      readonly incomingText: string;
    }[] = [];
    let skippedDuplicateCount = 0;

    let minIncomingIso: string | null = null;
    let maxIncomingIso: string | null = null;

    for (const incoming of incomingMessages) {
      const anchor = buildAnchorKey(incoming);
      incomingAnchors.add(anchor);

      if (minIncomingIso === null || incoming.occurredAtIso < minIncomingIso) {
        minIncomingIso = incoming.occurredAtIso;
      }
      if (maxIncomingIso === null || incoming.occurredAtIso > maxIncomingIso) {
        maxIncomingIso = incoming.occurredAtIso;
      }

      const matchedExisting = existingByAnchor.get(anchor);
      if (!matchedExisting) {
        newMessages.push(incoming);
      } else if (matchedExisting.bodyText === incoming.bodyText) {
        skippedDuplicateCount += 1;
      } else {
        tamperedCandidates.push({
          existingMessageId: matchedExisting.messageId,
          beforeText: matchedExisting.bodyText,
          incomingText: incoming.bodyText,
        });
      }
    }

    const deletedCandidates: {
      readonly existingMessageId: string;
      readonly occurredAtIso: string;
      readonly bodyText: string;
    }[] = [];

    if (minIncomingIso !== null && maxIncomingIso !== null) {
      for (const existing of existingMessages) {
        const withinIncomingRange =
          existing.occurredAtIso >= minIncomingIso && existing.occurredAtIso <= maxIncomingIso;
        if (!withinIncomingRange) {
          continue;
        }
        if (!incomingAnchors.has(buildAnchorKey(existing))) {
          deletedCandidates.push({
            existingMessageId: existing.messageId,
            occurredAtIso: existing.occurredAtIso,
            bodyText: existing.bodyText,
          });
        }
      }
    }

    const seenSenders = new Set<string>();
    const aliasSuggestions: {
      readonly senderRawName: string;
      readonly suggestedActorId: string | null;
    }[] = [];

    for (const incoming of incomingMessages) {
      if (seenSenders.has(incoming.senderRawName)) {
        continue;
      }
      seenSenders.add(incoming.senderRawName);
      const normalizedSender = incoming.senderRawName.trim().toLowerCase();
      const matchedActor = knownActors.find((actor) =>
        actor.namesAndAliases.some((alias) => alias.trim().toLowerCase() === normalizedSender),
      );
      aliasSuggestions.push({
        senderRawName: incoming.senderRawName,
        suggestedActorId: matchedActor?.actorId ?? null,
      });
    }

    return ok({
      newMessages,
      skippedDuplicateCount,
      tamperedCandidates,
      deletedCandidates,
      aliasSuggestions,
    });
  },
};
