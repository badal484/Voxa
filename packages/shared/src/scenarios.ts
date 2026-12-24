import type { CefrLevel } from './cefr.js';
import type { Goal } from './user.js';

/**
 * Conversation scenarios. Each one tells the coach who to play and what the learner practises.
 * Content lives in code for Phase 1; it moves to the database with the content admin in Phase 3.
 */
export interface Scenario {
  id: string;
  title: string;
  subtitle: string;
  /** Goals this scenario serves, used to recommend it. */
  goals: readonly Goal[];
  /** Who the coach plays. */
  coachRole: string;
  /** What the learner should be able to do by the end. */
  learnerTask: string;
  /** The coach's first line, spoken as soon as the learner joins. */
  openingLine: string;
  targetMinutes: number;
  /** Who the learner talks with, shown before they start. */
  partner: { name: string; about: string };
  /** Useful phrases for this conversation, shown before it starts (not a script). */
  phrases: readonly string[];
  /** Skill-graph ids this conversation practises (see @voxa/learning-engine). */
  skills: readonly string[];
  /** Levels it suits; the planner avoids recommending it far outside this range. */
  minLevel: CefrLevel;
  maxLevel: CefrLevel;
}

export const SCENARIOS = [
  {
    id: 'first_chat',
    title: 'Meet Maya',
    subtitle: 'A relaxed first conversation about you',
    goals: ['job_interview', 'work', 'study_abroad', 'travel', 'exam', 'daily_life'],
    coachRole:
      'Maya, a warm English coach meeting the learner for the first time. Ask about their life, work and why they are learning English.',
    learnerTask: 'Introduce yourself and talk about your goals.',
    openingLine:
      "Hi, I'm Maya! It's lovely to meet you. Tell me a little about yourself: what do you do?",
    targetMinutes: 5,
    partner: { name: 'Your coach', about: 'Warm, curious and patient' },
    phrases: ['I work as…', "I'm learning English because…", 'What about you?'],
    skills: [
      'cd.introduce_self',
      'cd.describe_job',
      'fn.questions',
      'g.present_simple',
      'cd.small_talk',
    ],
    minLevel: 'A1',
    maxLevel: 'B2',
  },
  {
    id: 'interview_about_you',
    title: 'Tell me about yourself',
    subtitle: 'The first question of every job interview',
    goals: ['job_interview'],
    coachRole:
      'A friendly hiring manager interviewing the learner for a job that matches their profile. Start with "tell me about yourself", then ask natural follow-up questions about their experience.',
    learnerTask: 'Give a clear 1-minute introduction and answer follow-up questions.',
    openingLine: 'Thanks for coming in today. To start, could you tell me a little about yourself?',
    targetMinutes: 8,
    partner: { name: 'A hiring manager', about: 'Friendly and interested in your story' },
    phrases: [
      "I've been working as… for…",
      'What I enjoy most is…',
      "That's why I applied for this role.",
    ],
    skills: [
      'cd.past_experience',
      'cd.describe_job',
      'g.present_perfect',
      'g.for_since',
      'v.career',
      'fl.extended_turns',
    ],
    minLevel: 'A2',
    maxLevel: 'C1',
  },
  {
    id: 'interview_strengths',
    title: 'Strengths and a hard moment',
    subtitle: 'Behavioural interview questions',
    goals: ['job_interview'],
    coachRole:
      'A hiring manager asking behavioural questions: greatest strength, a weakness, a time the learner solved a difficult problem. Ask one question at a time and probe for specifics.',
    learnerTask: 'Answer with a real example: situation, what you did, and the result.',
    openingLine: "Let's talk about how you work. What would you say is your greatest strength?",
    targetMinutes: 10,
    partner: { name: 'A hiring manager', about: 'Asks follow-up questions' },
    phrases: [
      'One of my strengths is…',
      'A time I had to… was when…',
      'What I learned from that was…',
    ],
    skills: [
      'cd.strengths_weaknesses',
      'cd.star_answer',
      'v.personality',
      'pr.positive_framing',
      'fn.cause_effect',
      'g.past_simple',
    ],
    minLevel: 'B1',
    maxLevel: 'C2',
  },
  {
    id: 'work_standup',
    title: 'Daily stand-up',
    subtitle: 'Share progress and blockers with your team',
    goals: ['work'],
    coachRole:
      "The learner's team lead running a short morning stand-up. Ask what they did yesterday, what they will do today and whether anything is blocking them.",
    learnerTask: 'Give a short, clear update and explain a problem.',
    openingLine: "Morning! Let's keep it quick today. What did you work on yesterday?",
    targetMinutes: 5,
    partner: { name: 'Your team lead', about: 'Busy, keeps things short' },
    phrases: ['Yesterday I finished…', "Today I'm going to…", "I'm blocked on…"],
    skills: [
      'cd.give_update',
      'cd.explain_problem',
      'g.present_perfect',
      'g.present_continuous',
      'fn.sequencing',
    ],
    minLevel: 'A2',
    maxLevel: 'B2+',
  },
  {
    id: 'colleague_small_talk',
    title: 'Coffee with a colleague',
    subtitle: 'Small talk that builds relationships',
    goals: ['work', 'daily_life'],
    coachRole:
      'A friendly new colleague chatting by the coffee machine about the weekend, hobbies, food and the city.',
    learnerTask: 'Keep a casual conversation going and ask questions back.',
    openingLine: 'Hey! I don’t think we’ve properly met yet. How was your weekend?',
    targetMinutes: 5,
    partner: { name: 'A new colleague', about: 'Chatty and relaxed' },
    phrases: ['How was your weekend?', 'Have you tried…?', "I'm really into… at the moment."],
    skills: [
      'cd.small_talk',
      'fn.reacting',
      'pr.small_talk_norms',
      'g.past_simple',
      'fn.questions',
    ],
    minLevel: 'A2',
    maxLevel: 'B2+',
  },
  {
    id: 'hotel_problem',
    title: 'A problem at the hotel',
    subtitle: 'Explain a problem politely and get it fixed',
    goals: ['travel'],
    coachRole:
      "A hotel receptionist. The learner's room has a problem (the air conditioning is broken). Be helpful but say the hotel is nearly full, so they need to negotiate.",
    learnerTask: 'Describe the problem politely and agree on a solution.',
    openingLine: 'Good evening, front desk. How can I help you?',
    targetMinutes: 5,
    partner: { name: 'The hotel receptionist', about: 'Helpful, but the hotel is nearly full' },
    phrases: [
      "I'm afraid there's a problem with…",
      'Would it be possible to…?',
      'What can you do for me?',
    ],
    skills: [
      'cd.handle_service_issue',
      'cd.explain_problem',
      'pr.softening',
      'fn.requests',
      'g.indirect_questions',
    ],
    minLevel: 'A2',
    maxLevel: 'B2',
  },
  {
    id: 'professor_office_hours',
    title: 'Office hours',
    subtitle: 'Ask your professor for help',
    goals: ['study_abroad', 'exam'],
    coachRole:
      'A university professor during office hours. The learner wants help with an assignment and an extension on the deadline.',
    learnerTask: 'Explain what you need and ask for help politely.',
    openingLine: 'Come in, come in. What can I help you with today?',
    targetMinutes: 6,
    partner: { name: 'Your professor', about: 'Kind but has a full schedule' },
    phrases: [
      'Could I ask you about…?',
      "I'm having trouble with…",
      'Would it be possible to get an extension?',
    ],
    skills: [
      'fn.requests',
      'pr.softening',
      'g.indirect_questions',
      'cd.explain_problem',
      'pr.formal_informal',
    ],
    minLevel: 'B1',
    maxLevel: 'C1',
  },
  {
    id: 'cafe_order',
    title: 'At the café',
    subtitle: 'Order, ask questions and pay',
    goals: ['travel', 'daily_life'],
    coachRole:
      'A friendly barista in a busy café. Take the order, ask about size, milk and whether it is to take away, and mention a special of the day.',
    learnerTask: 'Order food and a drink, ask one question and pay.',
    openingLine: 'Hi there! What can I get for you today?',
    targetMinutes: 4,
    partner: { name: 'A barista', about: 'Quick and friendly in a busy café' },
    phrases: ['Could I have a…, please?', 'What do you recommend?', 'To take away, please.'],
    skills: ['cd.order_food', 'fn.requests', 'v.food', 'g.modals_can_could', 'l.numbers'],
    minLevel: 'A1',
    maxLevel: 'B1',
  },
  {
    id: 'weekend_plans',
    title: 'Making weekend plans',
    subtitle: 'Suggest, agree and arrange a time',
    goals: ['daily_life', 'study_abroad', 'travel'],
    coachRole:
      'A friend trying to plan something fun together this weekend. Suggest a couple of ideas, have one small scheduling conflict, and agree on a time and place.',
    learnerTask: 'Suggest a plan, react to ideas and agree on when and where.',
    openingLine: 'So, are you free this weekend? I was thinking we could do something fun.',
    targetMinutes: 5,
    partner: { name: 'A friend', about: 'Full of ideas, busy on Saturday' },
    phrases: ['How about…?', "I can't on…, but… works for me.", 'Shall we meet at…?'],
    skills: [
      'cd.make_plans',
      'fn.suggestions',
      'g.future_going_to',
      'g.present_continuous_future',
      'g.prepositions_time_place',
    ],
    minLevel: 'A2',
    maxLevel: 'B1+',
  },
  {
    id: 'meeting_disagree',
    title: 'Disagree in a meeting',
    subtitle: 'Push back politely and propose an alternative',
    goals: ['work'],
    coachRole:
      "A colleague in a project meeting who proposes moving the launch date earlier. Defend the idea with reasons, but be open to a good alternative. Ask the learner's opinion directly.",
    learnerTask: 'Disagree politely, explain why and propose a better option.',
    openingLine:
      "Okay, so my proposal is that we launch two weeks earlier than planned. I think we can do it. What's your view?",
    targetMinutes: 7,
    partner: { name: 'A colleague', about: 'Confident about their plan' },
    phrases: ['I see your point, but…', 'My concern is that…', 'Could we look at another option?'],
    skills: [
      'cd.meeting_participation',
      'fn.agree_disagree',
      'cd.propose_solution',
      'pr.softening',
      'g.conditionals_1',
      'v.business_meetings',
    ],
    minLevel: 'B1',
    maxLevel: 'C2',
  },
  {
    id: 'salary_negotiation',
    title: 'Negotiate an offer',
    subtitle: 'Discuss salary and conditions with confidence',
    goals: ['job_interview', 'work'],
    coachRole:
      'A recruiter who has just offered the learner a job. The salary is a little below what they hoped. Be friendly, have some flexibility, and ask them to justify their request.',
    learnerTask: 'Thank them, ask for a better offer with reasons and agree on next steps.',
    openingLine:
      "Great news: we'd love to offer you the position! The starting salary would be 48,000. How does that sound?",
    targetMinutes: 7,
    partner: { name: 'A recruiter', about: 'Friendly, with a little room to move' },
    phrases: [
      "Thank you, I'm really excited about the role.",
      'Based on my experience, I was expecting…',
      'Is there any flexibility on…?',
    ],
    skills: [
      'cd.negotiate',
      'pr.softening',
      'g.conditionals_2',
      'fn.cause_effect',
      'v.career',
      'l.numbers',
    ],
    minLevel: 'B1+',
    maxLevel: 'C2',
  },
  {
    id: 'seminar_discussion',
    title: 'Seminar discussion',
    subtitle: 'Share and defend an idea in class',
    goals: ['study_abroad', 'exam'],
    coachRole:
      'A fellow student in a university seminar on whether social media does more harm than good. Share a view, ask for theirs, and challenge it with a counterpoint.',
    learnerTask: 'Give an opinion with evidence, respond to a counterpoint and ask a question.',
    openingLine:
      "So today's question is whether social media does more harm than good. I'm honestly not sure. Where do you stand?",
    targetMinutes: 7,
    partner: { name: 'A fellow student', about: 'Likes a good debate' },
    phrases: ['In my view…', "That's a fair point, but…", 'What makes you think that?'],
    skills: [
      'cd.academic_discussion',
      'cd.opinion_reasons',
      'fn.hedging',
      'fn.contrast',
      'v.academic',
      'cd.discuss_pros_cons',
    ],
    minLevel: 'B1+',
    maxLevel: 'C2',
  },
] as const satisfies readonly Scenario[];

