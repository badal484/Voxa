import type { AdminMe, AdminPermission } from '@voxa/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, hasToken, setToken, whenSignedOut } from './api';

interface Session {
  me: AdminMe | null;
  loading: boolean;
  can: (p: AdminPermission) => boolean;
  signedIn: (token: string) => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<Session | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [authed, setAuthed] = useState(hasToken);
  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => api<AdminMe>('/auth/me'),
    enabled: authed,
    retry: false,
    staleTime: 60_000,
  });
  useEffect(
    () =>
      whenSignedOut(() => {
        setAuthed(false);
        qc.clear();
      }),
    [qc],
  );

  const session: Session = {
    me: authed ? (me.data ?? null) : null,
    loading: authed && me.isPending,
    can: (p) => !!me.data?.permissions.includes(p),
    signedIn: async (token) => {
      setToken(token);
      setAuthed(true);
      await qc.fetchQuery({ queryKey: ['me'], queryFn: () => api<AdminMe>('/auth/me') });
    },
    signOut: async () => {
      await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
      setToken(null);
      setAuthed(false);
      qc.clear();
    },
  };
  return <Ctx.Provider value={session}>{children}</Ctx.Provider>;
}

export function useAuth(): Session {
  const s = useContext(Ctx);
  if (!s) throw new Error('useAuth outside AuthProvider');
  return s;
}
