import { describe, expect, it } from 'vitest';
import {
  sampleCsvTemplate,
  deriveAppKey,
  mapHeaders,
  parseCsv,
  parseDate,
  detectDateOrder,
  parseImportCsv,
  parseNumber,
  sanitizeCsvCell,
  toCsv,
} from '../src/backend/csvImport';

describe('parseCsv', () => {
  it('handles quotes, escaped quotes, embedded commas/newlines, CRLF and BOM', () => {
    const rows = parseCsv('﻿a,b,c\r\n"x, y","he said ""hi""","line1\nline2"\r\n\r\n1,2,3');
    expect(rows).toEqual([
      ['a', 'b', 'c'],
      ['x, y', 'he said "hi"', 'line1\nline2'],
      ['1', '2', '3'],
    ]);
  });

  it('detects semicolon-delimited exports', () => {
    expect(parseCsv('name;vendor;cost\nA;B;1,5')).toEqual([['name', 'vendor', 'cost'], ['A', 'B', '1,5']]);
  });
});

describe('header aliases', () => {
  it('maps common export headers case-insensitively', () => {
    const { mapping, unknown } = mapHeaders(['App Name', 'VENDOR', 'Renewal Date', 'Monthly Cost', 'License Tier', 'Billing Period', 'Add-on Key', 'Random']);
    expect([...mapping.values()]).toEqual(['name', 'vendor', 'expirationDate', 'monthlyCost', 'licenseTier', 'billingCycle', 'appKey']);
    expect(unknown).toEqual(['Random']);
  });

  it('imports rows using aliased headers', () => {
    const out = parseImportCsv('App Name,Partner,Expiry Date,Annual Cost,Edition,Billing Cycle\nScriptRunner,Adaptavist,2027-01-18,"14,200.00",500 Users (Annual),Annually');
    expect(out.issues).toEqual([]);
    expect(out.rows[0]).toMatchObject({
      name: 'ScriptRunner',
      vendor: 'Adaptavist',
      expirationDate: '2027-01-18',
      currentAnnualCost: 14200,
      billingCycle: 'annual',
      billableSeats: 500,
      appKey: 'adaptavist::scriptrunner',
    });
  });

  it('rejects files missing required columns', () => {
    const out = parseImportCsv('foo,bar\n1,2');
    expect(out.rows).toHaveLength(0);
    expect(out.issues[0]).toMatchObject({ row: 0, level: 'error' });
    expect(out.issues[0].message).toMatch(/name/);
  });
});

describe('row validation', () => {
  it('warns on invalid dates and leaves the date undefined so existing values are kept', () => {
    const out = parseImportCsv('name,vendor,cost,billingCycle,expirationDate\nA,V,100,annual,2027-02-30\nB,V,100,annual,next tuesday\nC,V,100,annual,18/01/2027');
    expect(out.rows).toHaveLength(3);
    expect(out.rows[0].expirationDate).toBeUndefined();
    expect(out.rows[1].expirationDate).toBeUndefined();
    expect(out.rows[2].expirationDate).toBe('2027-01-18');
    expect(out.issues.filter((i) => i.level === 'warning' && /expiration date/.test(i.message))).toHaveLength(2);
  });

  it('skips rows with errors without failing the import', () => {
    const out = parseImportCsv('name,vendor,cost,billingCycle\n,V,1,annual\nA,V,abc,annual\nB,V,10,weekly\nC,V,10,annual');
    expect(out.rows.map((r) => r.name)).toEqual(['C']);
    expect(out.issues.filter((i) => i.level === 'error').map((i) => i.row)).toEqual([1, 2, 3]);
  });

  it('normalises monthly costs to annual (×12)', () => {
    const viaCycle = parseImportCsv('name,vendor,cost,billingCycle\nA,V,540,monthly');
    expect(viaCycle.rows[0].currentAnnualCost).toBe(6480);
    const viaHeader = parseImportCsv('name,vendor,monthly cost\nA,V,$45.50');
    expect(viaHeader.rows[0]).toMatchObject({ billingCycle: 'monthly', currentAnnualCost: 546 });
  });

  it('treats free apps as $0 without seats', () => {
    const out = parseImportCsv('name,vendor,cost,billingCycle,licenseTier\nA,V,0,free,Free');
    expect(out.rows[0]).toMatchObject({ billingCycle: 'free', currentAnnualCost: 0, billableSeats: null });
  });

  it('derives a deterministic key from vendor and name when appKey is missing', () => {
    expect(deriveAppKey('Adaptavist', 'ScriptRunner for Confluence')).toBe('adaptavist::scriptrunner-for-confluence');
    expect(deriveAppKey(' Adaptavist ', 'ScriptRunner  for Confluence!')).toBe('adaptavist::scriptrunner-for-confluence');
  });

  it('collapses duplicate keys, last row wins', () => {
    const out = parseImportCsv('name,vendor,cost,billingCycle\nA,V,1,annual\nA,V,2,annual');
    expect(out.rows).toHaveLength(1);
    expect(out.rows[0].currentAnnualCost).toBe(2);
    expect(out.issues.some((i) => /duplicate/.test(i.message))).toBe(true);
  });

  it('parses the built-in sample template cleanly', () => {
    const out = parseImportCsv(sampleCsvTemplate('confluence'));
    expect(out.issues.filter((i) => i.level === 'error')).toEqual([]);
    expect(out.rows).toHaveLength(5);
    expect(out.rows[0].appKey).toBe('com.onresolve.confluence.groovy.groovyrunner');
    expect(out.rows[2]).toMatchObject({ billingCycle: 'monthly', currentAnnualCost: 6480, updateStatus: 'Connect -> Forge Migration' });
  });
});

