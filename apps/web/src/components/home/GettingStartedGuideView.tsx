import type { ReactNode } from 'react';
import { STEP_ORDER, type StepKey } from '@/application/getting-started';
import { Heading, HeadingTitle } from '@/components/ui/heading';
import {
  StepNavigation,
  StepNavigationDescription,
  StepNavigationList,
  StepNavigationNumber,
  StepNavigationStateIndicator,
  StepNavigationStep,
  StepNavigationStepHeader,
  StepNavigationTitle,
} from '@/components/ui/step-navigation';

export function GettingStartedGuideView({ title, dismissControl, stepLabel, completedLabel, steps, currentKey, done, isWaiting, waitingContent, action }: {
  title: string; dismissControl: ReactNode; stepLabel: string; completedLabel: string;
  steps: Record<StepKey, { title: string; description: string }>; currentKey: StepKey;
  done: Record<StepKey, boolean>; isWaiting: boolean; waitingContent: ReactNode; action: ReactNode;
}) {
  return (
    <section aria-labelledby="getting-started-title" className="mb-12">
      <div className="mb-6 flex items-end justify-between gap-4">
        <Heading size="32" className="text-std-24B-150 md:text-std-32B-150">
          <HeadingTitle level="h2" id="getting-started-title">{title}</HeadingTitle>
        </Heading>
        {dismissControl}
      </div>

      <StepNavigation orientation="vertical" className="pt-6">
        <StepNavigationList>
          {STEP_ORDER.map((key, index) => {
            const state = done[key] ? 'completed' : undefined;
            const isCurrent = key === currentKey;
            return (
              <StepNavigationStep
                key={key}
                state={state}
                first={index === 0}
                last={index === STEP_ORDER.length - 1}
                aria-current={isCurrent ? 'step' : undefined}
              >
                <StepNavigationStepHeader srLabel={stepLabel}>
                  <StepNavigationNumber>
                    {index + 1}
                    <StepNavigationStateIndicator
                      state={state}
                      completedLabel={completedLabel}
                    />
                  </StepNavigationNumber>
                  <StepNavigationTitle>{steps[key].title}</StepNavigationTitle>
                </StepNavigationStepHeader>
                {isCurrent && <StepNavigationDescription className="text-solid-gray-700">
                  {steps[key].description}
                </StepNavigationDescription>}
                {isCurrent ? (
                  <div className="mt-4 pl-[calc(var(--step-number-size)+var(--step-number-margin)*2+1rem)]">
                    {isWaiting ? (
                      waitingContent
                    ) : (
                      action
                    )}
                  </div>
                ) : null}
              </StepNavigationStep>
            );
          })}
        </StepNavigationList>
      </StepNavigation>
    </section>
  );
}
