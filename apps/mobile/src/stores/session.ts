import { clearReminders } from '../services/reminders';
import { signOutGoogle } from '../services/auth/google';
import { COACH_PROFILES } from '@voxa/shared';
import { setCoachName } from '../i18n/en';
import type { AuthResponse, Me } from '@voxa/shared';
import { create } from 'zustand';
import { api, apiClient, onSessionEnded } from '../services/api';
import { keychainTokenStore } from '../services/auth/keychainTokenStore';
import { signOutPurchases } from '../services/purchases';
import { unregisterPush } from '../services/push';
import { cachedProfile } from '../services/storage/queryCache';
import { ApiClientError } from '../services/api/errors';
import { onboardingPayload, useOnboarding } from './onboarding';

type Status = 'booting' | 'signedOut' | 'signedIn';

interface SessionState {
  status: Status;
  me: Me | null;
  boot: () => Promise<void>;
  signIn: (auth: AuthResponse) => Promise<void>;
  setMe: (me: Me) => void;
  /** Reloads the profile (after a test changes the level). Failures keep the old one. */
  refreshMe: () => Promise<void>;
  finishOnboarding: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const useSession = create<SessionState>()((set) => ({
  status: 'booting',
  me: null,

  /** On launch: resume the saved session if there is one. Works offline with a cached profile later. */
  async boot() {
    if (!(await apiClient.hasStoredSession())) return set({ status: 'signedOut' });
    try {
      const me = await api.me();
      set({ status: 'signedIn', me });
    } catch (err) {
      // Offline at launch: keep the session; screens show cached data and retry.
      if (err instanceof ApiClientError && (err.code === 'NETWORK' || err.code === 'TIMEOUT')) {
        set({ status: 'signedIn', me: cachedProfile.load() });
      } else {
        await apiClient.clearSession();
        set({ status: 'signedOut', me: null });
      }
    }
  },

  async signIn(auth) {
    await apiClient.setSession(auth);
    let me = await api.me();
    if (!me.profile.onboardingCompletedAt) {
      const payload = onboardingPayload(useOnboarding.getState());
      if (payload) me = await api.updateProfile(payload);
    }
    if (me.profile.onboardingCompletedAt) useOnboarding.getState().reset();
    set({ status: 'signedIn', me });
  },

  setMe: (me) => set({ me }),
  refreshMe: async () => {
    try {
      set({ me: await api.me() });
    } catch {
      // Offline or signed out: the old profile stays until the next launch.
    }
  },

  async finishOnboarding() {
    const payload = onboardingPayload(useOnboarding.getState());
    if (!payload) throw new Error('Onboarding answers are incomplete');
    const me = await api.updateProfile(payload);
    useOnboarding.getState().reset();
    set({ me });
  },

  async signOut() {
    // While still signed in: stop pushes to this device and detach store purchases.
    await unregisterPush();
    await signOutPurchases();
    await signOutGoogle();
    await clearReminders();
    const refreshToken = await keychainTokenStore.getRefreshToken();
    if (refreshToken) await api.logout(refreshToken).catch(() => undefined); // best effort
    await apiClient.clearSession();
    set({ status: 'signedOut', me: null });
  },
}));

onSessionEnded(() => useSession.setState({ status: 'signedOut', me: null }));

// Keep the profile on the phone while signed in, so an offline launch still opens the app.
useSession.subscribe((s, prev) => {
  if (s.status === 'signedOut') {
    if (prev.status !== 'signedOut') cachedProfile.clear();
  } else if (s.me && s.me !== prev.me) cachedProfile.save(s.me);
});

// The copy names the learner's chosen coach.
useSession.subscribe((state) => {
  const coach = state.me?.profile.coach;
  setCoachName(COACH_PROFILES[coach ?? 'maya'].name);
});
