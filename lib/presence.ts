import { getSocketRedisClient } from "@/lib/socketRedisAdapter";

export const PRESENCE_TTL_MS = 90_000;
export const PRESENCE_HEARTBEAT_MS = 30_000;

const socketRedisKey =
  process.env.SOCKET_IO_REDIS_KEY || "hansariaconnect:socket.io";

export const onlineUsersKey = `${socketRedisKey}:online-users`;

export const userSocketsKey = (userId: string) =>
  `${socketRedisKey}:user:${userId}:sockets`;

export const activeSocketsKey = (userId: string) =>
  `${socketRedisKey}:user:${userId}:active`;

type LocalConnections = Map<string, number>;

const localConnectionCount = (userId: string): number => {
  const connections = (
    globalThis as typeof globalThis & {
      __userConnections?: LocalConnections;
    }
  ).__userConnections;

  return connections?.get(userId) ?? 0;
};

const localVisibleConnectionCount = (userId: string): number => {
  const connections = (
    globalThis as typeof globalThis & {
      __visibleConnections?: LocalConnections;
    }
  ).__visibleConnections;

  return connections?.get(userId) ?? 0;
};

export const isUserOnline = async (userId: string): Promise<boolean> => {
  if (!userId) return false;

  try {
    const redis = await getSocketRedisClient();
    if (!redis) return localConnectionCount(userId) > 0;

    const expiresAt = await redis.zscore(onlineUsersKey, userId);
    return expiresAt !== null && Number(expiresAt) > Date.now();
  } catch (error) {
    console.error(
      "[presence] Could not read shared presence:",
      error instanceof Error ? error.message : error,
    );
    return localConnectionCount(userId) > 0;
  }
};

export const isUserActivelyViewing = async (
  userId: string,
): Promise<boolean> => {
  if (!userId) return false;

  try {
    const redis = await getSocketRedisClient();
    if (!redis) return localVisibleConnectionCount(userId) > 0;

    const visible = await redis.zcount(
      activeSocketsKey(userId),
      Date.now(),
      "+inf",
    );
    return visible > 0;
  } catch (error) {
    console.error(
      "[presence] Could not read shared visibility:",
      error instanceof Error ? error.message : error,
    );
    return localVisibleConnectionCount(userId) > 0;
  }
};
