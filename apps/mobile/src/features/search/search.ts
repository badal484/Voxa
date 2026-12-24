import {
  HELP_ARTICLES,
  SCENARIOS,
  type HelpArticle,
  type NotebookCard,
  type Scenario,
} from '@voxa/shared';

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

const matches = (query: string, text: string) => {
  const words = fold(query).split(/\s+/).filter(Boolean);
  const t = fold(text);
  return words.length > 0 && words.every((w) => t.includes(w));
};

export interface SearchResults {
  scenarios: Scenario[];
  notebook: NotebookCard[];
  help: HelpArticle[];
}

/** Searches conversations, the learner's notebook and help, all on the device. */
export function searchEverything(query: string, cards: readonly NotebookCard[]): SearchResults {
  if (fold(query).trim().length < 2) return { scenarios: [], notebook: [], help: [] };
  const seen = new Set<string>();
  return {
    scenarios: SCENARIOS.filter((s) =>
      matches(query, `${s.title} ${s.subtitle} ${s.learnerTask} ${s.phrases.join(' ')}`),
    ),
    notebook: cards
      .filter((c) => !seen.has(c.id) && (seen.add(c.id), true))
      .filter((c) => matches(query, `${c.original} ${c.corrected} ${c.explanation}`))
      .slice(0, 10),
    help: HELP_ARTICLES.filter((a) => matches(query, `${a.question} ${a.answer}`)).slice(0, 5),
  };
}
