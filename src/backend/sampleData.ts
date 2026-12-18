// Realistic demo dataset so the command center renders meaningfully before the first CSV upload.
// Expiration dates are generated relative to "now" so the demo never goes stale.

import type { AppCategory, AppPlatform, AppSubscriptionRecord, BillingCycle, Product, UpdateStatus } from '../shared/types';
import { deriveAppKey } from './csvImport';
import { round2 } from '../shared/forecast';

type Row = [
  name: string,
  vendor: string,
  category: AppCategory,
  platform: AppPlatform,
  tier: string,
  seats: number | null,
  cycle: BillingCycle,
  daysToExpiry: number | null,
  annualCost: number,
  update: UpdateStatus,
  costCenter: string,
  owner: string,
  visible: boolean,
];

const CONFLUENCE_ROWS: Row[] = [
  ['ScriptRunner for Confluence', 'Adaptavist', 'Utilities & Admin', 'Forge', '500 Users (Annual)', 500, 'annual', 35, 14200, 'Scope Update Pending', 'IT Ops', 'Marcus D.', true],
  ['draw.io Diagrams for Confluence', 'draw.io', 'Diagramming & Design', 'Forge', '500 Users (Annual)', 500, 'annual', 79, 8150, 'Up to Date', 'Engineering', 'Priya S.', true],
  ['Gliffy Diagrams for Confluence', 'Gliffy', 'Diagramming & Design', 'Connect', '500 Users (Annual)', 500, 'annual', 142, 5400, 'Connect -> Forge Migration', 'Engineering', 'Priya S.', true],
  ['Comala Document Management', 'Appfire', 'Security & Compliance', 'Connect', '500 Users (Monthly)', 500, 'monthly', 22, 6480, 'Connect -> Forge Migration', 'Quality', 'Elena R.', true],
  ['Table Filter, Charts & Spreadsheets', 'Stiltsoft', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 198, 6900, 'Update Available', 'Finance', 'Jonas K.', true],
  ['Refined for Confluence', 'Refined', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 251, 9800, 'Up to Date', 'Marketing', 'Sofia L.', true],
  ['Scroll PDF Exporter', 'K15t', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 57, 4200, 'Up to Date', 'Documentation', 'Lukas B.', true],
  ['Scroll Viewport', 'K15t', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 57, 7600, 'Scope Update Pending', 'Documentation', 'Lukas B.', true],
  ['Scroll Translations', 'K15t', 'Productivity', 'Connect', '500 Users (Annual)', 500, 'annual', 310, 3900, 'Connect -> Forge Migration', 'Documentation', 'Lukas B.', true],
  ['Balsamiq Wireframes for Confluence', 'Balsamiq', 'Diagramming & Design', 'Forge', '500 Users (Annual)', 500, 'annual', 120, 3100, 'Up to Date', 'Product', 'Hannah W.', true],
  ['Lucidchart Diagrams Connector', 'Lucid Software', 'Diagramming & Design', 'Connect', 'Site-wide', null, 'free', null, 0, 'Up to Date', 'Product', '', false],
  ['Miro for Confluence', 'Miro', 'Diagramming & Design', 'Forge', 'Site-wide', null, 'free', null, 0, 'Up to Date', 'Product', '', false],
  ['Team Calendars Extension', 'Appfire', 'Project Management', 'Forge', '500 Users (Annual)', 500, 'annual', 16, 2750, 'Up to Date', 'PMO', 'Ines T.', true],
  ['Roadmap Planner Pro', 'Avisi', 'Project Management', 'Connect', '500 Users (Monthly)', 500, 'monthly', 12, 3360, 'Scope Update Pending', 'PMO', 'Ines T.', true],
  ['Jira Issue Macro Plus', 'Bitvoodoo', 'Project Management', 'Forge', '500 Users (Annual)', 500, 'annual', 265, 1850, 'Up to Date', 'PMO', 'Ines T.', true],
  ['Content Formatting Macros', 'Adaptavist', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 88, 2400, 'Update Available', 'IT Ops', 'Marcus D.', true],
  ['Better Content Archiving', 'Midori', 'Utilities & Admin', 'Connect', '500 Users (Annual)', 500, 'annual', 45, 3650, 'Connect -> Forge Migration', 'IT Ops', 'Marcus D.', true],
  ['Space Admin Tools', 'Example Labs', 'Utilities & Admin', 'Forge', 'Site-wide', null, 'annual', 175, 1200, 'Up to Date', 'IT Ops', 'Marcus D.', true],
  ['Permission Inspector', 'Sweet Apps', 'Security & Compliance', 'Forge', '500 Users (Annual)', 500, 'annual', 70, 2950, 'Scope Update Pending', 'Security', 'Omar F.', true],
  ['Audit Log Exporter', 'Sweet Apps', 'Security & Compliance', 'Forge', '500 Users (Annual)', 500, 'annual', 220, 2100, 'Up to Date', 'Security', 'Omar F.', true],
  ['Secret Scanner for Confluence', 'Nightfall', 'Security & Compliance', 'Connect', 'Site-wide', null, 'annual', 95, 5200, 'Connect -> Forge Migration', 'Security', 'Omar F.', true],
  ['Page Approval Workflows', 'Appfire', 'Security & Compliance', 'Forge', '500 Users (Annual)', 500, 'annual', 300, 4800, 'Up to Date', 'Quality', 'Elena R.', true],
  ['Translation for Confluence', 'Lingo Labs', 'Productivity', 'Forge', '500 Users (Monthly)', 500, 'monthly', 9, 2160, 'Up to Date', 'Marketing', 'Sofia L.', true],
  ['Advanced Tables', 'Example Labs', 'Productivity', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Emoji Reactions', 'Example Labs', 'Other', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Handy Macros', 'Bitvoodoo', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 160, 2300, 'Up to Date', 'Documentation', 'Lukas B.', true],
  ['Mermaid Diagrams Lite', 'Example Vendor', 'Diagramming & Design', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Survey & Vote Macros', 'Example Labs', 'Other', 'Connect', 'Free', null, 'free', null, 0, 'Connect -> Forge Migration', '', '', false],
  ['Page Tree Navigator', 'Example Labs', 'Utilities & Admin', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Excalidraw for Confluence', 'Example Vendor', 'Diagramming & Design', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Gantt Charts for Confluence', 'Example Labs', 'Project Management', 'Forge', '500 Users (Annual)', 500, 'annual', 33, 3900, 'Update Available', 'PMO', 'Ines T.', true],
  ['Meeting Notes Automation', 'Example Labs', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 210, 2600, 'Up to Date', 'Operations', 'Hannah W.', true],
  ['Knowledge Base Analytics', 'Example Analytics', 'Utilities & Admin', 'Forge', '500 Users (Annual)', 500, 'annual', 130, 4400, 'Up to Date', 'Operations', 'Hannah W.', true],
  ['Glossary for Confluence', 'Example Labs', 'Productivity', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Status Page Embed', 'Example Vendor', 'Other', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Compliance Checklist', 'Example Compliance', 'Security & Compliance', 'Forge', '500 Users (Annual)', 500, 'annual', -4, 1750, 'Up to Date', 'Quality', 'Elena R.', true],
  ['Org Chart for Confluence', 'Example HR Tools', 'Other', 'Connect', '500 Users (Annual)', 500, 'annual', 285, 2200, 'Connect -> Forge Migration', 'HR', 'Nora P.', true],
  ['Video Embed Pro', 'Example Media', 'Other', 'Forge', '500 Users (Monthly)', 500, 'monthly', 18, 1440, 'Up to Date', 'Marketing', 'Sofia L.', true],
];

const JIRA_ROWS: Row[] = [
  ['ScriptRunner for Jira', 'Adaptavist', 'Utilities & Admin', 'Forge', '500 Users (Annual)', 500, 'annual', 41, 18900, 'Scope Update Pending', 'IT Ops', 'Marcus D.', true],
  ['Tempo Timesheets', 'Tempo Software', 'Project Management', 'Connect', '500 Users (Annual)', 500, 'annual', 64, 21400, 'Connect -> Forge Migration', 'Finance', 'Jonas K.', true],
  ['Structure by Tempo', 'Tempo Software', 'Project Management', 'Forge', '500 Users (Annual)', 500, 'annual', 64, 9600, 'Up to Date', 'PMO', 'Ines T.', true],
  ['BigPicture Project Management', 'Appfire', 'Project Management', 'Connect', '500 Users (Monthly)', 500, 'monthly', 19, 11760, 'Connect -> Forge Migration', 'PMO', 'Ines T.', true],
  ['Jira Misc Workflow Extensions', 'Appfire', 'Utilities & Admin', 'Forge', '500 Users (Annual)', 500, 'annual', 150, 5200, 'Update Available', 'IT Ops', 'Marcus D.', true],
  ['Xray Test Management', 'Xblend', 'Project Management', 'Forge', '500 Users (Annual)', 500, 'annual', 92, 12300, 'Up to Date', 'Engineering', 'Priya S.', true],
  ['eazyBI Reports and Charts', 'eazyBI', 'Productivity', 'Connect', '500 Users (Annual)', 500, 'annual', 205, 8400, 'Connect -> Forge Migration', 'Finance', 'Jonas K.', true],
  ['Elements Connect', 'Elements', 'Utilities & Admin', 'Forge', '500 Users (Annual)', 500, 'annual', 33, 6100, 'Scope Update Pending', 'IT Ops', 'Marcus D.', true],
  ['Deep Clone for Jira', 'codefortynine', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 118, 2900, 'Up to Date', 'PMO', 'Ines T.', true],
  ['Time in Status', 'OBSS', 'Productivity', 'Forge', '500 Users (Monthly)', 500, 'monthly', 11, 3120, 'Up to Date', 'Operations', 'Hannah W.', true],
  ['Better PDF Exporter for Jira', 'Midori', 'Productivity', 'Connect', '500 Users (Annual)', 500, 'annual', 240, 3700, 'Update Available', 'Documentation', 'Lukas B.', true],
  ['Issue Checklist Pro', 'HeroCoders', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 77, 2600, 'Up to Date', 'Engineering', 'Priya S.', true],
  ['Dynamic Forms for Jira', 'Deviniti', 'Utilities & Admin', 'Connect', '500 Users (Annual)', 500, 'annual', 168, 3300, 'Connect -> Forge Migration', 'IT Ops', 'Marcus D.', true],
  ['Email This Issue', 'META-INF', 'Productivity', 'Forge', '500 Users (Annual)', 500, 'annual', 52, 4100, 'Up to Date', 'Support', 'Nora P.', true],
  ['Exalate Jira Issue Sync', 'Exalate', 'Utilities & Admin', 'Forge', 'Site-wide', null, 'annual', 290, 7800, 'Scope Update Pending', 'IT Ops', 'Marcus D.', true],
  ['Security Audit Log for Jira', 'Sweet Apps', 'Security & Compliance', 'Forge', '500 Users (Annual)', 500, 'annual', -6, 2200, 'Up to Date', 'Security', 'Omar F.', true],
  ['Permission Helper Pro', 'Example Security', 'Security & Compliance', 'Forge', '500 Users (Annual)', 500, 'annual', 26, 1900, 'Up to Date', 'Security', 'Omar F.', true],
  ['Gantt Charts for Jira', 'Example Labs', 'Project Management', 'Forge', '500 Users (Annual)', 500, 'annual', 133, 3500, 'Up to Date', 'PMO', 'Ines T.', true],
  ['draw.io Diagrams for Jira', 'draw.io', 'Diagramming & Design', 'Forge', '500 Users (Annual)', 500, 'annual', 79, 2950, 'Up to Date', 'Engineering', 'Priya S.', true],
  ['Custom Charts for Jira', 'Example Analytics', 'Productivity', 'Forge', 'Site-wide', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Issue Templates Lite', 'Example Labs', 'Productivity', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Sprint Poker Free', 'Example Vendor', 'Project Management', 'Connect', 'Free', null, 'free', null, 0, 'Connect -> Forge Migration', '', '', false],
  ['Release Notes Generator', 'Example Labs', 'Other', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
  ['Team Status Board', 'Example Vendor', 'Other', 'Forge', 'Free', null, 'free', null, 0, 'Up to Date', '', '', false],
];

/** Deterministic, plausible version strings for the demo apps. */
function demoVersion(i: number, cycle: BillingCycle): string {
  const major = cycle === 'free' ? 1 + (i % 3) : 3 + ((i * 7) % 18);
  return `${major}.${(i * 11) % 30}.${i % 7}`;
}

function isoDaysFromNow(now: Date, days: number): string {
  const d = new Date(now.getTime() + days * 86_400_000);
  return d.toISOString().slice(0, 10);
}

export function buildSampleData(product: Product, now: Date, importId: string): AppSubscriptionRecord[] {
  const nowIso = now.toISOString();
  const rows = product === 'jira' ? JIRA_ROWS : CONFLUENCE_ROWS;
  return rows.map(([name, vendor, category, platform, tier, seats, cycle, days, cost, update, costCenter, owner, visible], i) => {
    const status =
      cycle === 'free'
        ? 'Free'
        : update === 'Connect -> Forge Migration'
          ? 'Migration Required'
          : update === 'Scope Update Pending' || (days !== null && days < 0)
            ? 'Action Required'
            : 'Active';
    return {
      appKey: deriveAppKey(vendor, name),
      name,
      vendor,
      category,
      platform,
      status,
      licenseTier: tier,
      appVersion: demoVersion(i, cycle),
      billableSeats: seats,
      billingCycle: cycle,
      expirationDate: days === null ? null : isoDaysFromNow(now, days),
      updateStatus: update,
      currentAnnualCost: cost,
      projectedTierJumpCost: seats !== null && cost > 0 ? round2(cost * 0.45) : 0,
      costCenter,
      owner,
      notes: '',
      visible,
      visibilityLocked: !visible,
      firstSeenImportId: importId,
      lastUpdatedImportId: importId,
      updatedAt: nowIso,
      isNewInLastImport: false,
    } satisfies AppSubscriptionRecord;
  });
}
