import type { AgeBand, Coach, Goal, UpdateProfileBody } from '@voxa/shared';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { zustandStorage } from '../services/storage/mmkv';

export type DailyMinutes = 5 | 10 | 15 | 25;

interface OnboardingState {
  nativeLanguage: string | null;
  ageBand: AgeBand | null;
  goal: Goal | null;
  jobTitle: string;
  dailyMinutes: DailyMinutes | null;
  coach: Coach;
  set: (patch: Partial<Omit<OnboardingState, 'set' | 'reset'>>) => void;
  reset: () => void;
}

const initial = {
  nativeLanguage: null,
  ageBand: null,
  goal: null,
  jobTitle: '',
  dailyMinutes: null,
  coach: 'maya' as Coach,
};

/** Answers are kept on the device until sign-in, so nothing is lost if the app closes mid-way. */
export const useOnboarding = create<OnboardingState>()(
  persist(
    (set) => ({
      ...initial,
      set: (patch) => set(patch),
      reset: () => set(initial),
    }),
    { name: 'onboarding', storage: createJSONStorage(() => zustandStorage) },
  ),
);

/** Build the profile update that completes onboarding, or null if an answer is missing. */
export function onboardingPayload(
  s: Pick<OnboardingState, keyof typeof initial>,
): UpdateProfileBody | null {
  if (!s.nativeLanguage || !s.ageBand || !s.goal || !s.dailyMinutes) return null;
  let timezone: string | undefined;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timezone = undefined;
  }
  return {
    nativeLanguage: s.nativeLanguage,
    ageBand: s.ageBand,
    goal: s.goal,
    dailyMinutes: s.dailyMinutes,
    coach: s.coach ?? 'maya',
    ...(s.jobTitle.trim() ? { jobTitle: s.jobTitle.trim() } : {}),
    ...(timezone ? { timezone } : {}),
    completeOnboarding: true,
  };
}
