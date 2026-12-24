/**
 * English UI strings. All user-facing copy lives here so translation can be added with i18next
 * without touching screens. Keep sentences short and warm.
 */

let coach = 'Maya';
/** The learner's chosen coach, named in the copy below (set when the profile loads). */
export function setCoachName(name: string) {
  coach = name;
}
export const coachName = () => coach;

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
    get subtitle() {
      return `${coachName()} explains fixes in this language and knows its typical mistakes.`;
    },
    search: 'Search languages',
  },
  age: {
    title: 'How old are you?',
    subtitle: "This keeps Voxa safe and right for your age. We don't show it to anyone.",
    get under13() {
      return `Under 13: child mode is on. ${coachName()} keeps topics kid-friendly, never asks for personal details, remembers nothing personal, and you never see offers. A parent should help set up the account.`;
    },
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
    google: 'Continue with Google',
    googleSubtitle: 'One tap, no code needed.',
    or: 'or use your email',
  },
  code: {
    title: 'Enter the 6-digit code',
    sentTo: 'We sent it to',
    resend: 'Send a new code',
    resendIn: 'New code in',
    changeEmail: 'Use another email',
  },
  crash: {
    title: 'Something went wrong',
    body: "That's on us, not you. Your progress is safe. We've been told, so we can fix it.",
    retry: 'Try again',
  },
  common: {
    continue: 'Continue',
    back: 'Back',
    retry: 'Try again',
    notNow: 'Not now',
  },
  coachPick: {
    title: 'Choose your coach',
    subtitle: 'You can change this any time in Profile.',
    a11y: (name: string, mood: string, accent: string) => `${name}. ${mood}. ${accent}.`,
    allAccents:
      'Every coach understands all accents, including yours. Only the voice and the manner differ.',
    start: (name: string) => `Start with ${name}`,
    save: 'Save',
    get orb() {
      return `${coachName()}, your coach`;
    },
  },
  celebrate: {
    title: 'days of speaking English',
    spoken: (minutes: number) => {
      const h = Math.floor(minutes / 60);
      const m = minutes % 60;
      return `You've spoken English for ${h ? `${h} h ` : ''}${m} min with your coach. Every minute counts.`;
    },
    streakLine: (days: number) => `${days}-day streak`,
    beaten: (n: number) => `${n} ${n === 1 ? 'mistake' : 'mistakes'} beaten`,
    level: (level: string) => `Speaking at ${level}`,
    shareText: (days: number, minutes: number) =>
      `I've practised speaking English ${days} days in a row with Voxa${minutes ? ` (${minutes} minutes so far)` : ''}.`,
    share: 'Share',
    close: 'Keep going',
  },
  streak: {
    savedTitle: 'Your streak is safe',
    savedBody: (missed: number, streak: number) =>
      `You missed ${missed === 1 ? 'yesterday' : `${missed} days`}, so ${missed === 1 ? 'a streak freeze' : 'streak freezes'} kept your ${streak}-day streak going. Life happens.`,
    freezesLeft: 'Freezes left this month',
    freezesA11y: (left: number, total: number) => `${left} of ${total} freezes left this month`,
    refill: (perMonth: number) =>
      perMonth > 1
        ? `You get ${perMonth} a month. They refill on the 1st.`
        : 'You get 1 a month, Pro and Premium get 2. They refill on the 1st.',
    practiseNow: 'Practise now',
    welcomeTitle: (name: string | null | undefined) =>
      name ? `Good to see you, ${name}` : 'Good to see you',
    welcomeBody: (days: number) =>
      `It's been ${days} days. Your streak restarted, but nothing you learned is lost.`,
    stillYours: 'Still yours',
    score: (score: number, level: string) => `Score ${score}${level ? ` · ${level}` : ''}`,
    beaten: (n: number) => `${n} ${n === 1 ? 'mistake' : 'mistakes'} beaten`,
    best: (n: number) => `Best streak: ${n} ${n === 1 ? 'day' : 'days'} (kept in your record)`,
    comeback: "Start today's practice",
  },
  home: {
    greeting: 'Hi',
    today: 'Today',
    start: 'Start talking',
    get firstChat() {
      return `Your first conversation: meet ${coachName()}`;
    },
    findLevel: 'Find your level',
    findLevelSub: 'A 5-minute spoken chat. No wrong answers.',
    checkin: 'Progress check-in',
    checkinSub: 'See how much you have improved in 5 minutes.',
    startTest: 'Start',
    focus: 'Today’s focus',
    reviewTitle: 'Mistakes to review',
    reviewSub: 'A quick review keeps them fixed for good.',
    reviewNone: 'You’re all caught up.',
    review: 'Review',
    streak: 'Day streak',
    level: 'Level',
    score: 'Score',
    noScore: 'Not tested yet',
    other: 'Or try',
    loadFailed: 'Couldn’t load today’s plan.',
  },
  placement: {
    title: 'Find your level',
    checkinTitle: 'Your progress check-in',
    get body() {
      return `You’ll have a short spoken chat with ${coachName()}: about 6 questions, around 5 minutes. Each question adapts to your answers, so it’s never too easy or too hard.`;
    },
    checkinBody: 'A few new questions, about 5 minutes. We’ll compare your score with last time.',
    tips: [
      'Find a quiet place',
      'Answer in full sentences when you can',
      'It’s fine to say “I don’t know”',
    ],
    selfRatingTitle: 'How would you describe your English now?',
    selfRatings: [
      { title: 'I’m just starting', sub: 'I know a few words' },
      { title: 'Basic', sub: 'Simple everyday sentences' },
      { title: 'Okay', sub: 'I can talk about familiar topics' },
      { title: 'Good', sub: 'I can discuss most topics' },
      { title: 'Very good', sub: 'I speak fluently, with a few mistakes' },
    ],
    start: 'Start the chat',
    later: 'Not now',
  },
  assessment: {
    question: 'Question',
    of: 'of',
    readAloud: 'Read this out loud',
    preparing: 'Working out your level…',
    get preparingSub() {
      return `${coachName()} is looking at everything you said.`;
    },
    title: 'Your level',
    checkinTitle: 'Your check-in result',
    range: 'Likely between',
    and: 'and',
    change: 'since last time',
    strengths: 'Your strengths',
    focus: 'What we’ll work on',
    planTitle: 'Your plan',
    planBody: (target: string, weeks: number, minutes: number) =>
      `About ${weeks} ${weeks === 1 ? 'week' : 'weeks'} to ${target} with ${minutes} minutes a day.`,
    beginnerTitle: 'Let’s start from the beginning',
    beginnerBody:
      'Thank you for trying! We’ll start with the basics, step by step, with explanations in your language.',
    abandonedTitle: 'The test stopped early',
    abandonedBody: 'There weren’t enough answers to find your level. You can try again any time.',
    tryAgain: 'Try again',
    continue: 'See my plan',
    subScores: {
      range: 'Range',
      accuracy: 'Accuracy',
      fluency: 'Fluency',
      coherence: 'Coherence',
      pronunciation: 'Pronunciation',
    },
  },
  notebook: {
    title: 'Notebook',
    subtitle: 'Your own mistakes, brought back just before you’d forget them.',
    due: 'to review',
    beaten: 'beaten',
    total: 'saved',
    start: 'Review now',
    caughtUp: 'All caught up',
    caughtUpBody: 'Nothing to review right now.',
    nextDue: 'Next review',
    empty: 'Your mistakes will appear here after your first conversation.',
    recent: 'Recently saved',
    tapToReveal: 'Say the better version out loud, then tap to check',
    reveal: 'Show the answer',
    youSaid: 'You said',
    better: 'Better',
    howWell: 'How well did you know it?',
    ratings: { again: 'Again', hard: 'Hard', good: 'Good', easy: 'Easy' },
    progress: 'Card',
    done: 'Review finished',
    doneBody: 'Great work. These will come back when it helps most.',
    close: 'Close',
    beatenBadge: 'Beaten',
  },
  progress: {
    title: 'Progress',
    score: 'Voxa score',
    noScore: 'Take the level test to see your score.',
    findLevel: 'Find your level',
    checkinDue: 'Your check-in is due',
    checkinIn: 'Next check-in',
    takeCheckin: 'Take the check-in',
    skills: 'Skills',
    stats: 'Your practice',
    conversations: 'Conversations',
    minutes: 'Minutes',
    words: 'Words spoken',
    streak: 'Day streak',
    mistakesBeaten: 'Mistakes beaten',
    skillsMastered: 'Skills mastered',
    confidence: 'Confidence',
    confidenceUp: 'You feel more confident than before',
    working: 'Working on now',
    journey: 'Your next weeks',
    week: 'Week',
    history: 'Score history',
  },
  memories: {
    get title() {
      return `What ${coachName()} remembers`;
    },
    get subtitle() {
      return `${coachName()} remembers a few facts so conversations feel personal. Only you and your coach see them.`;
    },
    get empty() {
      return `Nothing yet. ${coachName()} will remember things you share in conversations.`;
    },
    forget: 'Forget',
    forgetAll: 'Forget everything',
    forgetAllTitle: 'Forget everything?',
    get forgetAllBody() {
      return `${coachName()} will no longer remember anything you’ve shared. This can’t be undone.`;
    },
    cancel: 'Cancel',
    get open() {
      return `What ${coachName()} remembers`;
    },
  },
  word: {
    lookUp: (w: string) => `Look up “${w}”`,
    sayA11y: (stress: string) => `Say it: ${stress}`,
    stress: 'Say it like this',
    meaning: 'Meaning',
    example: 'Example',
    save: 'Save to notebook',
    saved: 'Saved to your notebook',
    close: 'Close',
    tapHint: 'Tap any word to look it up.',
  },
  scenario: {
    meta: (level: string, minutes: number) => `${level} · ${minutes} min`,
    task: 'Your task',
    phrases: 'Phrases to try',
    notScript: "Not a script: say it your way. Your coach helps if you're stuck.",
    with: "You'll talk with",
    start: 'Start conversation',
  },
  search: {
    open: 'Search',
    label: 'Search',
    placeholder: 'Conversations, your notebook, help',
    scenarios: 'Conversations',
    notebook: 'Your notebook',
    help: 'Help',
    nothing: (q: string) => `Nothing found for “${q}”.`,
    ask: 'Suggest a conversation',
  },
  practise: {
    title: 'Practise',
    subtitle: 'Pick a conversation. Your coach plays the other person.',
    forYou: 'For your goal',
    more: 'More conversations',
    minutes: 'min',
    recent: 'Recent conversations',
    viewFeedback: 'See feedback',
  },
  conversation: {
    preparing: 'Getting your coach ready…',
    connecting: 'Connecting…',
    get waitingForCoach() {
      return `${coachName()} is joining…`;
    },
    listening: 'Listening',
    thinking: 'Thinking',
    get speaking() {
      return `${coachName()} is speaking`;
    },
    yourTurn: 'Your turn: just talk',
    mute: 'Mute',
    unmute: 'Unmute',
    end: 'End',
    endConfirmTitle: 'End the conversation?',
    endConfirmBody: 'You will get your feedback straight away.',
    keepTalking: 'Keep talking',
    micTitle: 'Voxa needs your microphone',
    micBody: 'You practise by speaking out loud. Allow microphone access to start.',
    openSettings: 'Open settings',
    get coachUnavailableTitle() {
      return `${coachName()} can’t connect right now`;
    },
    coachUnavailableBody: 'This is on our side, not yours. Please try again in a minute.',
    lostConnection: 'Connection lost. Your conversation so far is saved.',
    tryAgain: 'Try again',
    close: 'Close',
    timeLeft: 'left',
    hint: 'Help me answer',
    hintTitle: 'You could say',
    hintLoading: 'Thinking of ideas…',
    hintNone: 'No ideas right now. Try saying “Could you repeat that?”',
    hintClose: 'Close ideas',
  },
  feedback: {
    get analysing() {
      return `${coachName()} is reviewing your conversation…`;
    },
    analysingSub: 'Picking the 3 fixes that will help you most.',
    title: 'Your feedback',
    wellDone: 'What went well',
    fixes: 'Try saying it this way',
    youSaid: 'You said',
    better: 'Better',
    showNative: 'Explain in',
    showEnglish: 'Explain in English',
    noFixes: 'No mistakes worth fixing. Great job!',
    skippedTitle: 'Let’s talk a bit more next time',
    get skippedBody() {
      return `Speak a few full sentences and ${coachName()} will give you personal feedback.`;
    },
    failedTitle: 'We couldn’t prepare your feedback',
    failedBody:
      'Sorry about that. Your conversation is saved; feedback will appear in your history if we can retry.',
    slow: 'This is taking longer than usual. You can close this screen; your feedback will be saved.',
    minutes: 'Minutes',
    words: 'Words spoken',
    pace: 'Words / min',
    talked: 'You talked',
    streakDone: (days: number) => `Today's practice done · ${days}-day streak`,
    streakA11y: (days: number) => `Today's practice done. ${days}-day streak.`,
    reviewFixes: (n: number) => (n === 1 ? 'Review the fix' : `Review ${n} fixes`),
    again: 'Practise again',
    done: 'Done',
    confidenceTitle: 'How confident did you feel?',
    confidenceLabels: ['Not at all', 'A little', 'Okay', 'Quite', 'Very'],
    get confidenceThanks() {
      return `Thanks! This helps ${coachName()} plan your practice.`;
    },
    savedToNotebook: 'These fixes are saved in your Notebook for review.',
  },
  textChat: {
    typeInstead: 'Type instead',
    cantTalk: "Can't talk right now? Type instead",
    placeholder: 'Write your answer…',
    send: 'Send',
    get typing() {
      return `${coachName()} is typing…`;
    },
    end: 'End',
    endConfirmTitle: 'End the chat?',
    endConfirmBody: 'You will get your feedback straight away.',
    keepWriting: 'Keep writing',
    notSent: "Didn't send. Tap Send to try again.",
    timeUp: "Time's up! Here's your feedback.",
    note: 'Typing practice counts for your streak. Speaking is still the fastest way to improve.',
    left: 'left',
    you: 'You',
    get coach() {
      return `${coachName()}`;
    },
  },
  paywall: {
    title: 'Speak more, every day',
    limitTitle: "You've used today's free practice",
    limitSub: 'Come back tomorrow for 5 more minutes, or keep going now with Pro.',
    benefits: [
      { title: '30 minutes of conversation a day', sub: 'Premium: 60 minutes' },
      { title: 'Every scenario and role-play', sub: 'Interviews, meetings, travel and more' },
      { title: 'Your plan adapts each day', sub: 'Built from the mistakes you actually make' },
      { title: 'Progress check-ins', sub: 'See your speaking score move' },
    ],
    alwaysFree: 'Level tests and Notebook reviews are always free.',
    timelineTitle: 'How the free trial works',
    timeline: [
      { when: 'Today', what: 'Full access. Nothing to pay now.' },
      { when: 'In 2 days', what: "We'll remind you before it ends." },
      { when: 'When the trial ends', what: 'Your plan starts. Cancel any time before.' },
    ],
    perMonth: '/ month',
    bestValue: 'Best value',
    startTrial: 'Start free trial',
    subscribe: 'Continue',
    restore: 'Restore purchases',
    restored: 'Purchases restored',
    nothingToRestore: 'No purchases found for this store account.',
    haveCode: 'I have a code',
    legal:
      'Billed through your App Store or Google Play account. It renews unless you cancel at least 24 hours before the period ends. Manage or cancel in your store settings.',
    terms: 'Terms',
    privacy: 'Privacy',
    unavailable: "Purchases aren't set up in this build yet.",
    loadFailed: "We couldn't load the plans. Check your connection and try again.",
    offerEnds: 'Offer ends',
    current: 'Your plan',
    notNow: 'Not now',
    claim: 'Claim free access',
  },
  plan: {
    free: 'Free',
    pro: 'Pro',
    premium: 'Premium',
    trial: 'Free trial',
    cancelled: 'Ends',
    renews: 'Renews',
    billingIssue: 'Payment problem: update it in your store settings',
    granted: 'Free access until',
    minutesLeft: (n: number) => `${n} min of practice left today`,
    upgrade: 'See plans',
  },
  purchase: {
    title: (plan: string, name: string | null | undefined) =>
      name ? `Welcome to ${plan}, ${name}` : `Welcome to ${plan}`,
    minutes: (n: number) => `${n} minutes of speaking practice a day`,
    freezes: (n: number) => `${n} streak freezes a month`,
    keep: 'Your score, notebook and coach memory, as always',
    renews: (date: string) => `Renews ${date}. Cancel any time in your store settings.`,
    until: (date: string) => `Access until ${date}.`,
    start: 'Start practising',
  },
  sub: {
    title: 'Your plan',
    open: 'Manage subscription',
    play: 'Google Play',
    apple: 'the App Store',
    renews: (date: string, store: string) =>
      `Renews ${date} through ${store}. You keep access until then, even if you cancel.`,
    until: (date: string) => `Access until ${date}.`,
    cancelledUntil: (date: string | null) =>
      date ? `Cancelled. You keep access until ${date}.` : 'Cancelled.',
    granted: (date: string | null) =>
      date ? `Free access until ${date}. Nothing to cancel.` : 'Free access. Nothing to cancel.',
    freeNote: "You're on the free plan: 5 minutes of practice a day, free for good.",
    notStoreNote:
      'This plan was not bought in an app store. To change it, contact us from Help and support.',
    keepNote: 'Your score, streak, notebook and coach memory stay, whatever you choose.',
    change: 'Change plan',
    cancel: 'Cancel subscription',
    resume: 'Turn renewal back on',
    whyTitle: 'Before you go, what’s the reason?',
    whySub: 'Optional. It helps us make Voxa better.',
    reasons: {
      too_expensive: 'It costs too much',
      not_using: "I'm not using it enough",
      other_app: "I'm using another app",
      reached_goal: 'I reached my goal',
      not_working: "Something isn't working",
      other: 'Another reason',
    },
    cheaper: 'Pro costs less and gives 30 minutes a day. You can switch with "Change plan".',
    progressSaved:
      'Thank you for practising with us. Your progress is saved if you ever come back.',
    keep: 'Keep my plan',
    continueCancel: 'Continue to cancel',
    tellUs: 'Tell us what’s wrong',
    neverHiddenPlay: 'Cancelling takes two taps in Google Play. We never hide it.',
    neverHiddenApple: 'Cancelling takes two taps in your App Store settings. We never hide it.',
    problemTitle: "Your payment didn't go through",
    problemBody: 'The store could not take the renewal payment.',
    stillAccess: (plan: string, date: string | null) =>
      date
        ? `You still have full ${plan} access until ${date} while you fix it.`
        : `You still have full ${plan} access while you fix it.`,
    fixesPlay:
      'Common fixes: a card that has expired, a UPI daily limit, or a mandate that needs approving in your bank app.',
    fixesApple:
      'Common fixes: an expired card, or a payment method that needs updating in Settings.',
    fixPlay: 'Update payment in Google Play',
    fixApple: 'Update payment in the App Store',
    help: 'Get help',
  },
  redeem: {
    title: 'Redeem a code',
    subtitle: 'From your school, company or a Voxa partner.',
    label: 'Code',
    placeholder: 'e.g. TEACHER25',
    submit: 'Redeem',
    success: (plan: string, days: number) => `${plan} unlocked for ${days} days.`,
  },
  inbox: {
    title: 'Inbox',
    empty: "Nothing here yet. We'll keep messages from Voxa for 30 days.",
    markAll: 'Mark all as read',
    open: 'Inbox',
  },
  consent: {
    title: 'Ask a parent first',
    body: "You're under 13, so a parent or carer needs to say yes before you talk to the coach. Type their email and we'll send them a short note.",
    label: "Parent's email",
    send: 'Send to my parent',
    resend: 'Send again',
    check: "I've asked them",
    badEmail: 'Check the email address',
    waitingTitle: 'Waiting for your parent',
    waitingBody: (email: string) =>
      `We sent an email to ${email}. When they say yes, come back and tap "I've asked them". You can look around the app while you wait.`,
    why: 'We ask because talking to the coach uses your voice. Your parent can change their answer at any time.',
    grantedTitle: 'Your parent said yes',
    grantedBody: 'You can talk to the coach now. Have fun!',
    start: "Let's go",
    refusedTitle: 'Your parent said no',
    refusedBody:
      "You can still look around, but you can't talk to the coach. If they change their mind, they can use the link in their email.",
    homeTitle: 'Ask a parent to say yes',
    homeBody: 'Then you can talk to the coach.',
    homeWaiting: 'Waiting for your parent to say yes.',
  },
  reminders: {
    channel: 'Practice reminders',
    get title() {
      return `${coachName()} is ready when you are`;
    },
    bodies: [
      'A few minutes of speaking today keeps your English moving.',
      'Your session is ready. Just say hello.',
      'Small and often beats long and rare. Ready for today?',
      "Today's talk takes about as long as a cup of tea.",
    ],
  },
  notifications: {
    title: 'Notifications',
    open: 'Notifications',
    pushOff: 'Notifications are off for Voxa in your phone settings.',
    openSettings: 'Open settings',
    categories: {
      reminders: { title: 'Practice reminders', sub: 'Daily reminder, streaks, reviews due' },
      progress: { title: 'Progress', sub: 'Check-ins and score changes' },
      coach: {
        title: 'Coach',
        get sub() {
          return `Tips from ${coachName()}`;
        },
      },
      product: { title: 'New features', sub: 'Only when something useful ships' },
      offers: { title: 'Offers', sub: 'Discounts and free time' },
    } as Record<string, { title: string; sub: string }>,
    accountNote: 'Account and billing messages are always sent.',
    reminderTime: 'Daily reminder',
    reminderAuto: 'When I usually practise',
    quietHours: 'Quiet hours',
    quietWindow: (start: string, end: string) => `${start}–${end}`,
    quietWindowA11y: (start: string, end: string) => `Quiet from ${start} to ${end}`,
    quietSub: (start: string, end: string) =>
      `Nothing buzzes from ${start} to ${end} your time. Messages that arrive then wait until morning.`,
    marketing: 'News and offers by push and email',
    marketingSub: 'Up to one a day, never more than three a week.',
    teenOff: 'Offers stay off for learners under 18.',
  },
  pushPrompt: {
    title: 'Want a nudge to practise?',
    body: 'One short reminder at your usual time, and a heads-up before your streak ends. You can change this any time.',
    allow: 'Turn on reminders',
    later: 'Maybe later',
  },
  offer: {
    banner: 'Special offer',
    see: 'See offer',
  },
  support: {
    open: 'Help and support',
    title: 'How can we help?',
    search: 'Search help',
    searchPlaceholder: 'For example: microphone, refund, level',
    noResults: 'No answers match. Write to us and a person will help.',
    stillNeedHelp: 'Still need help?',
    stillNeedHelpBody: 'Write to us. A real person reads every message, usually within a day.',
    contact: 'Contact us',
    requests: 'Your requests',
    requestsUnread: (n: number) => `Your requests (${n} new ${n === 1 ? 'reply' : 'replies'})`,
    contactTitle: 'Write to us',
    topic: 'What is it about?',
    categories: {
      question: 'A question',
      technical: 'Something isn’t working',
      billing: 'Payments and plans',
      account: 'My account',
      feedback: 'An idea or feedback',
      get report_reply() {
        return `Report a reply from ${coachName()}`;
      },
    },
    message: 'Your message',
    messagePlaceholder: 'Tell us what happened and what you expected.',
    get reportPlaceholder() {
      return `What did ${coachName()} say, and what was wrong with it?`;
    },
    tooShort: 'Please tell us a little more (at least 10 characters).',
    privacy: 'Never share passwords, sign-in codes or card numbers. We never need them.',
    send: 'Send',
    sent: 'Thanks! We’ve got your message.',
    noRequests: 'You haven’t written to us yet.',
    request: (n: number) => `Request #${n}`,
    status: { open: 'We’re on it', waiting: 'We replied', resolved: 'Solved' },
    you: 'You',
    reply: 'Reply',
    replyPlaceholder: 'Write a reply',
    solved: 'My problem is solved',
    resolvedNote: 'This request is solved. Write again if you still need help.',
    notSent: 'Not sent. Check your connection and try again.',
    tooManyOpen: 'You already have several open requests. Please reply in one of them.',
    reportProblem: 'Report a problem',
    needHelp: 'Need help?',
  },
  profile: {
    title: 'You',
    plan: 'Plan',
    redeem: 'Redeem a code',
    signOut: 'Sign out',
    exportData: 'Email me a copy of my data',
    exportTitle: 'Your data',
    exportSent: (email: string) =>
      `We've sent everything we hold about you to ${email}. It can take a few minutes to arrive.`,
    exportFailed: 'Could not send your data',
    deleteAccount: 'Delete account',
    deleteKeep: 'Keep my account',
    deleteConfirm: 'Delete',
    deleteFailed: 'Could not delete',
    deleteConfirmTitle: 'Delete your account?',
    deleteConfirmBody:
      'Your progress and conversations will be deleted after 30 days. Sign in again before then to cancel. Cancel your subscription in the store first.',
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
