import { CEFR_LEVELS, GOALS, type CefrLevel, type Goal } from '@voxa/shared';

export const SKILL_TYPES = [
  'can_do',
  'function',
  'grammar',
  'vocabulary',
  'pronunciation',
  'pragmatics',
  'fluency',
  'listening',
] as const;
export type SkillType = (typeof SKILL_TYPES)[number];

export interface SkillNode {
  id: string;
  type: SkillType;
  cefr: CefrLevel;
  /** Learner-facing name, short. */
  title: string;
  /** How much this skill matters for each goal (0–1). */
  goalWeights: Record<Goal, number>;
  /** Skills that should come first. */
  prerequisites: readonly string[];
  /** Guidance for the coach when this is a focus skill: how to create chances to use it. */
  coachTip?: string;
}

/**
 * Compact source format: [id, type, cefr, title, weights, prerequisites, coachTip].
 * Weights: "ji1 wk.8" = job_interview 1, work 0.8; any goal not listed gets the "*" value
 * (default 0.2). Goal keys: ji job_interview, wk work, sa study_abroad, tr travel, ex exam,
 * dl daily_life.
 */
type Row = readonly [string, SkillType, CefrLevel, string, string, readonly string[], string?];

const GOAL_KEYS: Record<string, Goal> = {
  ji: 'job_interview',
  wk: 'work',
  sa: 'study_abroad',
  tr: 'travel',
  ex: 'exam',
  dl: 'daily_life',
};

