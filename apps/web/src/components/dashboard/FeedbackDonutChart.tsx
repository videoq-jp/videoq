import { useTranslation } from 'react-i18next';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip, Legend } from 'recharts';
import { DashboardChartTitle } from './DashboardPanel';
import { feedbackRatePercent } from '@/application/chat-feedback';

interface FeedbackDonutChartProps {
  data: { good: number; bad: number; none: number; bad_reasons?: Record<string, number> };
}

const BAD_REASON_KEYS = ['wrong_evidence', 'not_answered', 'incorrect', 'other', 'unspecified'] as const;

const FEEDBACK_ITEMS = [
  { key: 'good' as const, color: 'var(--color-success-1)' },
  { key: 'bad' as const, color: 'var(--color-error-1)' },
  { key: 'none' as const, color: 'var(--color-solid-gray-300)' },
];

export function FeedbackDonutChart({ data }: FeedbackDonutChartProps) {
  const { t } = useTranslation();

  const chartData = FEEDBACK_ITEMS
    .filter(({ key }) => data[key] > 0)
    .map(({ key, color }) => ({
      name: t(`dashboard.feedback.${key}`),
      value: data[key],
      color,
    }));

  if (chartData.length === 0) return null;
  const rate = feedbackRatePercent(data);

  return (
    <div>
      <DashboardChartTitle>{t('dashboard.feedback.title')}</DashboardChartTitle>
      {rate !== null && (
        <p className="text-dns-14N-130 text-solid-gray-600">
          {t('dashboard.feedback.rate', { rate, rated: data.good + data.bad, total: data.good + data.bad + data.none })}
        </p>
      )}
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie
            data={chartData}
            cx="50%"
            cy="50%"
            innerRadius={50}
            outerRadius={80}
            paddingAngle={2}
            dataKey="value"
          >
            {chartData.map((entry, index) => (
              <Cell key={index} fill={entry.color} />
            ))}
          </Pie>
          <Tooltip
            contentStyle={{ backgroundColor: 'var(--color-white)', borderColor: 'var(--color-solid-gray-300)', color: 'var(--color-solid-gray-800)' }}
            itemStyle={{ color: 'var(--color-solid-gray-800)' }}
          />
          <Legend formatter={(value) => <span className="text-solid-gray-800">{value}</span>} />
        </PieChart>
      </ResponsiveContainer>
      {data.bad > 0 && data.bad_reasons && (
        <div className="mt-2 text-dns-14N-130 text-solid-gray-800">
        <p className="text-solid-gray-600">{t('dashboard.feedback.badReasons')}</p>
        <dl className="mt-1 grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
          {BAD_REASON_KEYS.filter(key => (data.bad_reasons?.[key] ?? 0) > 0).map(key => (
            <div key={key} className="contents">
              <dt>{t(`dashboard.feedback.reasons.${key}`)}</dt>
              <dd className="text-right">{data.bad_reasons?.[key]}</dd>
            </div>
          ))}
        </dl>
        </div>
      )}
    </div>
  );
}
