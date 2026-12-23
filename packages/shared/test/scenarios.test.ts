import { describe, expect, it } from 'vitest';
import {
  createConversationBodySchema,
  findScenario,
  SCENARIOS,
  scenariosForGoal,
} from '../src/index.js';

describe('scenarios', () => {
  it('have unique ids and an opening line', () => {
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(SCENARIOS.length);
    for (const s of SCENARIOS) expect(s.openingLine.length).toBeGreaterThan(10);
  });

  it('puts goal-specific scenarios first', () => {
    const list = scenariosForGoal('job_interview');
    expect(list[0]!.id).toBe('interview_about_you');
    expect(list).toHaveLength(SCENARIOS.length);
  });

  it('finds by id and validates request bodies', () => {
    expect(findScenario('hotel_problem')?.title).toBe('A problem at the hotel');
    expect(createConversationBodySchema.safeParse({ scenarioId: 'nope' }).success).toBe(false);
    expect(createConversationBodySchema.safeParse({ scenarioId: 'work_standup' }).success).toBe(
      true,
    );
  });
});