export type ScenarioId = (typeof SCENARIOS)[number]['id'];
export const SCENARIO_IDS = SCENARIOS.map((s) => s.id) as [ScenarioId, ...ScenarioId[]];

export function findScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

/** Session "scenario" ids used for assessments (not selectable as conversations). */
export const ASSESSMENT_SCENARIO_TITLES: Record<string, string> = {
  placement: 'Find your level',
  checkin: 'Progress check-in',
};

/** A learner-facing title for any session, conversation or assessment. */
export function sessionTitle(scenarioId: string): string {
  return findScenario(scenarioId)?.title ?? ASSESSMENT_SCENARIO_TITLES[scenarioId] ?? scenarioId;
}

/** The scenario as the learner's chosen coach plays it ("Meet Maya" becomes "Meet Arjun"). */
export function scenarioForCoach<S extends Scenario>(scenario: S, coachName: string): S {
  if (coachName === 'Maya') return scenario;
  const swap = (t: string) => t.replace(/\bMaya\b/g, coachName);
  return {
    ...scenario,
    title: swap(scenario.title),
    coachRole: swap(scenario.coachRole),
    openingLine: swap(scenario.openingLine),
  };
}

/** Scenarios for a goal, most relevant first; "Meet Maya" is always offered. */
export function scenariosForGoal(goal: Goal | null | undefined): Scenario[] {
  if (!goal) return [...SCENARIOS];
  const matching = SCENARIOS.filter(
    (s) => s.goals.length < 6 && (s.goals as readonly Goal[]).includes(goal),
  );
  const rest = SCENARIOS.filter((s) => !matching.includes(s as never));
  return [...matching, ...rest];
}
