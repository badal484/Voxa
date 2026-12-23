import { onboardingPayload } from '../src/stores/onboarding';

describe('onboardingPayload', () => {
  const base = {
    nativeLanguage: 'hi',
    ageBand: '25_34' as const,
    goal: 'job_interview' as const,
    jobTitle: '',
    dailyMinutes: 15 as const,
  };

  it('is null until every required answer is given', () => {
    expect(onboardingPayload({ ...base, goal: null })).toBeNull();
    expect(onboardingPayload({ ...base, dailyMinutes: null })).toBeNull();
  });

  it('builds a complete update and trims the job title', () => {
    const p = onboardingPayload({ ...base, jobTitle: '  Software tester ' });
    expect(p).toMatchObject({
      nativeLanguage: 'hi',
      goal: 'job_interview',
      dailyMinutes: 15,
      jobTitle: 'Software tester',
      completeOnboarding: true,
    });
  });

  it('leaves out an empty job title', () => {
    expect(onboardingPayload(base)).not.toHaveProperty('jobTitle');
  });
});
