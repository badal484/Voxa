import type { Entitlement } from '@voxa/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams } from 'react-router';
import { api, post } from '../api';
import { useAuth } from '../auth';
import {
  Badge,
  Button,
  Card,
  ErrorText,
  Field,
  fmtDate,
  Input,
  PageTitle,
  ReasonButton,
  Select,
  statusTone,
  Table,
  Td,
} from '../ui';

interface Detail {
  id: string;
  email: string;
  status: string;
  createdAt: string;
  lastSeenAt: string | null;
  profile: {
    displayName: string | null;
    nativeLanguage: string | null;
    goal: string | null;
    level: string | null;
    score: number | null;
    timezone: string | null;
    ageBand: string | null;
  } | null;
  entitlement: Entitlement;
  subscriptions: {
    id: string;
    store: string;
    productId: string;
    plan: string;
    status: string;
    expiresAt: string | null;
    willRenew: boolean;
    environment: string;
  }[];
  grants: {
    id: string;
    plan: string;
    reason: string;
    startsAt: string;
    expiresAt: string;
    revokedAt: string | null;
    note: string | null;
  }[];
  sessions: {
    id: string;
    scenarioId: string;
    status: string;
    durationSeconds: number | null;
    createdAt: string;
  }[];
  notifications: {
    id: string;
    category: string;
    title: string;
    status: string;
    suppressedReason: string | null;
    pushed: boolean;
    openedAt: string | null;
    createdAt: string;
  }[];
  devices: {
    id: string;
    platform: string;
    appVersion: string | null;
    lastSeenAt: string;
    invalidAt: string | null;
  }[];
}