// prettier-ignore
const ROWS: readonly Row[] = [
  // ---- Can-do goals (the outcomes learners care about) ----
  ['cd.introduce_self', 'can_do', 'A1', 'Introduce yourself', '*.9', ['g.be', 'v.personal_info'], 'Ask about their name, where they are from and what they do.'],
  ['cd.describe_job', 'can_do', 'A2', 'Describe your job', 'ji1 wk1 sa.4 ex.6 dl.4', ['g.present_simple', 'v.work_basics'], 'Ask what a normal working day looks like for them.'],
  ['cd.daily_routine', 'can_do', 'A2', 'Talk about your day', 'dl.9 ex.6 sa.6 tr.3', ['g.present_simple', 'v.time'], 'Ask about their morning, evening and weekend routine.'],
  ['cd.past_experience', 'can_do', 'B1', 'Talk about your experience', 'ji1 wk.7 ex.7 sa.6 dl.4', ['g.past_simple', 'g.present_perfect'], 'Ask about previous jobs, studies and how long they have done things.'],
  ['cd.tell_story', 'can_do', 'B1', 'Tell a story about something that happened', 'ji.8 wk.5 ex.8 dl.7 sa.6 tr.5', ['g.past_simple', 'g.past_continuous', 'fn.sequencing'], 'Ask them to tell you about a memorable day, trip or problem they solved.'],
  ['cd.strengths_weaknesses', 'can_do', 'B1', 'Talk about your strengths and weaknesses', 'ji1 wk.5 *.1', ['cd.describe_job', 'v.personality'], 'Ask about their greatest strength and something they are working to improve.'],
  ['cd.star_answer', 'can_do', 'B2', 'Answer with a clear example (situation, action, result)', 'ji1 wk.6 ex.5', ['cd.tell_story', 'fn.cause_effect'], 'Ask for a specific time they handled a challenge, then probe for the result.'],
  ['cd.explain_problem', 'can_do', 'B1', 'Explain a problem and ask for help', 'wk.9 tr.8 sa.7 dl.7 ji.4', ['fn.requests', 'g.present_continuous'], 'Put them in a situation where something is not working and they must explain it.'],
  ['cd.give_update', 'can_do', 'B1', 'Give a status update', 'wk1 ji.5 sa.4', ['g.present_perfect', 'fn.sequencing'], 'Ask what they have done so far and what is next.'],
  ['cd.propose_solution', 'can_do', 'B2', 'Propose a solution and persuade', 'wk1 ji.7 sa.5 ex.6', ['cd.explain_problem', 'fn.suggestions', 'g.conditionals_1'], 'Describe a problem and ask what they would suggest, then push back gently.'],
  ['cd.opinion_reasons', 'can_do', 'B1', 'Give your opinion with reasons', 'ex1 sa.8 wk.7 ji.7 dl.6', ['fn.opinions', 'fn.cause_effect'], 'Ask their opinion on a light topic and ask why.'],
  ['cd.discuss_pros_cons', 'can_do', 'B2', 'Compare options: pros and cons', 'ex1 wk.8 sa.8 ji.6', ['cd.opinion_reasons', 'g.comparatives', 'fn.contrast'], 'Give them two options to compare, such as working from home or the office.'],
  ['cd.small_talk', 'can_do', 'A2', 'Make small talk', 'wk.8 dl.9 tr.7 sa.7 ji.5', ['fn.questions', 'pr.small_talk_norms'], 'Chat casually about the weekend, the weather or food, and see if they ask questions back.'],
  ['cd.ask_directions', 'can_do', 'A2', 'Ask for and understand directions', 'tr1 dl.6 sa.6', ['fn.questions', 'v.places'], 'Play a local they ask for directions.'],
  ['cd.order_food', 'can_do', 'A1', 'Order food and drinks', 'tr1 dl.8 sa.5', ['v.food'], 'Play a waiter taking their order.'],
  ['cd.handle_service_issue', 'can_do', 'B1', 'Complain politely and get a solution', 'tr1 dl.7 sa.5 wk.4', ['cd.explain_problem', 'pr.softening'], 'Play staff who are polite but cannot easily fix the problem.'],
  ['cd.make_plans', 'can_do', 'A2', 'Make plans and arrangements', 'dl.9 wk.7 tr.7 sa.7', ['g.future_going_to', 'g.present_continuous_future', 'v.time'], 'Try to arrange a meeting or a weekend plan with them.'],
  ['cd.phone_call', 'can_do', 'B1', 'Handle a phone or video call', 'wk.9 tr.6 ji.6 dl.5', ['fn.clarification', 'l.phone_audio'], 'Run the conversation like a call: greetings, reason for calling, confirming details.'],
  ['cd.meeting_participation', 'can_do', 'B2', 'Take part in a meeting', 'wk1 ji.4 sa.5', ['fn.agree_disagree', 'fn.interrupting', 'cd.opinion_reasons'], 'Run a short meeting and ask for their view on a decision.'],
  ['cd.negotiate', 'can_do', 'B2', 'Negotiate politely', 'wk.9 ji.7 tr.4', ['cd.propose_solution', 'pr.softening', 'g.conditionals_2'], 'Negotiate a deadline, price or salary with them.'],
  ['cd.present_idea', 'can_do', 'B2', 'Present an idea clearly', 'wk.9 sa.8 ex.7 ji.6', ['fn.sequencing', 'fn.signposting'], 'Ask them to present an idea or project in one minute, then ask questions.'],
  ['cd.questions_for_interviewer', 'can_do', 'B1', 'Ask good questions at the end of an interview', 'ji1 *.1', ['fn.questions', 'g.indirect_questions'], 'At the end, ask "Do you have any questions for me?"'],
  ['cd.academic_discussion', 'can_do', 'B2', 'Discuss ideas in class or a seminar', 'sa1 ex.8', ['cd.opinion_reasons', 'fn.agree_disagree', 'fn.hedging'], 'Discuss a topic like a seminar partner and challenge their view kindly.'],
  ['cd.describe_place_person', 'can_do', 'A2', 'Describe a place or a person', 'ex.9 dl.8 tr.7 sa.6', ['g.adjectives_order', 'v.descriptions'], 'Ask them to describe their home town or a person they admire.'],
  ['cd.hypothetical', 'can_do', 'B2', 'Talk about imaginary situations', 'ex.9 sa.6 wk.5 ji.5 dl.5', ['g.conditionals_2'], 'Ask "What would you do if…" questions.'],
  ['cd.express_feelings', 'can_do', 'B1', 'Express feelings and react', 'dl.9 wk.5 sa.6 ex.6', ['v.feelings', 'fn.reacting'], 'Share small news and see how they react; ask how they felt about an event.'],

  // ---- Communicative functions ----
  ['fn.questions', 'function', 'A1', 'Asking questions', '*.8', ['g.question_forms'], 'Encourage them to ask you questions back.'],
  ['fn.requests', 'function', 'A2', 'Making polite requests', 'tr1 wk.8 dl.8 sa.8 ji.5', ['g.modals_can_could'], 'Create situations where they need to ask you for something.'],
  ['fn.clarification', 'function', 'A2', 'Asking someone to repeat or explain', '*.8', ['fn.questions'], 'Now and then use a less common word so they need to ask what it means.'],
  ['fn.opinions', 'function', 'A2', 'Giving opinions', 'ex1 sa.8 wk.7 ji.7 dl.6', ['g.present_simple'], 'Ask what they think about things.'],
  ['fn.agree_disagree', 'function', 'B1', 'Agreeing and disagreeing politely', 'wk.9 ex.9 sa.9 ji.5 dl.6', ['fn.opinions', 'pr.softening'], 'State an opinion they might disagree with.'],
  ['fn.suggestions', 'function', 'B1', 'Making suggestions', 'wk.9 dl.7 tr.6 sa.6', ['g.modals_should'], 'Ask what they suggest you do about a situation.'],
  ['fn.cause_effect', 'function', 'B1', 'Explaining causes and results', 'ex.9 ji.8 wk.8 sa.8', ['g.linkers_basic'], 'Ask "why" and "what happened then" follow-up questions.'],
  ['fn.contrast', 'function', 'B1', 'Contrasting ideas (however, although)', 'ex1 sa.8 wk.7 ji.7', ['g.linkers_basic'], 'Ask about advantages and disadvantages.'],
  ['fn.sequencing', 'function', 'A2', 'Ordering events (first, then, after that)', 'ji.8 wk.8 ex.8 dl.6 sa.6', ['g.linkers_basic'], 'Ask them to explain a process step by step.'],
  ['fn.signposting', 'function', 'B2', 'Structuring a longer answer', 'wk.8 sa.8 ex.9 ji.8', ['fn.sequencing'], 'Ask a broad question that needs a structured answer.'],
  ['fn.interrupting', 'function', 'B2', 'Interrupting and taking a turn politely', 'wk1 sa.7 ex.4', ['pr.softening'], 'Talk a little longer than usual so they need to come in.'],
  ['fn.hedging', 'function', 'B2', 'Sounding less certain (I tend to, it seems)', 'sa.9 ex.8 wk.7 ji.5', ['g.modals_may_might'], 'Ask about things they are not sure about.'],
  ['fn.reacting', 'function', 'A2', 'Reacting naturally (Really? That sounds great!)', 'dl1 wk.7 tr.6 sa.6', [], 'Share small news and leave space for a reaction.'],
  ['fn.apologising', 'function', 'A2', 'Apologising and explaining', 'wk.8 tr.7 dl.7 ji.4', ['g.past_simple'], 'Create a small situation where they arrive late or forget something.'],

  // ---- Grammar ----
  ['g.be', 'grammar', 'A1', 'Using "be" (I am, she is)', '*.6', []],
  ['g.question_forms', 'grammar', 'A1', 'Question word order', '*.6', ['g.be']],
  ['g.present_simple', 'grammar', 'A1', 'Present simple (I work, she works)', '*.7', ['g.be'], 'Ask about habits and facts in their life.'],
  ['g.third_person_s', 'grammar', 'A1', 'He/she works (the -s ending)', '*.5', ['g.present_simple'], 'Ask about a friend or family member\'s job and routine.'],
  ['g.articles', 'grammar', 'A2', 'Articles (a, an, the)', '*.6', ['g.be']],
  ['g.plurals_countable', 'grammar', 'A2', 'Plurals and countable nouns', '*.5', ['g.articles']],
  ['g.present_continuous', 'grammar', 'A2', 'Present continuous (I am working on…)', '*.6', ['g.present_simple'], 'Ask what they are working on or doing these days.'],
  ['g.past_simple', 'grammar', 'A2', 'Past simple (I worked, I went)', '*.8', ['g.present_simple'], 'Ask about yesterday, last weekend or their last job.'],
  ['g.past_irregular', 'grammar', 'A2', 'Irregular past verbs (went, made, took)', '*.7', ['g.past_simple']],
  ['g.future_going_to', 'grammar', 'A2', 'Future with "going to"', 'dl.7 wk.6 tr.6 ji.5 *.4', ['g.present_continuous'], 'Ask about their plans for the weekend or the year.'],
  ['g.present_continuous_future', 'grammar', 'A2', 'Arrangements (I am meeting him on Friday)', 'wk.7 dl.6 tr.6 *.3', ['g.present_continuous']],
  ['g.modals_can_could', 'grammar', 'A2', 'Can and could', '*.6', ['g.present_simple']],
  ['g.comparatives', 'grammar', 'A2', 'Comparatives and superlatives', 'ex.8 tr.6 dl.6 *.4', ['g.adjectives_order']],
  ['g.adjectives_order', 'grammar', 'A2', 'Adjectives and word order', '*.4', ['g.be']],
  ['g.prepositions_time_place', 'grammar', 'A2', 'Prepositions of time and place (in, on, at)', '*.6', []],
  ['g.linkers_basic', 'grammar', 'A2', 'Linking words (because, so, but)', '*.7', [], 'Ask "why" questions so they need "because" and "so".'],
  ['g.present_perfect', 'grammar', 'B1', 'Present perfect (I have worked…)', 'ji1 wk.9 ex.8 sa.7 dl.6 tr.5', ['g.past_simple', 'g.past_participles'], 'Ask about experience up to now: "How long have you…", "Have you ever…".'],
  ['g.past_participles', 'grammar', 'A2', 'Past participles (done, been, written)', '*.5', ['g.past_irregular']],
  ['g.for_since', 'grammar', 'B1', 'For and since', 'ji.9 wk.8 ex.6 *.4', ['g.present_perfect'], 'Ask how long they have done their job, lived in their city, studied English.'],
  ['g.past_continuous', 'grammar', 'B1', 'Past continuous (I was working when…)', 'ex.8 ji.6 dl.6 *.4', ['g.past_simple']],
  ['g.modals_should', 'grammar', 'B1', 'Should and ought to', 'wk.7 dl.6 sa.6 *.4', ['g.modals_can_could']],
  ['g.modals_may_might', 'grammar', 'B1', 'May and might', 'wk.6 sa.7 ex.7 *.4', ['g.modals_can_could']],
  ['g.conditionals_1', 'grammar', 'B1', 'First conditional (If it rains, I will…)', 'wk.8 ex.8 ji.6 sa.6 *.4', ['g.future_will']],
  ['g.future_will', 'grammar', 'A2', 'Future with "will"', '*.6', ['g.present_simple']],
  ['g.conditionals_2', 'grammar', 'B2', 'Second conditional (If I were…, I would…)', 'ex.9 wk.7 ji.6 sa.6 *.4', ['g.conditionals_1', 'g.past_simple'], 'Ask "What would you do if…" questions.'],
  ['g.relative_clauses', 'grammar', 'B1', 'Relative clauses (the project that I led)', 'ji.7 wk.7 ex.8 sa.7 *.4', ['g.present_simple']],
  ['g.passive', 'grammar', 'B2', 'The passive (it was decided…)', 'wk.7 sa.8 ex.8 ji.5 *.3', ['g.past_participles']],
  ['g.indirect_questions', 'grammar', 'B1', 'Polite indirect questions (Could you tell me where…)', 'tr.8 wk.8 ji.7 sa.7 dl.5', ['g.question_forms'], 'Create moments where a polite question is needed.'],
  ['g.reported_speech', 'grammar', 'B2', 'Reporting what someone said', 'wk.8 ex.7 sa.6 *.4', ['g.past_simple']],
  ['g.gerund_infinitive', 'grammar', 'B1', 'Verb patterns (enjoy working, want to work)', '*.6', ['g.present_simple']],
  ['g.used_to', 'grammar', 'B1', 'Used to (I used to work…)', 'ji.6 ex.7 dl.6 *.4', ['g.past_simple']],
  ['g.question_tags', 'grammar', 'B2', 'Question tags (…, isn\'t it?)', 'dl.6 wk.5 *.3', ['g.question_forms']],

  // ---- Vocabulary ----
  ['v.personal_info', 'vocabulary', 'A1', 'Personal information words', '*.6', []],
  ['v.work_basics', 'vocabulary', 'A2', 'Everyday work words', 'ji1 wk1 sa.4 *.3', []],
  ['v.time', 'vocabulary', 'A1', 'Time, days and dates', '*.6', []],
  ['v.food', 'vocabulary', 'A1', 'Food and drink', 'tr.9 dl.8 *.3', []],
  ['v.places', 'vocabulary', 'A1', 'Places in a city', 'tr.9 dl.7 sa.6 *.3', []],
  ['v.travel', 'vocabulary', 'A2', 'Travel and hotels', 'tr1 *.2', ['v.places']],
  ['v.feelings', 'vocabulary', 'A2', 'Feelings and emotions', 'dl.8 ex.7 *.5', []],
  ['v.personality', 'vocabulary', 'B1', 'Describing personality and skills', 'ji1 wk.7 ex.6 *.3', ['v.descriptions']],
  ['v.descriptions', 'vocabulary', 'A2', 'Describing people and places', 'ex.8 dl.7 tr.6 *.4', []],
  ['v.career', 'vocabulary', 'B1', 'Career and achievements (led, managed, improved)', 'ji1 wk.8 *.2', ['v.work_basics'], 'Ask about results they achieved and teams they worked with.'],
  ['v.business_meetings', 'vocabulary', 'B2', 'Meeting language (agenda, deadline, follow up)', 'wk1 ji.5 *.2', ['v.work_basics']],
  ['v.academic', 'vocabulary', 'B2', 'Academic words (research, evidence, significant)', 'sa1 ex.9 *.2', []],
  ['v.collocations', 'vocabulary', 'B2', 'Natural word pairs (make a decision, take a break)', '*.6', [], 'Use natural collocations in your replies and notice if they use them.'],
  ['v.phrasal_verbs', 'vocabulary', 'B1', 'Common phrasal verbs (set up, find out)', 'wk.7 dl.8 tr.6 *.5', []],
  ['v.idioms', 'vocabulary', 'C1', 'Common idioms', 'dl.5 wk.5 ex.6 *.3', ['v.phrasal_verbs']],
  ['v.precise_words', 'vocabulary', 'C1', 'Precise, high-level words', 'ex.8 sa.7 wk.6 ji.6', ['v.collocations']],

  // ---- Pronunciation ----
  ['p.word_stress', 'pronunciation', 'A2', 'Word stress', '*.6', []],
  ['p.sentence_stress', 'pronunciation', 'B1', 'Sentence stress and rhythm', '*.5', ['p.word_stress']],
  ['p.th_sounds', 'pronunciation', 'A2', 'The "th" sounds', '*.4', []],
  ['p.v_w', 'pronunciation', 'A2', 'The v and w sounds', '*.4', []],
  ['p.final_consonants', 'pronunciation', 'A2', 'Clear endings (-ed, -s, final consonants)', '*.5', []],
  ['p.intonation', 'pronunciation', 'B1', 'Intonation for questions and politeness', '*.5', ['p.sentence_stress']],
  ['p.connected_speech', 'pronunciation', 'B2', 'Connected speech', 'dl.5 wk.5 *.4', ['p.sentence_stress']],

  // ---- Pragmatics and register ----
  ['pr.softening', 'pragmatics', 'B1', 'Softening (Could you possibly…, I\'m afraid…)', 'wk1 tr.8 ji.7 sa.7 dl.6', ['fn.requests'], 'Create moments where they need to say no or ask for something politely.'],
  ['pr.formal_informal', 'pragmatics', 'B1', 'Formal and casual language', 'wk.8 ji.8 sa.7 *.4', []],
  ['pr.small_talk_norms', 'pragmatics', 'A2', 'Small talk habits (asking back, safe topics)', 'wk.8 dl.8 tr.6 ji.5', []],
  ['pr.positive_framing', 'pragmatics', 'B2', 'Positive framing (a challenge I am working on)', 'ji1 wk.7 *.2', ['cd.strengths_weaknesses']],

  // ---- Fluency strategies ----
  ['fl.fillers', 'fluency', 'A2', 'Natural thinking phrases (Let me think…)', '*.7', [], 'Ask a question that needs a moment of thought.'],
  ['fl.paraphrasing', 'fluency', 'B1', 'Explaining a word you don\'t know', '*.7', [], 'Use a topic slightly beyond their vocabulary.'],
  ['fl.extended_turns', 'fluency', 'B1', 'Speaking for a minute without stopping', 'ji.9 ex1 wk.7 sa.8 *.5', ['fn.sequencing'], 'Ask open questions and give them space to keep talking.'],

  // ---- Listening ----
  ['l.numbers', 'listening', 'A2', 'Catching numbers, times and prices', 'tr.9 wk.6 dl.7 *.4', []],
  ['l.fast_speech', 'listening', 'B2', 'Understanding natural, fast speech', '*.6', []],
  ['l.phone_audio', 'listening', 'B1', 'Understanding calls and video meetings', 'wk.8 ji.6 *.4', []],
];

