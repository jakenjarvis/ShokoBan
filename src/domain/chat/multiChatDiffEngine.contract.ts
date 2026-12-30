/**
 * IF契約 D-11: MultiChatDiffEngine (Rev.2)
 * 参照IF定義書: docs/interfaces/D11-multi-chat-diff-engine.md
 * 所属抽象層: pure-logic-boundary (domain-chat)
 */
import type { Result } from '../common/contracts';

export type ChatPlatformKind =
  | 'line'
  | 'sms'
  | 'google-chat'
  | 'slack'
  | 'discord'
  | 'teams'
  | 'x-dm'
  | 'instagram-dm'
  | 'email'
  | 'csv'
  | 'generic-csv'
  | 'other';

export interface ParsedChatMessage {
  readonly occurredAtIso: string;
  readonly sameSecondOrdinal: number;
  readonly senderRawName: string;
  readonly bodyText: string;
  readonly contentFingerprint: string;
}

export interface ChatDiffReport {
  readonly newMessages: readonly ParsedChatMessage[];
  readonly skippedDuplicateCount: number;
  readonly tamperedCandidates: readonly {
    readonly existingMessageId: string;
    readonly beforeText: string;
    readonly incomingText: string;
  }[];
  readonly deletedCandidates: readonly {
    readonly existingMessageId: string;
    readonly occurredAtIso: string;
    readonly bodyText: string;
  }[];
  readonly aliasSuggestions: readonly {
    readonly senderRawName: string;
    readonly suggestedActorId: string | null;
  }[];
}

export interface MultiChatDiffEngine {
  parseTranscript(
    rawText: string,
    platform: ChatPlatformKind,
    sourceTimeZoneOffsetMinutes: number,
  ): Result<readonly ParsedChatMessage[]>;
  diffAgainstExisting(
    existingMessages: readonly (ParsedChatMessage & { readonly messageId: string })[],
    incomingMessages: readonly ParsedChatMessage[],
    knownActors: readonly {
      readonly actorId: string;
      readonly namesAndAliases: readonly string[];
    }[],
  ): Result<ChatDiffReport>;
}