export function UserDetail() {
  const { id = '' } = useParams();
  const { can } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['user', id], queryFn: () => api<Detail>(`/users/${id}`) });
  const [email, setEmail] = useState<string | null>(null);
  const [plan, setPlan] = useState('pro');
  const [days, setDays] = useState('7');
  const refresh = () => qc.invalidateQueries({ queryKey: ['user', id] });
  const act = useMutation({ mutationFn: (fn: () => Promise<unknown>) => fn(), onSuccess: refresh });
  const u = q.data;
  if (!u) return <ErrorText error={q.error} />;
  const write = can('users.write');

  return (
    <>
      <PageTitle sub={`User ${u.id}`}>{u.profile?.displayName ?? 'Unnamed learner'}</PageTitle>
      <ErrorText error={act.error} />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Account" className="xl:col-span-1">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
            <dt className="text-ink-soft">Email</dt>
            <dd className="font-mono text-xs">{email ?? u.email}</dd>
            <dt className="text-ink-soft">Status</dt>
            <dd>
              <Badge tone={statusTone(u.status)}>{u.status}</Badge>
            </dd>
            <dt className="text-ink-soft">Level</dt>
            <dd>
              {u.profile?.level ?? '–'} {u.profile?.score != null && `(${u.profile.score})`}
            </dd>
            <dt className="text-ink-soft">Goal</dt>
            <dd>{u.profile?.goal ?? '–'}</dd>
            <dt className="text-ink-soft">Native language</dt>
            <dd>{u.profile?.nativeLanguage ?? '–'}</dd>
            <dt className="text-ink-soft">Time zone</dt>
            <dd>{u.profile?.timezone ?? '–'}</dd>
            <dt className="text-ink-soft">Signed up</dt>
            <dd>{fmtDate(u.createdAt)}</dd>
          </dl>
          <div className="mt-4 flex flex-wrap gap-2">
            {can('users.pii.read') && !email && (
              <ReasonButton
                label="Reveal email"
                confirm="Why do you need the email?"
                onSubmit={async (reason) =>
                  setEmail((await post<{ email: string }>(`/users/${id}/reveal`, { reason })).email)
                }
              />
            )}
            {write && (
              <ReasonButton
                label="Log out everywhere"
                confirm="Why log this learner out?"
                onSubmit={(reason) =>
                  act.mutateAsync(() => post(`/users/${id}/revoke-sessions`, { reason }))
                }
              />
            )}
            {write && u.status !== 'pending_deletion' && (
              <ReasonButton
                label={u.status === 'disabled' ? 'Unblock' : 'Block'}
                variant={u.status === 'disabled' ? 'secondary' : 'danger'}
                confirm={u.status === 'disabled' ? 'Why unblock?' : 'Why block this account?'}
                onSubmit={(reason) =>
                  act.mutateAsync(() =>
                    post(`/users/${id}/${u.status === 'disabled' ? 'unblock' : 'block'}`, {
                      reason,
                    }),
                  )
                }
              />
            )}
          </div>
        </Card>

        <Card title="Plan" className="xl:col-span-2">
          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            <Badge tone="brand">{u.entitlement.plan}</Badge>
            <Badge tone={statusTone(u.entitlement.status)}>{u.entitlement.status}</Badge>
            {u.entitlement.expiresAt && (
              <span className="text-ink-soft">until {fmtDate(u.entitlement.expiresAt)}</span>
            )}
            <span className="text-ink-soft">
              Today: {u.entitlement.usage.talkMinutesToday} of{' '}
              {u.entitlement.usage.dailyTalkMinutes} min
            </span>
          </div>
          <Table
            head={['Store', 'Product', 'Plan', 'Status', 'Ends', 'Renews']}
            empty={u.subscriptions.length === 0}
          >
            {u.subscriptions.map((s) => (
              <tr key={s.id}>
                <Td>
                  {s.store} {s.environment === 'SANDBOX' && <Badge tone="warn">sandbox</Badge>}
                </Td>
                <Td className="font-mono text-xs">{s.productId}</Td>
                <Td>{s.plan}</Td>
                <Td>
                  <Badge tone={statusTone(s.status)}>{s.status}</Badge>
                </Td>
                <Td>{fmtDate(s.expiresAt)}</Td>
                <Td>{s.willRenew ? 'yes' : 'no'}</Td>
              </tr>
            ))}
          </Table>
          <h3 className="mb-2 mt-6 text-sm font-semibold">Free access grants</h3>
          <Table head={['Plan', 'Reason', 'From', 'Until', '']} empty={u.grants.length === 0}>
            {u.grants.map((g) => (
              <tr key={g.id}>
                <Td>{g.plan}</Td>
                <Td>
                  {g.reason} {g.note && <span className="text-ink-soft">– {g.note}</span>}
                </Td>
                <Td>{fmtDate(g.startsAt)}</Td>
                <Td>{g.revokedAt ? <Badge tone="bad">revoked</Badge> : fmtDate(g.expiresAt)}</Td>
                <Td>
                  {write && !g.revokedAt && new Date(g.expiresAt) > new Date() && (
                    <ReasonButton
                      label="Revoke"
                      variant="danger"
                      confirm="Why revoke this grant?"
                      onSubmit={(reason) =>
                        act.mutateAsync(() =>
                          post(`/users/${id}/grants/${g.id}/revoke`, { reason }),
                        )
                      }
                    />
                  )}
                </Td>
              </tr>
            ))}
          </Table>
          {write && (
            <div className="mt-4 flex flex-wrap items-end gap-3">
              <Field label="Plan">
                <Select value={plan} onChange={(e) => setPlan(e.target.value)}>
                  <option value="pro">Pro</option>
                  <option value="premium">Premium</option>
                </Select>
              </Field>
              <Field label="Days">
                <Input
                  type="number"
                  min={1}
                  max={366}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                  className="w-24"
                />
              </Field>
              <ReasonButton
                label="Grant free days"
                confirm="Why grant free access?"
                onSubmit={(reason) =>
                  act.mutateAsync(() =>
                    post(`/users/${id}/grants`, { plan, days: Number(days), reason }),
                  )
                }
              />
            </div>
          )}
        </Card>

        <Card title="Recent sessions" className="xl:col-span-2">
          <Table head={['Scenario', 'Status', 'Length', 'When']} empty={u.sessions.length === 0}>
            {u.sessions.map((s) => (
              <tr key={s.id}>
                <Td>{s.scenarioId}</Td>
                <Td>
                  <Badge tone={statusTone(s.status === 'completed' ? 'done' : s.status)}>
                    {s.status}
                  </Badge>
                </Td>
                <Td>{s.durationSeconds ? `${Math.round(s.durationSeconds / 60)} min` : '–'}</Td>
                <Td>{fmtDate(s.createdAt)}</Td>
              </tr>
            ))}
          </Table>
        </Card>

        <Card title="Devices">
          <ul className="space-y-2 text-sm">
            {u.devices.length === 0 && <li className="text-ink-soft">No push devices.</li>}
            {u.devices.map((d) => (
              <li key={d.id} className="flex justify-between">
                <span>
                  {d.platform} {d.appVersion}
                </span>
                {d.invalidAt ? (
                  <Badge tone="bad">dead token</Badge>
                ) : (
                  <span className="text-ink-soft">{fmtDate(d.lastSeenAt)}</span>
                )}
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Messages (last 30)" className="xl:col-span-3">
          <Table
            head={['Message', 'Category', 'Result', 'Opened', 'When']}
            empty={u.notifications.length === 0}
          >
            {u.notifications.map((n) => (
              <tr key={n.id}>
                <Td>{n.title}</Td>
                <Td>{n.category}</Td>
                <Td>
                  {n.status === 'sent' ? (
                    n.pushed ? (
                      <Badge tone="good">pushed</Badge>
                    ) : (
                      <Badge>inbox only</Badge>
                    )
                  ) : (
                    <Badge tone="warn">{n.suppressedReason ?? n.status}</Badge>
                  )}
                </Td>
                <Td>{n.openedAt ? fmtDate(n.openedAt) : '–'}</Td>
                <Td>{fmtDate(n.createdAt)}</Td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
      <div className="mt-6">
        <Button variant="ghost" onClick={() => void refresh()}>
          Refresh
        </Button>
      </div>
    </>
  );
}
