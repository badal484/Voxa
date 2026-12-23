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
  },
] as const satisfies readonly Scenario[];

export type ScenarioId = (typeof SCENARIOS)[number]['id'];
export const SCENARIO_IDS = SCENARIOS.map((s) => s.id) as [ScenarioId, ...ScenarioId[]];

export function findScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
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