describe('value parsers', () => {
  it('parses numbers in several formats', () => {
    expect(parseNumber('14,200')).toBe(14200);
    expect(parseNumber('€1.234,56')).toBe(1234.56);
    expect(parseNumber('540,5')).toBe(540.5);
    expect(parseNumber('')).toBeNull();
  });
  it('parses dates and rejects impossible ones', () => {
    expect(parseDate('2027-1-5')).toBe('2027-01-05');
    expect(parseDate('2027-01-18T00:00:00Z')).toBe('2027-01-18');
    expect(parseDate('2027-13-01')).toBeNull();
    expect(parseDate('2026-02-29')).toBeNull();
  });
});

describe('CSV export formula-injection protection', () => {
  it('prefixes cells starting with = + - @ with a single quote', () => {
    expect(sanitizeCsvCell('=HYPERLINK("http://x")')).toBe(`'=HYPERLINK("http://x")`);
    expect(sanitizeCsvCell('+1')).toBe("'+1");
    expect(sanitizeCsvCell('-cmd')).toBe("'-cmd");
    expect(sanitizeCsvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(sanitizeCsvCell('Safe')).toBe('Safe');
    expect(sanitizeCsvCell(null)).toBe('');
  });

  it('sanitises and quotes cells in generated CSV', () => {
    const csv = toCsv(['name', 'notes'], [['=1+1', 'a, "b"']]);
    expect(csv).toBe(`name,notes\r\n'=1+1,"a, ""b"""\r\n`);
    // Round trip keeps the neutralised value.
    expect(parseCsv(csv)[1]).toEqual(["'=1+1", 'a, "b"']);
  });
});

describe('app version column', () => {
  it('maps version header aliases and strips a leading "v"', () => {
    for (const header of ['Version', 'App Version', 'Installed Version', 'currentVersion']) {
      const out = parseImportCsv(`name,vendor,cost,billingCycle,${header}\nA,V,100,annual,v8.42.0`);
      expect(out.rows[0].appVersion).toBe('8.42.0');
    }
  });

  it('leaves appVersion undefined when the column is absent or empty', () => {
    expect(parseImportCsv('name,vendor,cost,billingCycle\nA,V,100,annual').rows[0].appVersion).toBeUndefined();
    expect(parseImportCsv('name,vendor,cost,billingCycle,version\nA,V,100,annual,').rows[0].appVersion).toBeUndefined();
  });

  it('warns on versions without digits but keeps the text', () => {
    const out = parseImportCsv('name,vendor,cost,billingCycle,version\nA,V,100,annual,latest');
    expect(out.rows[0].appVersion).toBe('latest');
    expect(out.issues.some((i) => /no digits/.test(i.message))).toBe(true);
  });

  it('includes the version in exports', () => {
    expect(sampleCsvTemplate('confluence').split('\r\n')[0]).toContain('version');
    expect(sampleCsvTemplate('jira').split('\r\n')[0]).toContain('version');
  });
});

describe('date formats', () => {
  it('parses numeric dates with 2-digit years and both orders', () => {
    expect(parseDate('3/31/27')).toBe('2027-03-31');
    expect(parseDate('31.03.2027')).toBe('2027-03-31');
    expect(parseDate('3/4/27', 'mdy')).toBe('2027-03-04');
    expect(parseDate('3/4/27', 'dmy')).toBe('2027-04-03');
    expect(parseDate('Mar 31, 2027')).toBe('2027-03-31');
    expect(parseDate('31 March 2027')).toBe('2027-03-31');
    expect(parseDate('2/30/27')).toBeNull();
  });

  it('detects the day/month order for the whole file', () => {
    expect(detectDateOrder(['3/31/27', '1/1/27'])).toEqual({ order: 'mdy', guessed: false });
    expect(detectDateOrder(['31/03/2027', '04/05/2027'])).toEqual({ order: 'dmy', guessed: false });
    expect(detectDateOrder(['1/2/27'])).toEqual({ order: 'mdy', guessed: true });
    expect(detectDateOrder(['01.02.2027'])).toEqual({ order: 'dmy', guessed: true });
  });

  it('imports an admin-console style file: M/D/YY dates and "na"', () => {
    const csv = [
      'appKey,name,vendor,version,category,licenseTier,billingCycle,expirationDate,cost,platform,updateStatus',
      ',Excel for Confluence,Appfire,2.7.0,,1400 Users (Annual),annual,3/31/27,4122,Connect,Update Available',
      ',PlantUML Bundle,Warsaw Dynamics,1.1.36-AC,,1400 Users (Annual),,1/1/27,0,Connect,Update Available',
      ',Scroll Exporter Extensions,K15t,6.4.0,,1400 Users (Annual),,na,0,,Update Available',
    ].join('\n');
    const out = parseImportCsv(csv);
    expect(out.rows.map((r) => r.expirationDate)).toEqual(['2027-03-31', '2027-01-01', null]);
    expect(out.issues.filter((i) => /date/i.test(i.message))).toEqual([]);
  });
});
