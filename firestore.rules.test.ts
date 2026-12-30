/**
 * Phase 0/5 Security TDD: Verify firestore.rules covers all Eight Pillars and Dirty Dozen invariants.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');

describe('Firestore Security Rules — Dirty Dozen & Eight Pillars Audit', () => {
  it('final production firestore.rules exists and starts with default-deny catch-all', () => {
    expect(fs.existsSync(rulesPath)).toBe(true);
    const rules = fs.readFileSync(rulesPath, 'utf-8');
    expect(rules).toContain("rules_version = '2';");
    expect(rules).toMatch(/match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  });

  it('enforces owner-only hosted instance lock without deleting /system/instanceConfig', () => {
    const rules = fs.readFileSync(rulesPath, 'utf-8');
    expect(rules).toContain('match /system/instanceConfig');
    expect(rules).toContain('allow delete: if false;');
    expect(rules).toContain('get(instanceConfigPath()).data.ownerUid == request.auth.uid');
    expect(rules).toContain('request.auth.token.email_verified == true');
  });

  it('enforces strict path ID regex, size limits, server timestamp, and hasOnly anti-shadow-field gates', () => {
    const rules = fs.readFileSync(rulesPath, 'utf-8');
    expect(rules).toContain("id.matches('^[a-zA-Z0-9_\\\\-]+$')");
    expect(rules).toContain('data.ciphertextBase64.size() <= 750000');
    expect(rules).toContain('incoming().createdAt == request.time');
    expect(rules).toContain('incoming().updatedAt == request.time');
    expect(rules).toContain('affectedKeys().hasOnly(');
  });

  it('blocks share listing and restricts guest share updates strictly to monotonic +1 viewCount', () => {
    const rules = fs.readFileSync(rulesPath, 'utf-8');
    expect(rules).toContain('match /shares/{shareId}');
    expect(rules).toMatch(/match \/shares\/\{shareId\}[\s\S]*?allow list: if false;/);
    expect(rules).toContain('incoming().viewCount == existing().viewCount + 1');
    expect(rules).toContain('existing().revoked == false');
  });
});
