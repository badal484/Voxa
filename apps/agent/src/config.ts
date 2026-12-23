import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LIVEKIT_AGENT_NAME: z.string().min(1).default('voxa-coach'),
  VOXA_API_URL: z.url().default('http://localhost:4000'),
  AGENT_INTERNAL_API_KEY: z
    .string()
    .min(32, 'AGENT_INTERNAL_API_KEY must be at least 32 characters'),
  LIVE_MODEL: z.string().min(1).default('claude-haiku-5-5'),
  LIVE_EFFORT: z.enum(['low', 'medium', 'high']).default('low'),
  LIVE_THINKING: z.enum(['off', 'adaptive']).default('off'),
  LIVE_MAX_TOKENS: z.coerce.number().int().min(100).max(2000).default(350),
  CARTESIA_MODEL: z.string().min(1).default('sonic-3.6'),
  CARTESIA_VOICE_ID: z.string().optional(),
});

export type AgentConfig = z.infer<typeof schema>;

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AgentConfig {
  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid agent configuration:\n${lines}`);
  }
  return result.data;
}
