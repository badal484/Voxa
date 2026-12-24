import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { Card, ErrorText, fmtDate, Input, PageTitle, Table, Td } from '../ui';

interface Entry {
  id: string;
  adminName: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  reason: string | null;
  ip: string | null;
  after: unknown;
  createdAt: string;
}

export function AuditLog() {
  const [action, setAction] = useState('');
  const [target, setTarget] = useState('');
  const params = new URLSearchParams({
    limit: '100',
    ...(action ? { action } : {}),
    ...(target ? { targetId: target } : {}),
  });
  const q = useQuery({
    queryKey: ['audit', action, target],
    queryFn: () => api<{ items: Entry[] }>(`/audit-log?${params.toString()}`),
  });
  return (
    <>
      <PageTitle sub="Every admin action. Entries can't be edited or deleted, by anyone.">
        Audit log
      </PageTitle>
      <Card>
        <div className="mb-4 grid gap-3 md:grid-cols-2">
          <Input
            aria-label="Filter by action"
            placeholder="Action starts with, e.g. user. or campaign.send"
            value={action}
            onChange={(e) => setAction(e.target.value)}
          />
          <Input
            aria-label="Filter by target id"
            placeholder="Target id (user, campaign, offer…)"
            value={target}
            onChange={(e) => setTarget(e.target.value.trim())}
          />
        </div>
        <ErrorText error={q.error} />
        <Table
          head={['When', 'Who', 'Action', 'Target', 'Reason', 'IP']}
          empty={q.data?.items.length === 0}
        >
          {q.data?.items.map((e) => (
            <tr key={e.id}>
              <Td className="whitespace-nowrap">{fmtDate(e.createdAt)}</Td>
              <Td>{e.adminName ?? 'system'}</Td>
              <Td className="font-mono text-xs">{e.action}</Td>
              <Td className="font-mono text-xs">
                {e.targetType ? `${e.targetType}:${e.targetId ?? ''}` : '–'}
              </Td>
              <Td>{e.reason ?? '–'}</Td>
              <Td className="font-mono text-xs">{e.ip ?? '–'}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
