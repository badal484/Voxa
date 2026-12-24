import type { AdminPermission } from '@voxa/shared';
import { NavLink, Outlet } from 'react-router';
import { useAuth } from './auth';
import { Button } from './ui';

const NAV: { to: string; label: string; perm: AdminPermission }[] = [
  { to: '/', label: 'Dashboard', perm: 'dashboard.read' },
  { to: '/support', label: 'Support', perm: 'support.read' },
  { to: '/users', label: 'Users', perm: 'users.read' },
  { to: '/campaigns', label: 'Campaigns', perm: 'campaigns.read' },
  { to: '/offers', label: 'Offers', perm: 'offers.read' },
  { to: '/promo-codes', label: 'Promo codes', perm: 'offers.read' },
  { to: '/content', label: 'Content', perm: 'content.read' },
  { to: '/audit-log', label: 'Audit log', perm: 'audit.read' },
  { to: '/admins', label: 'Admins', perm: 'admins.manage' },
];

export function Layout() {
  const { me, can, signOut } = useAuth();
  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-line bg-white px-3 py-5">
        <div className="mb-6 flex items-center gap-2 px-2">
          <span
            aria-hidden
            className="grid size-8 place-items-center rounded-lg bg-brand text-sm font-black text-white"
          >
            V
          </span>
          <span className="font-bold">Voxa Admin</span>
        </div>
        <nav aria-label="Sections" className="flex-1 space-y-0.5">
          {NAV.filter((n) => can(n.perm)).map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) =>
                `block rounded-lg px-3 py-2 text-sm font-medium ${isActive ? 'bg-brand-soft text-brand' : 'text-ink-soft hover:bg-canvas hover:text-ink'}`
              }
            >
              {n.label}
            </NavLink>
          ))}
        </nav>
        <div className="space-y-2 border-t border-line px-2 pt-4 text-sm">
          <div className="font-medium">{me?.name}</div>
          <div className="text-xs text-ink-soft">{me?.role.replace('_', ' ')}</div>
          <Button variant="secondary" className="w-full" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 px-8 py-8">
        <Outlet />
      </main>
    </div>
  );
}

export { NAV };
