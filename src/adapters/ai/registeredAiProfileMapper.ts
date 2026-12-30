/**
 * Pure mapper: Vault UI RegisteredAiProfile -> canonical B-08 ByoAiProfile
 * 所属抽象層: pure-logic-boundary (adapters-ai)
 */
import type { RegisteredAiProfile } from '../contracts';
import type { ByoAiProfile } from './byoAiClient.contract';

export function toCanonicalByoAiProfile(profile: RegisteredAiProfile): ByoAiProfile | null {
  if (profile.kind === 'browser-local-rules') {
    return null;
  }
  const sharedTuning = {
    ...(profile.timeoutSeconds !== undefined ? { timeoutSeconds: profile.timeoutSeconds } : {}),
    ...(profile.temperature !== undefined ? { temperature: profile.temperature } : {}),
    ...(profile.maxTokens !== undefined ? { maxTokens: profile.maxTokens } : {}),
    ...(profile.toolCallMode !== undefined ? { toolCallMode: profile.toolCallMode } : {}),
    ...(profile.maxToolRounds !== undefined ? { maxToolRounds: profile.maxToolRounds } : {}),
    ...(profile.contextWindowMessages !== undefined
      ? { contextWindowMessages: profile.contextWindowMessages }
      : {}),
    ...(profile.customSystemNote !== undefined
      ? { customSystemNote: profile.customSystemNote }
      : {}),
  };
  if (profile.kind === 'local-openai') {
    return {
      profileId: profile.id,
      transport: 'browser-direct-local',
      provider: 'openai-compatible',
      endpointUrl: profile.baseUrl,
      model: profile.model,
      ...(profile.apiKey && profile.apiKey.trim().length > 0
        ? { apiKey: profile.apiKey.trim() }
        : {}),
      ...sharedTuning,
    };
  }
  return {
    profileId: profile.id,
    transport: 'zero-log-relay',
    provider: 'openai-compatible',
    endpointUrl: profile.baseUrl,
    model: profile.model,
    apiKey: profile.apiKey?.trim() ?? '',
    ...sharedTuning,
  };
}
