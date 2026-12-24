import { z } from 'zod';

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ message: 'Enter a valid email address' }).max(254));

export const deviceInfoSchema = z.object({
  platform: z.enum(['ios', 'android', 'web']),
  appVersion: z.string().max(32).optional(),
  deviceName: z.string().max(100).optional(),
});
export type DeviceInfo = z.infer<typeof deviceInfoSchema>;

export const requestOtpBodySchema = z.object({ email: emailSchema });
export type RequestOtpBody = z.infer<typeof requestOtpBodySchema>;

export const requestOtpResponseSchema = z.object({
  sent: z.literal(true),
  expiresInSeconds: z.number().int(),
  resendAfterSeconds: z.number().int(),
});
export type RequestOtpResponse = z.infer<typeof requestOtpResponseSchema>;

export const verifyOtpBodySchema = z.object({
  email: emailSchema,
  code: z.string().regex(/^\d{6}$/, 'The code has 6 digits'),
  device: deviceInfoSchema.optional(),
});
export type VerifyOtpBody = z.infer<typeof verifyOtpBodySchema>;

/** The ID token from Google Sign-In on the device; the API checks it with Google's keys. */
export const googleSignInBodySchema = z.object({
  idToken: z.string().min(20).max(4096),
  device: deviceInfoSchema.optional(),
});
export type GoogleSignInBody = z.infer<typeof googleSignInBodySchema>;

export const tokenPairSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: z.iso.datetime(),
  refreshToken: z.string(),
  refreshTokenExpiresAt: z.iso.datetime(),
});
export type TokenPair = z.infer<typeof tokenPairSchema>;

export const authResponseSchema = tokenPairSchema.extend({
  isNewUser: z.boolean(),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const refreshBodySchema = z.object({ refreshToken: z.string().min(20).max(200) });
export type RefreshBody = z.infer<typeof refreshBodySchema>;

export const logoutBodySchema = refreshBodySchema;
export type LogoutBody = z.infer<typeof logoutBodySchema>;
