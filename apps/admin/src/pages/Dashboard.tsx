import { useQuery } from '@tanstack/react-query';
import { api } from '../api';
import { Card, ErrorText, PageTitle, Stat } from '../ui';

interface DashboardData {
  learners: { total: number; newToday: number };
  practice: {
    sessionsToday: number;
    minutesToday: number;
    activeToday: number;
    activeWeek: number;
  };
  subscriptions: { trials: number; paying: number; billingIssues: number; newPaidToday: number };
  webhooks: { failedToday: number; lastAt: string | null };
  notifications: { sentToday: number; openedToday: number };
  /** Last 30 days, most common first. */
  cancelReasons?: { reason: string; count: number }[];
  at: string;
}

const CANCEL_LABELS: Record<string, string> = {
  too_expensive: 'Too expensive',
  not_using: 'Not using it enough',
  other_app: 'Using another app',
  reached_goal: 'Reached my goal',
  not_working: "Something isn't working",
  other: 'Other',
};

export function Dashboard() {
  const q = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => api<DashboardData>('/dashboard'),
    refetchInterval: 60_000,
  });
  const d = q.data;
  const openRate =
    d && d.notifications.sentToday > 0
      ? Math.round((d.notifications.openedToday / d.notifications.sentToday) * 100)
      : null;
  return (
    <>
      <PageTitle sub="Last 24 hours unless noted. Refreshes every minute.">Dashboard</PageTitle>
      <ErrorText error={q.error} />
      {d && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat
              label="Learners"
              value={d.learners.total.toLocaleString()}
              sub={`+${d.learners.newToday} today`}
            />
            <Stat
              label="Active today"
              value={d.practice.activeToday}
              sub={`${d.practice.activeWeek} this week`}
            />
            <Stat
              label="Minutes spoken"
              value={d.practice.minutesToday.toLocaleString()}
              sub={`${d.practice.sessionsToday} sessions`}
            />
            <Stat
              label="Paying"
              value={d.subscriptions.paying}
              sub={`+${d.subscriptions.newPaidToday} today`}
            />
            <Stat label="In trial" value={d.subscriptions.trials} />
            <Stat
              label="Billing issues"
              value={d.subscriptions.billingIssues}
              sub="Grace period, still have access"
            />
            <Stat
              label="Pushes sent"
              value={d.notifications.sentToday}
              sub={openRate === null ? undefined : `${openRate}% opened`}
            />
            <Stat
              label="Webhook failures"
              value={d.webhooks.failedToday}
              sub={
                d.webhooks.lastAt
                  ? `last event ${new Date(d.webhooks.lastAt).toLocaleTimeString()}`
                  : 'no events yet'
              }
            />
          </div>
          {d.webhooks.failedToday > 0 && (
            <Card title="Needs attention">
              <p className="text-sm text-ink-soft">
                Some store webhooks failed today. Check the API logs for the event ids; RevenueCat
                retries automatically.
              </p>
            </Card>
          )}
          {d.cancelReasons && d.cancelReasons.length > 0 && (
            <Card title="Why learners cancel (30 days)">
              <ul className="space-y-1 text-sm">
                {d.cancelReasons.map((r) => (
                  <li key={r.reason} className="flex justify-between gap-4">
                    <span>{CANCEL_LABELS[r.reason] ?? r.reason}</span>
                    <span className="tabular-nums text-ink-soft">{r.count}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
