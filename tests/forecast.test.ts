import { describe, expect, it } from 'vitest';
import {
  alertThresholdFor,
  appsInScope,
  buildForecast,
  categoryBreakdown,
  computeKpis,
  daysUntilExpiry,
  marketplaceAnnualEquivalent,
  monthlyToAnnual,
  renewalMonthIndexes,
  sydneyRolloverInstant,
  tierCrossingMonth,
} from '../src/shared/forecast';
import { DEFAULT_SETTINGS, type AppSubscriptionRecord, type ForecastSettings } from '../src/shared/types';

const NOW = new Date('2026-12-14T07:14:00Z'); // Dec 14 2026, 18:14 AEDT

function app(o: Partial<AppSubscriptionRecord>): AppSubscriptionRecord {
  return {
    appKey: o.name ?? 'k',
    name: 'App',
    vendor: 'V',
    category: 'Other',
    platform: 'Forge',
    status: 'Active',
    licenseTier: '500 Users',
    billableSeats: 500,
    billingCycle: 'annual',
    expirationDate: '2027-03-01',
    updateStatus: 'Up to Date',
    currentAnnualCost: 1000,
    projectedTierJumpCost: 0,
    costCenter: '',
    owner: '',
    notes: '',
    visible: true,
    visibilityLocked: false,
    firstSeenImportId: 'x',
    lastUpdatedImportId: 'x',
    updatedAt: NOW.toISOString(),
    ...o,
  };
}

const settings = (o: Partial<ForecastSettings> = {}): ForecastSettings => ({ ...DEFAULT_SETTINGS, ...o });

describe('Australia/Sydney rollover', () => {
  it('uses AEDT (UTC+11) in summer and AEST (UTC+10) in winter', () => {
    expect(sydneyRolloverInstant('2027-01-18')!.toISOString()).toBe('2027-01-17T13:00:00.000Z');
    expect(sydneyRolloverInstant('2027-07-01')!.toISOString()).toBe('2027-06-30T14:00:00.000Z');
  });

  it('handles the DST start day (first Sunday of October)', () => {
    // Midnight on 4 Oct 2026 is still AEST; the clocks jump at 02:00.
    expect(sydneyRolloverInstant('2026-10-04')!.toISOString()).toBe('2026-10-03T14:00:00.000Z');
    expect(sydneyRolloverInstant('2026-10-05')!.toISOString()).toBe('2026-10-04T13:00:00.000Z');
  });

  it('handles the DST end day (first Sunday of April)', () => {
    // Midnight on 4 Apr 2027 is still AEDT; clocks fall back at 03:00.
    expect(sydneyRolloverInstant('2027-04-04')!.toISOString()).toBe('2027-04-03T13:00:00.000Z');
    expect(sydneyRolloverInstant('2027-04-05')!.toISOString()).toBe('2027-04-04T14:00:00.000Z');
  });

  it('counts down to the Sydney rollover instant, not UTC midnight', () => {
    // 2027-01-18 rolls over at 2027-01-17T13:00Z.
    expect(daysUntilExpiry('2027-01-18', new Date('2027-01-17T12:59:59Z'))).toBe(1);
    expect(daysUntilExpiry('2027-01-18', new Date('2027-01-17T13:00:00Z'))).toBe(0);
    expect(daysUntilExpiry('2027-01-18', new Date('2027-01-18T05:00:00Z'))).toBe(0); // 18 Jan in both zones: rolled over 16h ago
    expect(daysUntilExpiry('2027-01-18', new Date('2027-01-16T13:00:00Z'))).toBe(1);
    expect(daysUntilExpiry('2027-01-18', new Date('2027-01-16T12:59:00Z'))).toBe(2);
    expect(daysUntilExpiry('2027-01-10', new Date('2027-01-17T13:00:00Z'))).toBe(-8); // rolled over 2027-01-09T13:00Z
  });

  it('returns null for missing or invalid dates', () => {
    expect(daysUntilExpiry(null, NOW)).toBeNull();
    expect(daysUntilExpiry('2027-02-30', NOW)).toBeNull();
  });

  it('maps days to 90/60/30 alert thresholds', () => {
    expect([alertThresholdFor(120), alertThresholdFor(90), alertThresholdFor(61), alertThresholdFor(60), alertThresholdFor(31), alertThresholdFor(30), alertThresholdFor(1), alertThresholdFor(0), alertThresholdFor(null)])
      .toEqual([null, 90, 90, 60, 60, 30, 30, 0, null]);
  });
});

describe('cost helpers', () => {
  it('annualises monthly costs and exposes the Marketplace 10× annual equivalent', () => {
    expect(monthlyToAnnual(540)).toBe(6480);
    expect(marketplaceAnnualEquivalent(540)).toBe(5400);
  });
});

