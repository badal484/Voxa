import { createBrowserRouter, Navigate, RouterProvider } from 'react-router';
import { AuthProvider, useAuth } from './auth';
import { Layout, NAV } from './Layout';
import { Admins } from './pages/Admins';
import { AuditLog } from './pages/AuditLog';
import { CampaignEditor, Campaigns } from './pages/Campaigns';
import { Content } from './pages/Content';
import { Dashboard } from './pages/Dashboard';
import { Login } from './pages/Login';
import { Offers } from './pages/Offers';
import { PromoCodes } from './pages/PromoCodes';
import { SupportQueue, SupportTicketView } from './pages/Support';
import { UserDetail } from './pages/UserDetail';
import { Users } from './pages/Users';

const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'support', element: <SupportQueue /> },
      { path: 'support/:id', element: <SupportTicketView /> },
      { path: 'users', element: <Users /> },
      { path: 'users/:id', element: <UserDetail /> },
      { path: 'campaigns', element: <Campaigns /> },
      { path: 'campaigns/:id', element: <CampaignEditor /> },
      { path: 'offers', element: <Offers /> },
      { path: 'promo-codes', element: <PromoCodes /> },
      { path: 'content', element: <Content /> },
      { path: 'audit-log', element: <AuditLog /> },
      { path: 'admins', element: <Admins /> },
      { path: '*', element: <Navigate to="/" replace /> },
    ],
  },
]);

/** The dashboard, or the first section this role may open. */
function Home() {
  const { can } = useAuth();
  if (can('dashboard.read')) return <Dashboard />;
  const first = NAV.find((n) => can(n.perm));
  return first ? (
    <Navigate to={first.to} replace />
  ) : (
    <p>Your role has no sections yet. Ask a super admin.</p>
  );
}

function Gate() {
  const { me, loading } = useAuth();
  if (loading)
    return (
      <div className="grid min-h-screen place-items-center text-sm text-ink-soft">Loading…</div>
    );
  if (!me) return <Login />;
  return <RouterProvider router={router} />;
}

export function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
