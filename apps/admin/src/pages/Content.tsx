import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { Badge, Button, Card, ErrorText, PageTitle, Table, Td } from '../ui';

interface ContentData {
  scenarios: {
    id: string;
    title: string;
    level?: string;
    category?: string;
    description?: string;
  }[];
  skills: { id: string; type: string; cefr: string; title: string; prerequisites: string[] }[];
  placementItems: { id: string; kind: string; level: string; prompt: string }[];
}

/** Read-only for now: content lives in code and ships with releases. */
export function Content() {
  const q = useQuery({
    queryKey: ['content'],
    queryFn: () => api<ContentData>('/content'),
    staleTime: Infinity,
  });
  const [tab, setTab] = useState<'scenarios' | 'skills' | 'items'>('scenarios');
  const d = q.data;
  return (
    <>
      <PageTitle sub="Read-only. Editing content in the panel is on the roadmap; today it ships with each release.">
        Content
      </PageTitle>
      <div className="mb-4 flex gap-2">
        {(['scenarios', 'skills', 'items'] as const).map((t) => (
          <Button key={t} variant={tab === t ? 'primary' : 'secondary'} onClick={() => setTab(t)}>
            {t === 'items' ? 'Placement items' : t[0]!.toUpperCase() + t.slice(1)}
            {d && (
              <Badge tone={tab === t ? 'brand' : 'neutral'}>
                {t === 'items' ? d.placementItems.length : d[t].length}
              </Badge>
            )}
          </Button>
        ))}
      </div>
      <Card>
        <ErrorText error={q.error} />
        {d && tab === 'scenarios' && (
          <Table head={['Id', 'Title', 'Level', 'Category']}>
            {d.scenarios.map((s) => (
              <tr key={s.id}>
                <Td className="font-mono text-xs">{s.id}</Td>
                <Td>{s.title}</Td>
                <Td>{s.level ?? '–'}</Td>
                <Td>{s.category ?? '–'}</Td>
              </tr>
            ))}
          </Table>
        )}
        {d && tab === 'skills' && (
          <Table head={['Id', 'Skill', 'Type', 'CEFR', 'Needs']}>
            {d.skills.map((s) => (
              <tr key={s.id}>
                <Td className="font-mono text-xs">{s.id}</Td>
                <Td>{s.title}</Td>
                <Td>{s.type}</Td>
                <Td>{s.cefr}</Td>
                <Td className="font-mono text-xs">{s.prerequisites.join(', ') || '–'}</Td>
              </tr>
            ))}
          </Table>
        )}
        {d && tab === 'items' && (
          <Table head={['Id', 'Kind', 'Level', 'Prompt']}>
            {d.placementItems.map((i) => (
              <tr key={i.id}>
                <Td className="font-mono text-xs">{i.id}</Td>
                <Td>{i.kind}</Td>
                <Td>{i.level}</Td>
                <Td>{i.prompt}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </>
  );
}
