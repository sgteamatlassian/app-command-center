import { describe, expect, it } from 'vitest';
import { STORAGE_KEYS, isProduct, productKeys } from '../src/shared/types';
import { parseImportCsv, sampleCsvTemplate } from '../src/backend/csvImport';
import { buildSampleData } from '../src/backend/sampleData';

const NOW = new Date('2026-12-18T10:00:00Z');

describe('separate Confluence and Jira command centers', () => {
  it('keeps the original keys for Confluence so existing data stays put', () => {
    expect(productKeys('confluence')).toEqual({
      appPrefix: STORAGE_KEYS.appPrefix,
      settings: STORAGE_KEYS.settings,
      importHistory: STORAGE_KEYS.importHistory,
    });
  });

  it('gives Jira its own keys that a Confluence prefix query cannot match', () => {
    const jira = productKeys('jira');
    expect(jira.appPrefix).toBe('jira:app:');
    expect(jira.appPrefix.startsWith(productKeys('confluence').appPrefix)).toBe(false);
    expect(jira.settings).not.toBe(STORAGE_KEYS.settings);
    expect(jira.importHistory).not.toBe(STORAGE_KEYS.importHistory);
  });

  it('only accepts the two known products', () => {
    expect(isProduct('jira')).toBe(true);
    expect(isProduct('confluence')).toBe(true);
    expect(isProduct('bitbucket')).toBe(false);
    expect(isProduct(undefined)).toBe(false);
  });

  it('has a distinct sample inventory per product with unique keys', () => {
    const conf = buildSampleData('confluence', NOW, 'sample-1');
    const jira = buildSampleData('jira', NOW, 'sample-1');
    expect(conf.length).toBe(38);
    expect(jira.length).toBeGreaterThan(20);
    expect(new Set(jira.map((a) => a.appKey)).size).toBe(jira.length);
    expect(jira.some((a) => a.name === 'ScriptRunner for Jira')).toBe(true);
    expect(jira.some((a) => !a.visible)).toBe(true);
  });

  it('ships a Jira CSV template that imports cleanly', () => {
    const out = parseImportCsv(sampleCsvTemplate('jira'));
    expect(out.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(out.rows.map((r) => r.name)).toContain('ScriptRunner for Jira');
  });
});
