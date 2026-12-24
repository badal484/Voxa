import { OFFER_TYPES, SUBSCRIPTION_STATES, type OfferBody } from '@voxa/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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
  Select,
  statusTone,
  Table,
  Td,
} from '../ui';

interface Offer extends Omit<OfferBody, 'startsAt' | 'endsAt'> {
  id: string;
  status: string;
  startsAt: string;
  endsAt: string;
  redemptionCount: number;
  createdByAdminId: string;
}

const toLocal = (iso: string) => iso.slice(0, 16);
const blank = (): OfferBody => ({
  key: '',
  type: 'trial_save',
  title: '',
  label: '',
  storeMapping: { offeringId: '' },
  rules: { subscriptionStates: ['trial_expired'], maxRedemptionsPerUser: 1, cooldownDays: 90 },
  discountPercent: 30,
  startsAt: new Date().toISOString(),
  endsAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
  userValidityHours: 48,
  maxRedemptions: null,
  priority: 0,
});

export function Offers() {
  const { can, me } = useAuth();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['offers'],
    queryFn: () => api<{ items: Offer[] }>('/offers'),
  });
  const [editing, setEditing] = useState<{ id: string | null; form: OfferBody } | null>(null);
  const done = () => qc.invalidateQueries({ queryKey: ['offers'] });
  const save = useMutation({
    mutationFn: (e: { id: string | null; form: OfferBody }) => {
      const body = {
        ...e.form,
        storeMapping: Object.fromEntries(
          Object.entries(e.form.storeMapping).filter(([, v]) => v !== '' && v !== undefined),
        ),
      };
      return e.id ? put(`/offers/${e.id}`, body) : post('/offers', body);
    },
    onSuccess: async () => {
      setEditing(null);
      await done();
    },
  });
  const act = useMutation({
    mutationFn: ({ id, a }: { id: string; a: string }) => post(`/offers/${id}/${a}`),
    onSuccess: done,
  });

  const f = editing?.form;
  const set = (patch: Partial<OfferBody>) =>
    editing && setEditing({ ...editing, form: { ...editing.form, ...patch } });

  return (
    <>
      <PageTitle sub="Prices always come from the stores. One offer at a time per learner; the highest priority wins. Over 50% off needs a second approver.">
        Offers
      </PageTitle>
      {can('offers.write') && !editing && (
        <Button className="mb-4" onClick={() => setEditing({ id: null, form: blank() })}>
          New offer
        </Button>
      )}
      {f && editing && (
        <Card title={editing.id ? 'Edit offer' : 'New offer'} className="mb-6">
          <div className="grid gap-4 md:grid-cols-3">
            <Field label="Key" hint="lowercase_with_underscores">
              <Input value={f.key} onChange={(e) => set({ key: e.target.value })} />
            </Field>
            <Field label="Type">
              <Select
                value={f.type}
                onChange={(e) => set({ type: e.target.value as OfferBody['type'] })}
              >
                {OFFER_TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
            <Field label="Discount %" hint="For the approval rule and reports">
              <Input
                type="number"
                min={0}
                max={100}
                value={f.discountPercent}
                onChange={(e) => set({ discountPercent: Number(e.target.value) })}
              />
            </Field>
            <Field label="Title (in the app)">
              <Input value={f.title} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            <Field label="Label" hint="e.g. 40% off your first year">
              <Input value={f.label} onChange={(e) => set({ label: e.target.value })} />
            </Field>
            <Field label="Priority">
              <Input
                type="number"
                min={0}
                max={100}
                value={f.priority}
                onChange={(e) => set({ priority: Number(e.target.value) })}
              />
            </Field>
            {f.type === 'grant' ? (
              <>
                <Field label="Grant plan">
                  <Select
                    value={f.storeMapping.grantPlan ?? 'pro'}
                    onChange={(e) =>
                      set({
                        storeMapping: {
                          grantPlan: e.target.value as 'pro' | 'premium',
                          grantDays: f.storeMapping.grantDays ?? 14,
                        },
                      })
                    }
                  >
                    <option value="pro">Pro</option>
                    <option value="premium">Premium</option>
                  </Select>
                </Field>
                <Field label="Grant days">
                  <Input
                    type="number"
                    min={1}
                    max={366}
                    value={f.storeMapping.grantDays ?? 14}
                    onChange={(e) =>
                      set({
                        storeMapping: {
                          ...f.storeMapping,
                          grantPlan: f.storeMapping.grantPlan ?? 'pro',
                          grantDays: Number(e.target.value),
                        },
                      })
                    }
                  />
                </Field>
              </>
            ) : (
              <>
                <Field label="RevenueCat offering id">
                  <Input
                    value={f.storeMapping.offeringId ?? ''}
                    onChange={(e) =>
                      set({ storeMapping: { ...f.storeMapping, offeringId: e.target.value } })
                    }
                  />
                </Field>
                <Field label="Apple promotional offer id" hint="Optional, for existing subscribers">
                  <Input
                    value={f.storeMapping.appleOfferId ?? ''}
                    onChange={(e) =>
                      set({ storeMapping: { ...f.storeMapping, appleOfferId: e.target.value } })
                    }
                  />
                </Field>
                <Field label="Google offer id" hint="Optional">
                  <Input
                    value={f.storeMapping.googleOfferId ?? ''}
                    onChange={(e) =>
                      set({ storeMapping: { ...f.storeMapping, googleOfferId: e.target.value } })
                    }
                  />
                </Field>
              </>
            )}
            <Field label="Starts">
              <Input
                type="datetime-local"
                value={toLocal(f.startsAt)}
                onChange={(e) => set({ startsAt: new Date(e.target.value).toISOString() })}
              />
            </Field>
            <Field label="Ends">
              <Input
                type="datetime-local"
                value={toLocal(f.endsAt)}
                onChange={(e) => set({ endsAt: new Date(e.target.value).toISOString() })}
              />
            </Field>
            <Field label="Hours per learner" hint="Honest countdown once shown">
              <Input
                type="number"
                min={1}
                value={f.userValidityHours ?? ''}
                onChange={(e) =>
                  set({ userValidityHours: e.target.value ? Number(e.target.value) : null })
                }
              />
            </Field>
            <Field label="Who qualifies">
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                {SUBSCRIPTION_STATES.map((s) => (
                  <label key={s} className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={f.rules.subscriptionStates?.includes(s) ?? false}
                      onChange={(e) => {
                        const cur = f.rules.subscriptionStates ?? [];
                        const next = e.target.checked ? [...cur, s] : cur.filter((x) => x !== s);
                        set({
                          rules: { ...f.rules, subscriptionStates: next.length ? next : undefined },
                        });
                      }}
                    />
                    {s.replace('_', ' ')}
                  </label>
                ))}
              </div>
            </Field>
            <Field label="Days since expiry (min)">
              <Input
                type="number"
                min={0}
                value={f.rules.minDaysSinceExpired ?? ''}
                onChange={(e) =>
                  set({
                    rules: {
                      ...f.rules,
                      minDaysSinceExpired: e.target.value ? Number(e.target.value) : undefined,
                    },
                  })
                }
              />
            </Field>
            <Field label="Total redemptions cap">
              <Input
                type="number"
                min={1}
                value={f.maxRedemptions ?? ''}
                onChange={(e) =>
                  set({ maxRedemptions: e.target.value ? Number(e.target.value) : null })
                }
              />
            </Field>
          </div>
          <ErrorText error={save.error} />
          <div className="mt-4 flex gap-2">
            <Button disabled={save.isPending} onClick={() => save.mutate(editing)}>
              Save as draft
            </Button>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Cancel
            </Button>
          </div>
        </Card>
      )}
      <Card>
        <ErrorText error={list.error ?? act.error} />
        <Table
          head={['Offer', 'Type', 'Discount', 'Status', 'Window', 'Redeemed', '']}
          empty={list.data?.items.length === 0}
        >
          {list.data?.items.map((o) => (
            <tr key={o.id}>
              <Td>
                <div className="font-medium">{o.title}</div>
                <div className="font-mono text-xs text-ink-soft">{o.key}</div>
              </Td>
              <Td>{o.type}</Td>
              <Td>{o.discountPercent}%</Td>
              <Td>
                <Badge tone={statusTone(o.status)}>{o.status.replace('_', ' ')}</Badge>
              </Td>
              <Td className="text-xs">
                {fmtDate(o.startsAt)} → {fmtDate(o.endsAt)}
              </Td>
              <Td>
                {o.redemptionCount}
                {o.maxRedemptions ? ` / ${o.maxRedemptions}` : ''}
              </Td>
              <Td>
                <div className="flex flex-wrap gap-1.5">
                  {can('offers.write') &&
                    ['draft', 'paused', 'pending_approval'].includes(o.status) && (
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setEditing({
                            id: o.id,
                            form: {
                              ...blank(),
                              ...o,
                              storeMapping: o.storeMapping,
                              rules: o.rules,
                            } as OfferBody,
                          })
                        }
                      >
                        Edit
                      </Button>
                    )}
                  {can('offers.write') && ['draft', 'paused'].includes(o.status) && (
                    <Button
                      variant="secondary"
                      onClick={() => act.mutate({ id: o.id, a: 'submit' })}
                    >
                      {o.status === 'paused' ? 'Resume' : 'Submit'}
                    </Button>
                  )}
                  {can('offers.approve') &&
                    o.status === 'pending_approval' &&
                    o.createdByAdminId !== me?.id && (
                      <Button onClick={() => act.mutate({ id: o.id, a: 'approve' })}>
                        Approve
                      </Button>
                    )}
                  {can('offers.write') && o.status === 'active' && (
                    <Button
                      variant="secondary"
                      onClick={() => act.mutate({ id: o.id, a: 'pause' })}
                    >
                      Pause
                    </Button>
                  )}
                  {can('offers.write') && o.status !== 'ended' && (
                    <Button variant="ghost" onClick={() => act.mutate({ id: o.id, a: 'end' })}>
                      End
                    </Button>
                  )}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
