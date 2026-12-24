import { DEEP_LINKS, type CampaignBody, type SegmentRules } from '@voxa/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, post, put } from '../api';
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
  TextArea,
} from '../ui';

interface Campaign extends CampaignBody {
  id: string;
  status: string;
  audienceSize: number | null;
  createdByAdminId: string;
  approvedByAdminId: string | null;
  testSentAt: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
}
interface Stats {
  status: string;
  audienceSize: number | null;
  total: number;
  sent: number;
  pushed: number;
  suppressed: number;
  opened: number;
}

export function Campaigns() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['campaigns'],
    queryFn: () => api<{ items: Campaign[] }>('/campaigns'),
  });
  return (
    <>
      <PageTitle sub="Messages to many learners. Consent, quiet hours and daily caps always apply.">
        Campaigns
      </PageTitle>
      <div className="mb-4 flex flex-wrap items-start gap-3">
        {can('campaigns.write') && (
          <Link to="/campaigns/new">
            <Button>New campaign</Button>
          </Link>
        )}
        {can('campaigns.send') && (
          <ReasonButton
            label="Emergency stop"
            variant="danger"
            confirm="Stop every campaign that is sending or approved. Why?"
            onSubmit={async (reason) => {
              await post('/campaigns/emergency-stop', { reason });
              await qc.invalidateQueries({ queryKey: ['campaigns'] });
            }}
          />
        )}
      </div>
      <Card>
        <ErrorText error={list.error} />
        <Table
          head={['Name', 'Category', 'Status', 'Audience', 'Created']}
          empty={list.data?.items.length === 0}
        >
          {list.data?.items.map((c) => (
            <tr key={c.id} className="hover:bg-canvas">
              <Td>
                <Link className="font-medium text-brand hover:underline" to={`/campaigns/${c.id}`}>
                  {c.name}
                </Link>
              </Td>
              <Td>{c.category}</Td>
              <Td>
                <Badge tone={statusTone(c.status)}>{c.status.replace('_', ' ')}</Badge>
              </Td>
              <Td>{c.audienceSize?.toLocaleString() ?? '–'}</Td>
              <Td>{fmtDate(c.createdAt)}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}

const csv = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

const EMPTY: CampaignBody = {
  name: '',
  category: 'product',
  segment: {},
  title: '',
  body: '',
  deepLink: DEEP_LINKS.today,
};

export function CampaignEditor() {
  const { id } = useParams();
  const isNew = !id || id === 'new';
  const existing = useQuery({
    queryKey: ['campaign', id],
    queryFn: () => api<Campaign>(`/campaigns/${id}`),
    enabled: !isNew,
  });
  if (isNew) return <CampaignForm key="new" initial={EMPTY} />;
  if (!existing.data) return <ErrorText error={existing.error} />;
  const { name, category, segment, title, body, deepLink } = existing.data;
  return (
    <CampaignForm
      key={existing.data.id}
      id={existing.data.id}
      initial={{ name, category, segment, title, body, deepLink }}
    />
  );
}

function CampaignForm({ id, initial }: { id?: string; initial: CampaignBody }) {
  const isNew = !id;
  const { can, me } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const existing = useQuery({
    queryKey: ['campaign', id],
    queryFn: () => api<Campaign>(`/campaigns/${id}`),
    enabled: !isNew,
  });
  const stats = useQuery({
    queryKey: ['campaign-stats', id],
    queryFn: () => api<Stats>(`/campaigns/${id}/stats`),
    enabled:
      !isNew && ['sending', 'paused', 'done', 'cancelled'].includes(existing.data?.status ?? ''),
    refetchInterval: existing.data?.status === 'sending' ? 3000 : false,
  });
  const [form, setForm] = useState<CampaignBody>(initial);
  const [count, setCount] = useState<number | null>(null);

  // Live audience size while the segment is edited.
  const segmentKey = JSON.stringify(form.segment);
  useEffect(() => {
    const t = setTimeout(() => {
      post<{ audienceSize: number }>('/segments/preview-count', form.segment)
        .then((r) => setCount(r.audienceSize))
        .catch(() => setCount(null));
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segmentKey]);

  const refresh = async (c?: Campaign) => {
    await qc.invalidateQueries({ queryKey: ['campaigns'] });
    if (c) qc.setQueryData(['campaign', c.id], c);
    await qc.invalidateQueries({ queryKey: ['campaign', id] });
  };
  const save = useMutation({
    mutationFn: () =>
      isNew ? post<Campaign>('/campaigns', form) : put<Campaign>(`/campaigns/${id}`, form),
    onSuccess: async (c) => {
      await refresh(c);
      if (isNew) await nav(`/campaigns/${c.id}`, { replace: true });
    },
  });
  const action = useMutation({
    mutationFn: (path: string) => post<Campaign>(`/campaigns/${id}/${path}`),
    onSuccess: (c) => refresh(c && 'id' in c ? c : undefined),
  });

  const seg = form.segment;
  const setSeg = (patch: Partial<SegmentRules>) => {
    const next = { ...seg, ...patch } as Record<string, unknown>;
    for (const k of Object.keys(next))
      if (next[k] === undefined || (Array.isArray(next[k]) && (next[k] as unknown[]).length === 0))
        delete next[k];
    setForm({ ...form, segment: next as SegmentRules });
  };
  const c = existing.data;
  const status = c?.status ?? 'draft';
  const editable = isNew || ['draft', 'pending_approval', 'approved'].includes(status);
  const preview = (s: string) => s.replace(/\{\{\s*name\s*\}\}/g, 'Priya');

  return (
    <>
      <PageTitle
        sub={c ? `Created ${fmtDate(c.createdAt)}` : 'Saved as a draft. Test it, then submit it.'}
      >
        {isNew ? 'New campaign' : form.name}
      </PageTitle>
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Message" className="xl:col-span-2">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Internal name">
              <Input
                value={form.name}
                disabled={!editable}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
            <Field label="Category" hint="Product and offers need marketing consent.">
              <Select
                value={form.category}
                disabled={!editable}
                onChange={(e) =>
                  setForm({ ...form, category: e.target.value as CampaignBody['category'] })
                }
              >
                {['product', 'offers', 'progress', 'coach', 'reminders'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            </Field>
            <Field label="Title" hint="Variables: {{name}}">
              <Input
                value={form.title}
                disabled={!editable}
                maxLength={120}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
              />
            </Field>
            <Field label="Opens">
              <Select
                value={form.deepLink ?? ''}
                disabled={!editable}
                onChange={(e) => setForm({ ...form, deepLink: e.target.value || null })}
              >
                <option value="">Just the app</option>
                {Object.entries(DEEP_LINKS).map(([k, v]) => (
                  <option key={k} value={v}>
                    {k}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="md:col-span-2">
              <Field label="Body">
                <TextArea
                  value={form.body}
                  disabled={!editable}
                  maxLength={400}
                  onChange={(e) => setForm({ ...form, body: e.target.value })}
                />
              </Field>
            </div>
          </div>
          <div className="mt-5 rounded-2xl bg-ink p-4 text-white" aria-label="Lock screen preview">
            <div className="text-xs text-white/60">VOXA · now</div>
            <div className="mt-1 font-semibold">{preview(form.title) || 'Title'}</div>
            <div className="text-sm text-white/85">{preview(form.body) || 'Body'}</div>
          </div>
        </Card>

        <Card title="Audience">
          <div className="space-y-4">
            <Field label="Plans">
              <div className="flex gap-3 text-sm">
                {(['free', 'pro', 'premium'] as const).map((p) => (
                  <label key={p} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      disabled={!editable}
                      checked={seg.plans?.includes(p) ?? false}
                      onChange={(e) =>
                        setSeg({
                          plans: e.target.checked
                            ? [...(seg.plans ?? []), p]
                            : seg.plans?.filter((x) => x !== p),
                        })
                      }
                    />
                    {p}
                  </label>
                ))}
              </div>
            </Field>
            <Field label="Goals" hint="Comma separated, e.g. job_interview, travel">
              <Input
                disabled={!editable}
                defaultValue={seg.goals?.join(', ') ?? ''}
                onBlur={(e) => setSeg({ goals: csv(e.target.value) })}
              />
            </Field>
            <Field label="Native languages" hint="Codes, e.g. hi, es, pt">
              <Input
                disabled={!editable}
                defaultValue={seg.nativeLanguages?.join(', ') ?? ''}
                onBlur={(e) => setSeg({ nativeLanguages: csv(e.target.value) })}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Inactive ≥ days">
                <Input
                  type="number"
                  min={0}
                  disabled={!editable}
                  value={seg.minDaysInactive ?? ''}
                  onChange={(e) =>
                    setSeg({ minDaysInactive: e.target.value ? Number(e.target.value) : undefined })
                  }
                />
              </Field>
              <Field label="Active within days">
                <Input
                  type="number"
                  min={0}
                  disabled={!editable}
                  value={seg.maxDaysInactive ?? ''}
                  onChange={(e) =>
                    setSeg({ maxDaysInactive: e.target.value ? Number(e.target.value) : undefined })
                  }
                />
              </Field>
            </div>
            <Field label="Skip anyone messaged by a campaign in the last … days">
              <Input
                type="number"
                min={1}
                max={60}
                disabled={!editable}
                value={seg.excludeCampaignWithinDays ?? ''}
                onChange={(e) =>
                  setSeg({
                    excludeCampaignWithinDays: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
              />
            </Field>
            <div className="rounded-xl bg-brand-soft p-3 text-sm">
              <span className="text-2xl font-bold text-brand tabular-nums">
                {count?.toLocaleString() ?? '…'}
              </span>{' '}
              learners match now
              {count !== null && count > 1000 && (
                <p className="mt-1 text-xs text-warn">Over 1,000: a second person must approve.</p>
              )}
            </div>
          </div>
        </Card>
      </div>

      <Card title="Steps" className="mt-6">
        <ErrorText error={save.error ?? action.error} />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {c && <Badge tone={statusTone(status)}>{status.replace('_', ' ')}</Badge>}
          {editable && can('campaigns.write') && (
            <Button disabled={save.isPending} onClick={() => save.mutate()}>
              {isNew ? 'Save draft' : 'Save (back to draft)'}
            </Button>
          )}
          {c && status === 'draft' && can('campaigns.write') && (
            <>
              <Button variant="secondary" onClick={() => action.mutate('test-send')}>
                Send test to my app {c.testSentAt && '✓'}
              </Button>
              <Button
                variant="secondary"
                disabled={!c.testSentAt}
                onClick={() => action.mutate('submit')}
              >
                Submit
              </Button>
            </>
          )}
          {c && status === 'pending_approval' && can('campaigns.approve') && (
            <Button
              disabled={c.createdByAdminId === me?.id}
              title={c.createdByAdminId === me?.id ? 'Someone else must approve' : undefined}
              onClick={() => action.mutate('approve')}
            >
              Approve
            </Button>
          )}
          {c && ['approved', 'paused'].includes(status) && can('campaigns.send') && (
            <Button onClick={() => action.mutate('send')}>
              {status === 'paused'
                ? 'Resume sending'
                : `Send to ${c.audienceSize?.toLocaleString()} learners`}
            </Button>
          )}
          {c && status === 'sending' && can('campaigns.send') && (
            <Button variant="secondary" onClick={() => action.mutate('pause')}>
              Pause
            </Button>
          )}
          {c && !['done', 'cancelled'].includes(status) && can('campaigns.send') && (
            <Button variant="danger" onClick={() => action.mutate('cancel')}>
              Cancel campaign
            </Button>
          )}
        </div>
        {stats.data && (
          <div className="mt-5 grid grid-cols-2 gap-3 text-sm md:grid-cols-5">
            {(['total', 'sent', 'pushed', 'suppressed', 'opened'] as const).map((k) => (
              <div key={k} className="rounded-xl bg-canvas p-3">
                <div className="text-xs uppercase text-ink-soft">{k}</div>
                <div className="text-xl font-bold tabular-nums">{stats.data[k]}</div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </>
  );
}
