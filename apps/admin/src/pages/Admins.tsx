import { ADMIN_ROLES, type AdminRole } from '@voxa/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, patch, post } from '../api';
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

interface AdminRow {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  status: string;
  totpEnabled: boolean;
  lastLoginAt: string | null;
}
const ROLES = Object.keys(ADMIN_ROLES) as AdminRole[];

export function Admins() {
  const { me } = useAuth();
  const qc = useQueryClient();
  const list = useQuery({
    queryKey: ['admins'],
    queryFn: () => api<{ items: AdminRow[] }>('/admins'),
  });
  const [form, setForm] = useState({ email: '', name: '', role: 'support' as AdminRole });
  const done = () => qc.invalidateQueries({ queryKey: ['admins'] });
  const create = useMutation({
    mutationFn: () => post('/admins', form),
    onSuccess: async () => {
      setForm({ email: '', name: '', role: 'support' });
      await done();
    },
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: object }) => patch(`/admins/${id}`, body),
    onSuccess: done,
  });

  return (
    <>
      <PageTitle sub="Everyone signs in with an emailed code and an authenticator app.">
        Admins
      </PageTitle>
      <Card title="Invite" className="mb-6">
        <div className="grid gap-4 md:grid-cols-4">
          <Field label="Email">
            <Input
              type="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <Field label="Name">
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Role">
            <Select
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value as AdminRole })}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.replace('_', ' ')}
                </option>
              ))}
            </Select>
          </Field>
          <div className="flex items-end">
            <Button
              disabled={create.isPending || !form.email || !form.name}
              onClick={() => create.mutate()}
            >
              Add admin
            </Button>
          </div>
        </div>
        <ErrorText error={create.error} />
      </Card>
      <Card>
        <ErrorText error={list.error ?? update.error} />
        <Table head={['Admin', 'Role', 'Status', '2FA', 'Last sign-in', '']}>
          {list.data?.items.map((a) => (
            <tr key={a.id}>
              <Td>
                <div className="font-medium">{a.name}</div>
                <div className="text-xs text-ink-soft">{a.email}</div>
              </Td>
              <Td>
                <Select
                  aria-label={`Role for ${a.name}`}
                  value={a.role}
                  disabled={a.id === me?.id}
                  onChange={(e) => update.mutate({ id: a.id, body: { role: e.target.value } })}
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>
                      {r.replace('_', ' ')}
                    </option>
                  ))}
                </Select>
              </Td>
              <Td>
                <Badge tone={statusTone(a.status)}>{a.status}</Badge>
              </Td>
              <Td>
                {a.totpEnabled ? (
                  <Badge tone="good">on</Badge>
                ) : (
                  <Badge tone="warn">not set up</Badge>
                )}
              </Td>
              <Td>{fmtDate(a.lastLoginAt)}</Td>
              <Td>
                {a.id !== me?.id && (
                  <div className="flex gap-1.5">
                    <Button
                      variant="ghost"
                      onClick={() =>
                        update.mutate({
                          id: a.id,
                          body: { status: a.status === 'active' ? 'disabled' : 'active' },
                        })
                      }
                    >
                      {a.status === 'active' ? 'Disable' : 'Enable'}
                    </Button>
                    {a.totpEnabled && (
                      <Button
                        variant="ghost"
                        onClick={() => update.mutate({ id: a.id, body: { resetTotp: true } })}
                      >
                        Reset 2FA
                      </Button>
                    )}
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
