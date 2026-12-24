import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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
  Select,
  Table,
  Td,
} from '../ui';

interface Code {
  id: string;
  code: string;
  plan: string;
  days: number;
  maxRedemptions: number | null;
  redemptionCount: number;
  expiresAt: string | null;
  partner: string | null;
  active: boolean;
}

export function PromoCodes() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['promo'],
    queryFn: () => api<{ items: Code[] }>('/promo-codes'),
  });
  const [mode, setMode] = useState<'named' | 'batch'>('named');
  const [form, setForm] = useState({
    code: '',
    count: '50',
    prefix: '',
    plan: 'pro',
    days: '30',
    maxRedemptions: '',
    partner: '',
  });
  const [created, setCreated] = useState<string[]>([]);
  const create = useMutation({
    mutationFn: () =>
      post<{ codes: string[] }>('/promo-codes', {
        ...(mode === 'named'
          ? {
              code: form.code.toUpperCase(),
              maxRedemptions: form.maxRedemptions ? Number(form.maxRedemptions) : null,
            }
          : { count: Number(form.count), prefix: form.prefix.toUpperCase() }),
        plan: form.plan,
        days: Number(form.days),
        ...(form.partner ? { partner: form.partner } : {}),
      }),
    onSuccess: async (r) => {
      setCreated(r.codes);
      await qc.invalidateQueries({ queryKey: ['promo'] });
    },
  });
  const off = useMutation({
    mutationFn: (id: string) => post(`/promo-codes/${id}/deactivate`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['promo'] }),
  });

  return (
    <>
      <PageTitle sub="Free access for schools, partners and goodwill. Learners redeem them in Profile → Redeem a code.">
        Promo codes
      </PageTitle>
      {can('promo.write') && (
        <Card title="Create" className="mb-6">
          <div className="mb-4 flex gap-2">
            <Button
              variant={mode === 'named' ? 'primary' : 'secondary'}
              onClick={() => setMode('named')}
            >
              One named code
            </Button>
            <Button
              variant={mode === 'batch' ? 'primary' : 'secondary'}
              onClick={() => setMode('batch')}
            >
              Batch of single-use codes
            </Button>
          </div>
          <div className="grid gap-4 md:grid-cols-4">
            {mode === 'named' ? (
              <>
                <Field label="Code">
                  <Input
                    value={form.code}
                    onChange={(e) => setForm({ ...form, code: e.target.value })}
                    placeholder="TEACHER25"
                  />
                </Field>
                <Field label="Max uses" hint="Empty = unlimited">
                  <Input
                    type="number"
                    min={1}
                    value={form.maxRedemptions}
                    onChange={(e) => setForm({ ...form, maxRedemptions: e.target.value })}
                  />
                </Field>
              </>
            ) : (
              <>
                <Field label="How many">
                  <Input
                    type="number"
                    min={1}
                    max={5000}
                    value={form.count}
                    onChange={(e) => setForm({ ...form, count: e.target.value })}
                  />
                </Field>
                <Field label="Prefix">
                  <Input
                    value={form.prefix}
                    maxLength={10}
                    onChange={(e) => setForm({ ...form, prefix: e.target.value })}
                    placeholder="UNI"
                  />
                </Field>
              </>
            )}
            <Field label="Plan">
              <Select
                value={form.plan}
                onChange={(e) => setForm({ ...form, plan: e.target.value })}
              >
                <option value="pro">Pro</option>
                <option value="premium">Premium</option>
              </Select>
            </Field>
            <Field label="Days of access">
              <Input
                type="number"
                min={1}
                max={366}
                value={form.days}
                onChange={(e) => setForm({ ...form, days: e.target.value })}
              />
            </Field>
            <Field label="Partner">
              <Input
                value={form.partner}
                onChange={(e) => setForm({ ...form, partner: e.target.value })}
              />
            </Field>
          </div>
          <ErrorText error={create.error} />
          <Button className="mt-4" disabled={create.isPending} onClick={() => create.mutate()}>
            Create
          </Button>
          {created.length > 0 && (
            <div className="mt-4">
              <p className="mb-1 text-sm font-medium">Created {created.length}:</p>
              <textarea
                readOnly
                aria-label="Created codes"
                className="h-32 w-full rounded-lg border border-line bg-canvas p-2 font-mono text-xs"
                value={created.join('\n')}
              />
            </div>
          )}
        </Card>
      )}
      <Card>
        <ErrorText error={list.error} />
        <Table
          head={['Code', 'Access', 'Used', 'Partner', 'Expires', '']}
          empty={list.data?.items.length === 0}
        >
          {list.data?.items.map((c) => (
            <tr key={c.id}>
              <Td className="font-mono">{c.code}</Td>
              <Td>
                {c.plan}, {c.days} days
              </Td>
              <Td>
                {c.redemptionCount}
                {c.maxRedemptions ? ` / ${c.maxRedemptions}` : ''}
              </Td>
              <Td>{c.partner ?? '–'}</Td>
              <Td>{fmtDate(c.expiresAt)}</Td>
              <Td>
                {c.active ? (
                  can('promo.write') && (
                    <Button variant="ghost" onClick={() => off.mutate(c.id)}>
                      Deactivate
                    </Button>
                  )
                ) : (
                  <Badge>inactive</Badge>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
