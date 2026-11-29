import { resolve } from 'node:path'

/** Keep SaaS-only pages out of both browser and RSC on-premises builds. */
export function deploymentAliases(root: string, onprem: boolean) {
  return [
    ...(onprem ? ['LandingPage', 'TryPage', 'PricingPage', 'LegalPage', 'SignupPage', 'SignupCheckEmailPage',
      'SignupCompletePage', 'ForgotPasswordPage', 'VerifyEmailPage', 'EmailChangeConfirmPage', 'GuideIndexPage', 'GuidePage'].map(page => ({
      find: new RegExp(`^@/pages/${page}$`), replacement: resolve(root, 'src/pages/UnavailablePage.tsx'),
    })) : []),
    { find: '@', replacement: resolve(root, 'src') },
  ]
}
