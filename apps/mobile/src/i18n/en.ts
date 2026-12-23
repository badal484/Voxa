/**
 * English UI strings. All user-facing copy lives here so translation can be added with i18next
 * without touching screens. Keep sentences short and warm.
 */
export const en = {
  welcome: {
    title: 'Speak English with confidence',
    subtitle:
      'Talk out loud with a patient coach who knows your goals and explains fixes in your language.',
    start: 'Start speaking',
    haveAccount: 'I already have an account',
  },
  nativeLanguage: {
    title: "What's your first language?",
    subtitle: 'Maya explains fixes in this language and knows its typical mistakes.',
    search: 'Search languages',
  },
  age: {
    title: 'How old are you?',
    subtitle: "This keeps Voxa safe and right for your age. We don't show it to anyone.",
    under13: 'Under 13, a parent needs to create the account. Parent sign-up is coming soon.',
    teen: '13–17: offers and public sharing stay switched off.',
  },
  goal: {
    title: 'What do you want English for?',
    subtitle: 'Your plan is built around this. You can change it later.',
    jobLabel: 'Your job (optional)',
    jobPlaceholder: 'e.g. Software tester',
  },
  daily: {
    title: 'How much time a day?',
    subtitle: 'Pick what you can really keep.',
  },
  email: {
    title: 'Save your progress',
    subtitle: "Enter your email. We'll send a 6-digit code: no password needed.",
    label: 'Email',
    placeholder: 'you@example.com',
    send: 'Send code',
    privacy: 'Your recordings stay private.',
  },
  code: {
    title: 'Enter the 6-digit code',
    sentTo: 'We sent it to',
    resend: 'Send a new code',
    resendIn: 'New code in',
    changeEmail: 'Use another email',
  },
  common: {
    continue: 'Continue',
    back: 'Back',
    retry: 'Try again',
  },
  home: {
    greeting: 'Hi',
    today: 'Today',
    comingSoon: 'Live conversation practice arrives in the next update.',
  },
  profile: {
    title: 'You',
    signOut: 'Sign out',
    deleteAccount: 'Delete account',
    deleteConfirmTitle: 'Delete your account?',
    deleteConfirmBody:
      'Your progress and recordings will be deleted after 30 days. Sign in again before then to cancel. Cancel your subscription in the store first.',
  },
} as const;

export const GOAL_LABELS: Record<string, { title: string; sub: string }> = {
  job_interview: { title: 'Job interview', sub: 'Answer questions with confidence' },
  work: { title: 'Work', sub: 'Meetings, calls and emails' },
  study_abroad: { title: 'Study abroad', sub: 'Classes and campus life' },
  travel: { title: 'Travel', sub: 'Airports, hotels, new friends' },
  exam: { title: 'Exam', sub: 'IELTS, TOEFL and more' },
  daily_life: { title: 'Daily life', sub: 'Talk easily, every day' },
};

export const AGE_LABELS: Record<string, string> = {
  under_13: 'Under 13',
  '13_17': '13–17',
  '18_24': '18–24',
  '25_34': '25–34',
  '35_49': '35–49',
  '50_plus': '50+',
};

export const DAILY_LABELS: Record<number, string> = {
  5: 'Easy start',
  10: 'Steady',
  15: 'Serious',
  25: 'Intense',
};