describe('KPI scope', () => {
  const apps = [
    app({ name: 'Visible paid', currentAnnualCost: 1000, category: 'Productivity' }),
    app({ name: 'Hidden paid', currentAnnualCost: 5000, visible: false, category: 'Productivity' }),
    app({ name: 'Visible free', currentAnnualCost: 0, billingCycle: 'free', billableSeats: null, expirationDate: null, status: 'Free' }),
    app({ name: 'Hidden free', currentAnnualCost: 0, billingCycle: 'free', billableSeats: null, expirationDate: null, status: 'Free', visible: false }),
  ];

  it('visible_only includes visible apps (paid and free) and excludes hidden ones', () => {
    expect(appsInScope(apps, 'visible_only').map((a) => a.name)).toEqual(['Visible paid', 'Visible free']);
    const k = computeKpis(apps, settings({ kpiScope: 'visible_only' }), NOW);
    expect(k).toMatchObject({ totalApps: 2, paidCount: 1, freeCount: 1, currentAnnualSpend: 1000, annualForecast: 1000, excludesHidden: true });
  });

  it('all_paid includes hidden paid apps and excludes free ones', () => {
    expect(appsInScope(apps, 'all_paid').map((a) => a.name)).toEqual(['Visible paid', 'Hidden paid']);
    const k = computeKpis(apps, settings({ kpiScope: 'all_paid' }), NOW);
    expect(k).toMatchObject({ totalApps: 2, paidCount: 2, freeCount: 0, currentAnnualSpend: 6000, annualForecast: 6000, excludesHidden: false });
  });

  it('category breakdown respects scope', () => {
    expect(categoryBreakdown(apps, 'visible_only').find((s) => s.category === 'Productivity')!.cost).toBe(1000);
    expect(categoryBreakdown(apps, 'all_paid').find((s) => s.category === 'Productivity')!.cost).toBe(6000);
  });

  it('counts renewals in the next 60 days and compliance actions', () => {
    const k = computeKpis(
      [
        app({ name: 'Soon', expirationDate: '2027-01-20', currentAnnualCost: 300 }),
        app({ name: 'Later', expirationDate: '2027-06-01' }),
        app({ name: 'Expired', expirationDate: '2026-12-01' }),
        app({ name: 'Scope', updateStatus: 'Scope Update Pending' }),
        app({ name: 'Mig', updateStatus: 'Connect -> Forge Migration', platform: 'Connect' }),
      ],
      settings(),
      NOW,
    );
    expect(k.renewals60Count).toBe(1);
    expect(k.renewals60Value).toBe(300);
    expect(k.nextRenewal).toMatchObject({ name: 'Soon', date: '2027-01-20' });
    expect(k.scopeApprovals).toBe(1);
    expect(k.connectMigrations).toBe(1);
    expect(k.complianceActions).toBe(2);
  });
});

describe('12-month forecast', () => {
  it('places annual renewals in their month and spreads monthly subscriptions', () => {
    const f = buildForecast(
      [
        app({ name: 'Annual', expirationDate: '2027-03-15', currentAnnualCost: 1200 }),
        app({ name: 'Monthly', billingCycle: 'monthly', currentAnnualCost: 600 }),
      ],
      settings({ monthlySeatGrowthPct: 0 }),
      12,
      NOW,
    );
    expect(f.months[0].monthKey).toBe('2026-12');
    expect(f.months[3]).toMatchObject({ monthKey: '2027-03', baseRenewalCost: 1250, renewals: ['Annual'] });
    expect(f.months[1].baseRenewalCost).toBe(50);
    expect(f.total).toBe(1800);
    expect(f.months[11].cumulativeSpend).toBe(1800);
  });

  it('rolls lapsed annual licences to their next anniversary and repeats over 24 months', () => {
    expect(renewalMonthIndexes('2026-11-30', { year: 2026, month: 11 }, 24)).toEqual([11, 23]);
    expect(renewalMonthIndexes('2027-02-01', { year: 2026, month: 11 }, 24)).toEqual([2, 14]);
  });

  it('adds tier jump costs to renewals after the user threshold is crossed', () => {
    // 450 users at +1.5%/mo: 450*1.015^7 = 499.4, 450*1.015^8 = 506.9 -> crosses 500 in month 8 (Aug 2027).
    const s = settings({ currentBillableUsers: 450, monthlySeatGrowthPct: 1.5, tierStepThresholdUsers: 500 });
    expect(tierCrossingMonth(s, 12)).toBe(8);
    const f = buildForecast(
      [
        app({ name: 'Before', expirationDate: '2027-03-10', currentAnnualCost: 1000, projectedTierJumpCost: 400 }),
        app({ name: 'After', expirationDate: '2027-09-10', currentAnnualCost: 1000, projectedTierJumpCost: 400 }),
        app({ name: 'Site-wide', expirationDate: '2027-09-10', currentAnnualCost: 1000, projectedTierJumpCost: 400, billableSeats: null }),
        app({ name: 'Monthly', billingCycle: 'monthly', currentAnnualCost: 1200, projectedTierJumpCost: 600 }),
      ],
      s,
      12,
      NOW,
    );
    expect(f.months[3].tierJumpCost).toBe(0); // Mar 2027: Before renews before the crossing
    expect(f.months[9].tierJumpCost).toBe(450); // Sep 2027: After (+400) + monthly (+50); site-wide unaffected
    expect(f.months[8].tierJumpCost).toBe(50); // Aug 2027: monthly app starts paying the jump
    expect(f.months[7].tierJumpCost).toBe(0);
    expect(f.totalTierJump).toBe(400 + 50 * 4);
  });

  it('projects no tier jump when already above the threshold or with no growth', () => {
    expect(tierCrossingMonth(settings({ currentBillableUsers: 600, tierStepThresholdUsers: 500 }), 12)).toBeNull();
    expect(tierCrossingMonth(settings({ monthlySeatGrowthPct: 0 }), 12)).toBeNull();
  });

  it('excludes hidden apps from the forecast in visible_only scope but includes them in all_paid', () => {
    const apps = [app({ name: 'Hidden', visible: false, currentAnnualCost: 999, expirationDate: '2027-02-01' })];
    expect(buildForecast(apps, settings({ kpiScope: 'visible_only' }), 12, NOW).total).toBe(0);
    expect(buildForecast(apps, settings({ kpiScope: 'all_paid' }), 12, NOW).total).toBe(999);
  });

  it('starts the forecast in the current Sydney month', () => {
    // 2026-12-31T14:00Z is already 1 Jan 2027 in Sydney.
    const f = buildForecast([], settings(), 6, new Date('2026-12-31T14:00:00Z'));
    expect(f.months[0].monthKey).toBe('2027-01');
  });
});