function parseWeights(spec: string): Record<Goal, number> {
  const tokens = spec.split(/\s+/).filter(Boolean);
  let fallback = 0.2;
  const explicit: Partial<Record<Goal, number>> = {};
  for (const t of tokens) {
    const m = /^(\*|[a-z]{2})([\d.]+)$/.exec(t);
    if (!m) throw new Error(`bad weight "${t}"`);
    const value = Number(m[2]);
    if (m[1] === '*') fallback = value;
    else {
      const goal = GOAL_KEYS[m[1]!];
      if (!goal) throw new Error(`unknown goal key "${m[1]}"`);
      explicit[goal] = value;
    }
  }
  return Object.fromEntries(GOALS.map((g) => [g, explicit[g] ?? fallback])) as Record<Goal, number>;
}

export const SKILLS: readonly SkillNode[] = ROWS.map(
  ([id, type, cefr, title, weights, prerequisites, coachTip]) => ({
    id,
    type,
    cefr,
    title,
    goalWeights: parseWeights(weights),
    prerequisites,
    ...(coachTip ? { coachTip } : {}),
  }),
);

const BY_ID = new Map(SKILLS.map((s) => [s.id, s]));

export function findSkill(id: string): SkillNode | undefined {
  return BY_ID.get(id);
}

export function cefrIndex(level: CefrLevel): number {
  return CEFR_LEVELS.indexOf(level);
}

