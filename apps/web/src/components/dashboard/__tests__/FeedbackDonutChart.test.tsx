import { render, screen } from '@testing-library/react'
import { FeedbackDonutChart } from '@/components/dashboard/FeedbackDonutChart'

describe('FeedbackDonutChart', () => {
  it('shows the rated share and only the bad-rating reasons that occurred', () => {
    render(<FeedbackDonutChart data={{ good: 4, bad: 3, none: 13,
      bad_reasons: { wrong_evidence: 1, not_answered: 0, incorrect: 1, other: 0, unspecified: 1 } }} />)
    expect(screen.getByText(/dashboard.feedback.rate/)).toBeInTheDocument()
    expect(screen.getByText('dashboard.feedback.badReasons')).toBeInTheDocument()
    expect(screen.getByText('dashboard.feedback.reasons.wrong_evidence')).toBeInTheDocument()
    expect(screen.getByText('dashboard.feedback.reasons.unspecified')).toBeInTheDocument()
    expect(screen.queryByText('dashboard.feedback.reasons.not_answered')).not.toBeInTheDocument()
  })
  it('omits the reason list when there are no bad ratings', () => {
    render(<FeedbackDonutChart data={{ good: 2, bad: 0, none: 1 }} />)
    expect(screen.queryByText('dashboard.feedback.badReasons')).not.toBeInTheDocument()
  })
})
