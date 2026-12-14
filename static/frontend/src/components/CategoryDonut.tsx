import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { CategorySlice, Health } from '@shared/forecast';
import type { AppCategory, Currency } from '@shared/types';
import { money } from '../format';

export const CATEGORY_COLORS: Record<AppCategory, string> = {
  Productivity: '#0052CC',
  'Utilities & Admin': '#00A3BF',
  'Diagramming & Design': '#6E5DC6',
  'Project Management': '#22A06B',
  'Security & Compliance': '#E2483D',
  Other: '#8590A2',
};

const HEALTH_DOT: Record<Health, string> = { Optimal: '#22A06B', Warning: '#E2B203', Critical: '#E2483D' };

export default function CategoryDonut({
  slices,
  health,
  currency,
  onHealthClick,
}: {
  slices: CategorySlice[];
  health: Record<Health, number>;
  currency: Currency;
  onHealthClick?: (h: Health) => void;
}) {
  const total = slices.reduce((s, x) => s + x.cost, 0);
  const data = slices.filter((s) => s.cost > 0);
  return (
    <div>
      <div style={{ position: 'relative' }}>
        <ResponsiveContainer width="100%" height={190}>
          <PieChart>
            <Pie data={data.length ? data : [{ category: 'Other', cost: 1 }]} dataKey="cost" nameKey="category" innerRadius={58} outerRadius={84} paddingAngle={data.length > 1 ? 2 : 0} stroke="none">
              {(data.length ? data : [{ category: 'Other' as AppCategory }]).map((s) => (
                <Cell key={s.category} fill={data.length ? CATEGORY_COLORS[s.category] : '#EBECF0'} />
              ))}
            </Pie>
            {data.length > 0 && <Tooltip formatter={(v: number, n: string) => [money(v, currency), n]} />}
          </PieChart>
        </ResponsiveContainer>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontWeight: 700, fontSize: 18 }}>{money(total, currency, true)}</div>
            <div className="muted">per year</div>
          </div>
        </div>
      </div>
      <div className="legend">
        {slices.map((s) => (
          <div className="legend-row" key={s.category}>
            <span><span className="legend-swatch" style={{ background: CATEGORY_COLORS[s.category] }} />{s.category} <span className="muted">({s.count})</span></span>
            <b>{money(s.cost, currency)}</b>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 14, flexWrap: 'wrap' }}>
        {(Object.keys(health) as Health[]).map((h) => (
          <button className="pill" key={h} onClick={() => onHealthClick?.(h)} title={`Show ${h.toLowerCase()} apps`}>
            <span className="dot" style={{ background: HEALTH_DOT[h] }} /> {h} · {health[h]}
          </button>
        ))}
      </div>
    </div>
  );
}
