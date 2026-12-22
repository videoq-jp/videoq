import { emptyAnalytics } from '@fixtures/dashboard'
import { render, screen } from '@testing-library/react'
import { AnalyticsDashboard } from '@/components/dashboard/AnalyticsDashboard'

describe('AnalyticsDashboard', () => {
  it('keeps question analytics and feedback after retiring AI scoring', () => {
    render(<AnalyticsDashboard data={{
      summary: { total_questions: 24, date_range: { first: null, last: null } },
      time_series: [], feedback: { ...emptyAnalytics.feedback, good: 1, none: 23 },
    }} isLoading={false} />)
    expect(screen.getByText(/dashboard.totalQuestions/)).toBeInTheDocument()
    expect(screen.queryByText('dashboard.evaluation.title')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'dashboard.feedback.title' })).toBeInTheDocument()
  })
})
