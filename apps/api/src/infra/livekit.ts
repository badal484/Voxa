import { AccessToken, RoomAgentDispatch, RoomConfiguration } from 'livekit-server-sdk';
import type { Env } from '../config/env.js';

export interface RoomTokenInput {
  sessionId: string;
  roomName: string;
  userId: string;
  displayName: string | null;
}

/** Long enough to join; the connection stays up after the token expires. */
export const ROOM_TOKEN_TTL_SECONDS = 10 * 60;

/**
 * A token that lets one learner join their own conversation room. Joining creates the room
 * and dispatches the coach agent to it, with the session id in the job metadata.
 */
export async function createRoomToken(env: Env, input: RoomTokenInput): Promise<string> {
  const at = new AccessToken(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET, {
    identity: input.userId,
    name: input.displayName ?? undefined,
    ttl: ROOM_TOKEN_TTL_SECONDS,
  });
  at.addGrant({
    room: input.roomName,
    roomJoin: true,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });
  at.roomConfig = new RoomConfiguration({
    name: input.roomName,
    emptyTimeout: 60,
    departureTimeout: 20,
    agents: [
      new RoomAgentDispatch({
        agentName: env.LIVEKIT_AGENT_NAME,
        metadata: JSON.stringify({ sessionId: input.sessionId }),
      }),
    ],
  });
  return at.toJwt();
}
