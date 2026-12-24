import { findScenario, type AgentContext } from '@voxa/shared';
import { describe, expect, it } from 'vitest';
import { COACH_RULES, sessionBrief, TEXT_COACH_RULES } from '../src/index.js';

const scenario = findScenario('first_chat')!;
const context: AgentContext = {
  sessionId: 's1',
  scenarioId: 'first_chat',
  maxMinutes: 10,
  learner: {
    displayName: 'Priya',
    nativeLanguage: 'hi',
    goal: 'job_interview',
    jobTitle: null,
    cefrLevel: 'B1',
    correctionStyle: 'gentle',
    teenMode: false,
    childMode: false,
    coach: 'maya',
  },
  recentCorrections: [],
  focusSkills: [],
  memories: ['Has an interview on Friday'],
  assessment: null,
};

describe('coach prompt', () => {
  it('has voice and text rules that share the teaching style but not the medium', () => {
    expect(COACH_RULES).toContain('spoken aloud');
    expect(TEXT_COACH_RULES).not.toContain('spoken aloud');
    expect(TEXT_COACH_RULES).toContain('text chat');
    for (const rules of [COACH_RULES, TEXT_COACH_RULES]) {
      expect(rules).toContain('recast');
      expect(rules).toContain("Voxa's AI coach");
      expect(rules).not.toContain('Priya');
    }
  });

  it('briefs on the learner, style and memories', () => {
    const brief = sessionBrief(context, scenario);
    expect(brief).toContain('Name: Priya');
    expect(brief).toContain('gentle style');
    expect(brief).toContain('Has an interview on Friday');
  });

  it('briefs teens and children differently', () => {
    const teen = sessionBrief(
      { ...context, learner: { ...context.learner, teenMode: true } },
      scenario,
    );
    expect(teen).toContain('teenager');
    const child = sessionBrief(
      { ...context, learner: { ...context.learner, teenMode: true, childMode: true } },
      scenario,
    );
    expect(child).toContain('child under 13');
    expect(child).toContain('Never ask for their full name, school, address');
    expect(child).not.toContain('teenager');
  });

  it('plays the coach the learner chose', () => {
    const brief = sessionBrief(
      { ...context, learner: { ...context.learner, coach: 'arjun' } },
      scenario,
    );
    expect(brief).toContain('You are Arjun.');
    expect(brief).toContain('Scenario: Meet Arjun.');
    expect(brief).not.toContain('Maya');
    expect(sessionBrief(context, scenario)).toContain('You are Maya.');
  });
});
