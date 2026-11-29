import type { inferRouterOutputs } from '@trpc/server';
import type { AppRouter } from '@videoq/trpc';

export interface PricingDocumentModel {
  locale: 'ja' | 'en';
  interval: 'month' | 'year';
  search?: string;
  plans: inferRouterOutputs<AppRouter>['billing']['plans'];
  authenticated: boolean;
  admin?: boolean;
  currentPlan?: string;
  unavailable: boolean;
  canceled: boolean;
  actionFailed: boolean;
}
