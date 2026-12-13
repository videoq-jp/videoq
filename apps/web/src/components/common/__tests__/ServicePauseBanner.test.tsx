import { act, render, screen } from '@testing-library/react'
import en from '@/i18n/locales/en/translation.json'
import ja from '@/i18n/locales/ja/translation.json'
import { fetchJsonResponse } from '@/lib/jsonFetch'
import { parseServicePause, reportServicePause } from '@/lib/servicePause'
import { ServicePauseBanner } from '@/components/common/ServicePauseBanner'

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

describe('servicePause', () => {
  it('recognizes preventive, maintenance and per-feature stops only on 503', () => {
    expect(parseServicePause(503, { error: { code: 'MIGRATION_PAUSED', details: { reason: 'preventive' } } }))
      .toEqual({ kind: 'service', reason: 'preventive' })
    expect(parseServicePause(503, { error: { code: 'MIGRATION_PAUSED' } }))
      .toEqual({ kind: 'service', reason: 'maintenance' })
    expect(parseServicePause(503, { error: { code: 'FEATURE_PAUSED', details: { feature: 'upload' } } }))
      .toEqual({ kind: 'feature', feature: 'upload' })
    expect(parseServicePause(503, { error: { code: 'FEATURE_PAUSED', details: { feature: 'other' } } })).toBeNull()
    expect(parseServicePause(400, { error: { code: 'MIGRATION_PAUSED' } })).toBeNull()
    expect(parseServicePause(503, '<html>')).toBeNull()
  })

  it('leaves the original response readable', async () => {
    const response = json(503, { error: { code: 'FEATURE_PAUSED', details: { feature: 'chat' } } })
    await expect(reportServicePause(response)).resolves.toEqual({ kind: 'feature', feature: 'chat' })
    expect((await response.json()).error.code).toBe('FEATURE_PAUSED')
  })

  it('has Japanese and English copy for every stop', () => {
    for (const locale of [ja, en]) {
      expect(locale.servicePause.service.preventive).toBeTruthy()
      expect(locale.servicePause.service.maintenance).toBeTruthy()
      expect(locale.servicePause.feature.upload).toBeTruthy()
      expect(locale.servicePause.feature.chat).toBeTruthy()
    }
    expect(ja.servicePause.service.preventive).toContain('攻撃や不正アクセスを確認したための停止ではありません')
    expect(en.servicePause.service.preventive).toContain('not because of a confirmed attack')
  })
})

describe('ServicePauseBanner', () => {
  it('stays hidden until the API announces a stop', () => {
    render(<ServicePauseBanner />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows the preventive stop message after a paused JSON response', async () => {
    render(<ServicePauseBanner />)
    const fetchFn = vi.fn().mockResolvedValue(json(503, { error: { code: 'MIGRATION_PAUSED', details: { reason: 'preventive' } } }))
    await act(async () => { await fetchJsonResponse('/api/trpc/videos.list', undefined, fetchFn) })
    expect(screen.getByRole('alert')).toHaveTextContent('servicePause.service.preventive')
  })

  it('shows a feature-specific message when only upload is stopped', async () => {
    render(<ServicePauseBanner />)
    await act(async () => { await reportServicePause(json(503, { error: { code: 'FEATURE_PAUSED', details: { feature: 'upload' } } })) })
    expect(screen.getByRole('alert')).toHaveTextContent('servicePause.feature.upload')
  })
})
