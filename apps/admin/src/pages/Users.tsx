import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api';
import { Badge, Card, ErrorText, fmtDate, Input, PageTitle, statusTone, Table, Td } from '../ui';

interface UserRow {
  id: string;
  email: string;
  status: string;
  createdAt: string;
  lastSeenAt: string | null;
  displayName: string | null;
  level: string | null;
}

export function Users() {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const list = useQuery({
    queryKey: ['users', search],
    queryFn: () =>
      api<{ items: UserRow[] }>(
        `/users?${new URLSearchParams(search ? { q: search } : {}).toString()}`,
      ),
  });
  return (
    <>
      <PageTitle sub="Search by full email, user id, or the start of an email or name. Emails are masked.">
        Users
      </PageTitle>
      <Card>
        <form
          className="mb-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(q.trim());
          }}
        >
          <Input
            aria-label="Search users"
            placeholder="priya@example.com, user id, or name"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </form>
        <ErrorText error={list.error} />
        <Table
          head={['Learner', 'Email', 'Level', 'Status', 'Signed up', 'Last seen']}
          empty={list.data?.items.length === 0}
        >
          {list.data?.items.map((u) => (
            <tr key={u.id} className="hover:bg-canvas">
              <Td>
                <Link className="font-medium text-brand hover:underline" to={`/users/${u.id}`}>
                  {u.displayName ?? 'Unnamed'}
                </Link>
              </Td>
              <Td className="font-mono text-xs">{u.email}</Td>
              <Td>{u.level ?? '–'}</Td>
              <Td>
                <Badge tone={statusTone(u.status)}>{u.status}</Badge>
              </Td>
              <Td>{fmtDate(u.createdAt)}</Td>
              <Td>{fmtDate(u.lastSeenAt)}</Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
