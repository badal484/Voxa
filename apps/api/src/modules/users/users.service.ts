import { eq } from 'drizzle-orm';
import {
  isChild,
  isMinor,
  type LearnerProfile,
  type Me,
  type UpdateProfileBody,
} from '@voxa/shared';
import type { Deps } from '../../container.js';
import {
  learnerProfiles,
  parentalConsents,
  users,
  type LearnerProfileRow,
  type UserRow,
} from '../../db/schema.js';
import { consentStatus } from '../consent/consent.service.js';

type ParentalConsentRow = typeof parentalConsents.$inferSelect;
import { AppError } from '../../lib/errors.js';

function toProfile(p: LearnerProfileRow): LearnerProfile {
  return {
    displayName: p.displayName,
    nativeLanguage: p.nativeLanguage,
    ageBand: p.ageBand as LearnerProfile['ageBand'],
    goal: p.goal as LearnerProfile['goal'],
    jobTitle: p.jobTitle,
    dailyMinutes: p.dailyMinutes as LearnerProfile['dailyMinutes'],
    reminderTime: p.reminderTime,
    timezone: p.timezone,
    coach: p.coach as LearnerProfile['coach'],
    correctionStyle: p.correctionStyle as LearnerProfile['correctionStyle'],
    cefrLevel: p.cefrLevel as LearnerProfile['cefrLevel'],
    score: p.score,
    onboardingCompletedAt: p.onboardingCompletedAt?.toISOString() ?? null,
  };
}

function toMe(u: UserRow, p: LearnerProfileRow, consent?: ParentalConsentRow): Me {
  return {
    id: u.id,
    email: u.email,
    createdAt: u.createdAt.toISOString(),
    teenMode: isMinor(p.ageBand),
    childMode: isChild(p.ageBand),
    parentalConsent: consentStatus(p.ageBand, consent),
    profile: toProfile(p),
  };
}

/** Fields that must be set before onboarding can be marked complete. */
const REQUIRED_FOR_ONBOARDING = ['nativeLanguage', 'ageBand', 'goal', 'dailyMinutes'] as const;

export class UsersService {
  constructor(private readonly deps: Deps) {}

  async getMe(userId: string): Promise<Me> {
    const [row] = await this.deps.db
      .select({ user: users, profile: learnerProfiles, consent: parentalConsents })
      .from(users)
      .innerJoin(learnerProfiles, eq(learnerProfiles.userId, users.id))
      .leftJoin(parentalConsents, eq(parentalConsents.userId, users.id))
      .where(eq(users.id, userId))
      .limit(1);
    if (!row || row.user.status !== 'active')
      throw new AppError('UNAUTHENTICATED', 'Please sign in again');
    return toMe(row.user, row.profile, row.consent ?? undefined);
  }

  async updateProfile(userId: string, body: UpdateProfileBody): Promise<Me> {
    const { completeOnboarding, ...changes } = body;
    const current = await this.getMe(userId);
    const merged = { ...current.profile, ...changes };

    const patch: Partial<typeof learnerProfiles.$inferInsert> = { ...changes };
    if (completeOnboarding && !current.profile.onboardingCompletedAt) {
      const missing = REQUIRED_FOR_ONBOARDING.filter(
        (k) => merged[k] === null || merged[k] === undefined,
      );
      if (missing.length > 0) {
        throw new AppError('VALIDATION_FAILED', 'Finish the onboarding questions first', {
          fields: missing.map((path) => ({ path, message: 'Required to finish onboarding' })),
        });
      }
      patch.onboardingCompletedAt = this.deps.now();
    }

    if (Object.keys(patch).length > 0) {
      await this.deps.db
        .update(learnerProfiles)
        .set(patch)
        .where(eq(learnerProfiles.userId, userId));
    }
    return this.getMe(userId);
  }

  /** Start the 30-day deletion grace period. Signing in again within 30 days cancels it. */
  async requestDeletion(userId: string): Promise<void> {
    await this.deps.db
      .update(users)
      .set({ status: 'pending_deletion', deletionRequestedAt: this.deps.now() })
      .where(eq(users.id, userId));
  }
}
