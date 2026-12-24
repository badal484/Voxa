import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  AdminSupportQueue,
  AdminSupportTicket,
  SupportCategory,
  SupportPriority,
  SupportStatus,
} from '@voxa/shared';
import {
  HELP_ARTICLES,
  HELP_TOPICS,
  SUPPORT_CATEGORIES,
  SUPPORT_PRIORITIES,
  SUPPORT_STATUSES,
} from '@voxa/shared';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, patch, post } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Field,
  fmtDate,
  PageTitle,
  Select,
  Table,
  Td,
  TextArea,
} from '../ui';

export const CATEGORY_LABELS: Record<SupportCategory, string> = {
  question: 'Question',
  technical: 'Not working',
  billing: 'Payments',
  account: 'Account',
  feedback: 'Feedback',
  report_reply: 'AI report',
};
const STATUS_LABELS: Record<SupportStatus, string> = {
  open: 'Needs reply',
  waiting: 'Waiting on learner',
  resolved: 'Resolved',
};
const statusTone = (s: SupportStatus) =>
  s === 'open' ? ('warn' as const) : s === 'waiting' ? ('brand' as const) : ('good' as const);
const priorityTone = (p: SupportPriority) =>
  p === 'urgent' ? ('bad' as const) : p === 'high' ? ('warn' as const) : ('neutral' as const);

/** A help article's answer as a reply: on its own with a greeting and sign-off, or added to the
 * text already written (before the sign-off, if there is one). */
export function withHelpAnswer(current: string, answer: string, name: string | null): string {
  if (!current.trim()) return `Hi ${name ?? 'there'},\n\n${answer}\n\nVoxa Support`;
  const signOff = current.lastIndexOf('\n\nVoxa Support');
  return signOff === -1
    ? `${current.trimEnd()}\n\n${answer}`
    : `${current.slice(0, signOff).trimEnd()}\n\n${answer}${current.slice(signOff)}`;
}

