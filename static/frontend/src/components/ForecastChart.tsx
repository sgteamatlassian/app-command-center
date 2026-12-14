import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { ForecastMonth } from '@shared/forecast';
import type { Currency } from '@shared/types';
import { money } from '../format';

export default function ForecastChart({ months, currency, height = 300 }: { months: ForecastMonth[]; currency: Currency; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid stroke="#EBECF0" vertical={false} />
        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#626F86' }} axisLine={{ stroke: '#DFE1E6' }} tickLine={false} />
        <YAxis yAxisId="bars" tick={{ fontSize: 11, fill: '#626F86' }} tickFormatter={(v) => money(v, currency, true)} axisLine={false} tickLine={false} width={64} />
        <YAxis yAxisId="line" orientation="right" tick={{ fontSize: 11, fill: '#626F86' }} tickFormatter={(v) => money(v, currency, true)} axisLine={false} tickLine={false} width={64} />
        <Tooltip
          formatter={(value: number, name: string) => [money(value, currency), name]}
          labelFormatter={(label, payload) => {
            const p = payload?.[0]?.payload as ForecastMonth | undefined;
            return p ? `${label} · ~${p.projectedUsers} users · ${p.renewals.length} renewal(s)` : String(label);
          }}
        />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar yAxisId="bars" dataKey="baseRenewalCost" name="Base Renewal Cost" stackId="cost" fill="#0052CC" radius={[0, 0, 0, 0]} />
        <Bar yAxisId="bars" dataKey="tierJumpCost" name="Projected Tier Jump Cost" stackId="cost" fill="#FCA700" radius={[3, 3, 0, 0]} />
        <Line yAxisId="line" type="monotone" dataKey="cumulativeSpend" name="Cumulative Annual Spend" stroke="#6E5DC6" strokeWidth={2} dot={{ r: 2 }} />
      </ComposedChart>
    </ResponsiveContainer>
  );
}