/** Problems in a skill graph: unknown prerequisites, cycles, duplicate ids, bad weights. */
export function validateGraph(skills: readonly SkillNode[]): string[] {
  const errors: string[] = [];
  const ids = new Map<string, SkillNode>();
  for (const s of skills) {
    if (ids.has(s.id)) errors.push(`duplicate id ${s.id}`);
    ids.set(s.id, s);
    for (const [goal, w] of Object.entries(s.goalWeights)) {
      if (!(w >= 0 && w <= 1)) errors.push(`${s.id}: weight for ${goal} out of range`);
    }
  }
  for (const s of skills) {
    for (const p of s.prerequisites) {
      const pre = ids.get(p);
      if (!pre) errors.push(`${s.id}: unknown prerequisite ${p}`);
      else if (cefrIndex(pre.cefr) > cefrIndex(s.cefr))
        errors.push(`${s.id}: prerequisite ${p} is at a higher level`);
    }
  }
  // Cycle detection (depth-first, three colours).
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (id: string, path: string[]): void => {
    const st = state.get(id);
    if (st === 'done') return;
    if (st === 'visiting') {
      errors.push(`cycle: ${[...path, id].join(' → ')}`);
      return;
    }
    state.set(id, 'visiting');
    for (const p of ids.get(id)?.prerequisites ?? []) if (ids.has(p)) visit(p, [...path, id]);
    state.set(id, 'done');
  };
  for (const s of skills) visit(s.id, []);
  return errors;
}

/** All prerequisites of a skill, nearest first, without duplicates. */
export function prerequisitesOf(id: string, skills: ReadonlyMap<string, SkillNode> = BY_ID) {
  const out: string[] = [];
  const queue = [...(skills.get(id)?.prerequisites ?? [])];
  while (queue.length > 0) {
    const next = queue.shift()!;
    if (out.includes(next)) continue;
    out.push(next);
    queue.push(...(skills.get(next)?.prerequisites ?? []));
  }
  return out;
}