/** "3 h" since the learner (or team) last wrote. */
export function waited(iso: string, now = new Date()): string {
  const m = Math.max(0, Math.round((now.getTime() - new Date(iso).getTime()) / 60_000));
  if (m < 60) return `${m} min`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} d`;
}

export function SupportQueue() {
  const [status, setStatus] = useState<SupportStatus | ''>('open');
  const [category, setCategory] = useState<SupportCategory | ''>('');
  const [assigned, setAssigned] = useState<'all' | 'me' | 'unassigned'>('all');
  const params = new URLSearchParams({ assigned, limit: '100' });
  if (status) params.set('status', status);
  if (category) params.set('category', category);
  const queue = useQuery({
    queryKey: ['support', status, category, assigned],
    queryFn: () => api<AdminSupportQueue>(`/support/tickets?${params.toString()}`),
    refetchInterval: 30_000,
  });
  const counts = queue.data?.counts;

  return (
    <>
      <PageTitle sub="Learners' questions and problems. Urgent and high priority first, then whoever has waited longest. AI reports and children are high priority.">
        Support
      </PageTitle>
      <Card>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <Field label="Status">
            <Select
              value={status}
              onChange={(e) => setStatus(e.target.value as SupportStatus | '')}
            >
              <option value="">All</option>
              {SUPPORT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                  {counts ? ` (${counts[s]})` : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Topic">
            <Select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportCategory | '')}
            >
              <option value="">All</option>
              {SUPPORT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Assigned">
            <Select
              value={assigned}
              onChange={(e) => setAssigned(e.target.value as 'all' | 'me' | 'unassigned')}
            >
              <option value="all">Anyone</option>
              <option value="me">Me</option>
              <option value="unassigned">Nobody</option>
            </Select>
          </Field>
        </div>
        <ErrorText error={queue.error} />
        <Table
          head={['Request', 'Learner', 'Topic', 'Priority', 'Status', 'Waiting', 'Assignee']}
          empty={queue.data?.items.length === 0}
        >
          {queue.data?.items.map((t) => (
            <tr key={t.id} className="hover:bg-canvas">
              <Td>
                <Link className="font-medium text-brand hover:underline" to={`/support/${t.id}`}>
                  #{t.number} {t.subject}
                </Link>
              </Td>
              <Td>
                {t.learner.displayName ?? 'Unnamed'}{' '}
                {t.learner.childMode ? <Badge tone="warn">child</Badge> : null}{' '}
                <span className="text-xs text-ink-soft">{t.learner.plan}</span>
              </Td>
              <Td>{CATEGORY_LABELS[t.category]}</Td>
              <Td>
                <Badge tone={priorityTone(t.priority)}>{t.priority}</Badge>
              </Td>
              <Td>
                <Badge tone={statusTone(t.status)}>{STATUS_LABELS[t.status]}</Badge>
              </Td>
              <Td className="tabular-nums">
                {t.lastFrom === 'learner' ? waited(t.lastMessageAt) : '–'}
              </Td>
              <Td>{t.assignee?.name ?? '–'}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

export function SupportTicketView() {
  const { id = '' } = useParams();
  const { me, can } = useAuth();
  const qc = useQueryClient();
  const key = ['support', 'ticket', id];
  const ticket = useQuery({
    queryKey: key,
    queryFn: () => api<AdminSupportTicket>(`/support/tickets/${id}`),
  });
  const [message, setMessage] = useState('');
  const [internal, setInternal] = useState(false);
  const write = can('support.write');
  const saved = (t: AdminSupportTicket) => {
    qc.setQueryData(key, t);
    void qc.invalidateQueries({ queryKey: ['support'] });
  };
  const send = useMutation({
    mutationFn: (resolve: boolean) =>
      post<AdminSupportTicket>(`/support/tickets/${id}/messages`, { message, internal, resolve }),
    onSuccess: (t) => {
      saved(t);
      setMessage('');
      setInternal(false);
    },
  });
  const update = useMutation({
    mutationFn: (b: {
      status?: SupportStatus;
      priority?: SupportPriority;
      assigneeId?: string | null;
    }) => patch<AdminSupportTicket>(`/support/tickets/${id}`, b),
    onSuccess: saved,
  });
  const draft = useMutation({
    mutationFn: () => post<{ draft: string }>(`/support/tickets/${id}/draft`),
    onSuccess: (d) => {
      setInternal(false);
      setMessage(d.draft);
    },
  });

  const t = ticket.data;
  if (!t) return <ErrorText error={ticket.error} />;
  const p = t.learnerProfile;
  return (
    <>
      <PageTitle sub={`${CATEGORY_LABELS[t.category]} · opened ${fmtDate(t.createdAt)}`}>
        #{t.number} {t.subject}
      </PageTitle>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <Card>
            <ol className="space-y-3" aria-label="Conversation">
              {t.messages.map((m) => (
                <li
                  key={m.id}
                  className={`rounded-xl border p-3 text-sm ${
                    m.from === 'learner'
                      ? 'border-line bg-canvas'
                      : m.from === 'note'
                        ? 'border-warn/30 bg-warn/10'
                        : 'border-brand/20 bg-brand-soft'
                  }`}
                >
                  <div className="mb-1 text-xs text-ink-soft">
                    {m.from === 'learner'
                      ? (t.learner.displayName ?? 'Learner')
                      : m.from === 'note'
                        ? `Note by ${m.authorName ?? 'team'} (learner can't see)`
                        : (m.authorName ?? 'Team')}{' '}
                    · {fmtDate(m.createdAt)}
                  </div>
                  <p className="whitespace-pre-wrap">{m.body}</p>
                </li>
              ))}
            </ol>
          </Card>
          {write ? (
            <Card title="Reply">
              <div className="space-y-3">
                <TextArea
                  aria-label="Message"
                  className="min-h-40"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={
                    internal
                      ? 'A note for the team. The learner never sees it.'
                      : 'Write to the learner'
                  }
                />
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={internal}
                    onChange={(e) => setInternal(e.target.checked)}
                  />
                  Internal note (only the team sees it)
                </label>
                {message.includes('[Agent') ? (
                  <p className="rounded-lg bg-warn/10 px-3 py-2 text-sm text-warn" role="status">
                    Remove the [Agent: …] notes before sending.
                  </p>
                ) : null}
                <ErrorText error={send.error ?? draft.error ?? update.error} />
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={!message.trim() || send.isPending || message.includes('[Agent')}
                    onClick={() => send.mutate(false)}
                  >
                    {internal ? 'Save note' : 'Send reply'}
                  </Button>
                  {!internal ? (
                    <Button
                      variant="secondary"
                      disabled={!message.trim() || send.isPending || message.includes('[Agent')}
                      onClick={() => send.mutate(true)}
                    >
                      Send and resolve
                    </Button>
                  ) : null}
                  <Select
                    aria-label="Insert a help answer"
                    className="w-auto"
                    value=""
                    onChange={(e) => {
                      const a = HELP_ARTICLES.find((x) => x.id === e.target.value);
                      if (a) setMessage((m) => withHelpAnswer(m, a.answer, t.learner.displayName));
                    }}
                  >
                    <option value="">Insert a help answer…</option>
                    {Object.entries(HELP_TOPICS).map(([topic, label]) => (
                      <optgroup key={topic} label={label}>
                        {HELP_ARTICLES.filter((a) => a.topic === topic).map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.question}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                  <Button variant="ghost" disabled={draft.isPending} onClick={() => draft.mutate()}>
                    {draft.isPending ? 'Drafting…' : 'Draft a reply with AI'}
                  </Button>
                </div>
                <p className="text-xs text-ink-soft">
                  AI drafts are suggestions from the help articles and this conversation. Check
                  every fact before sending; nothing is sent until you press Send.
                </p>
              </div>
            </Card>
          ) : null}
        </div>
        <div className="space-y-4">
          <Card title="Request">
            <div className="space-y-3 text-sm">
              <Field label="Status">
                <Select
                  disabled={!write}
                  value={t.status}
                  onChange={(e) => update.mutate({ status: e.target.value as SupportStatus })}
                >
                  {SUPPORT_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Priority">
                <Select
                  disabled={!write}
                  value={t.priority}
                  onChange={(e) => update.mutate({ priority: e.target.value as SupportPriority })}
                >
                  {SUPPORT_PRIORITIES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex items-center justify-between gap-2">
                <span>Assignee: {t.assignee?.name ?? 'nobody'}</span>
                {write && me && t.assignee?.id !== me.id ? (
                  <Button variant="secondary" onClick={() => update.mutate({ assigneeId: me.id })}>
                    Take it
                  </Button>
                ) : write && t.assignee ? (
                  <Button variant="ghost" onClick={() => update.mutate({ assigneeId: null })}>
                    Unassign
                  </Button>
                ) : null}
              </div>
            </div>
          </Card>
          <Card title="Learner">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-ink-soft">Name</dt>
              <dd>{t.learner.displayName ?? 'Unnamed'}</dd>
              <dt className="text-ink-soft">Plan</dt>
              <dd>{t.learner.plan}</dd>
              <dt className="text-ink-soft">Minutes today</dt>
              <dd className="tabular-nums">
                {p.todayMinutesUsed} / {p.todayMinutesLimit}
              </dd>
              <dt className="text-ink-soft">Level</dt>
              <dd>{p.cefrLevel ?? '–'}</dd>
              <dt className="text-ink-soft">First language</dt>
              <dd>{p.nativeLanguage ?? '–'}</dd>
              <dt className="text-ink-soft">Age</dt>
              <dd>
                {t.learner.childMode ? (
                  <Badge tone="warn">child mode</Badge>
                ) : p.teenMode ? (
                  <Badge tone="brand">teen mode</Badge>
                ) : (
                  'adult'
                )}
              </dd>
              <dt className="text-ink-soft">Joined</dt>
              <dd>{fmtDate(p.joinedAt)}</dd>
              <dt className="text-ink-soft">Device</dt>
              <dd>
                {t.context.platform ?? '–'} {t.context.appVersion ?? ''}{' '}
                {t.context.osVersion ? `(OS ${t.context.osVersion})` : ''}
              </dd>
            </dl>
            {can('users.read') ? (
              <Link
                className="mt-3 inline-block text-sm font-medium text-brand hover:underline"
                to={`/users/${t.learner.id}`}
              >
                Open learner (grants, sessions, block)
              </Link>
            ) : null}
            {t.context.sessionId ? (
              <p className="mt-2 text-xs text-ink-soft">
                About conversation <span className="font-mono">{t.context.sessionId}</span>
              </p>
            ) : null}
          </Card>
        </div>
      </div>
    </>
  );
}
