import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';

export const ONLINE_USERS_REDIS_KEY = 'eventflow:online_users';

/**
 * Initializes and configures Socket.IO server with JWT authentication,
 * Redis session/presence tracking, and task/chat room management.
 *
 * @param {import('http').Server} httpServer
 * @param {import('redis').RedisClientType} redisClient
 * @param {import('pg').Pool} [pool]
 * @returns {Server}
 */
export function initializeSocketServer(httpServer, redisClient, pool = null) {
  const io = new Server(httpServer, {
    cors: {
      origin: '*',
      methods: ['GET', 'POST']
    },
    transports: ['websocket', 'polling']
  });

  const JWT_SECRET = process.env.JWT_SECRET || 'eventflow_dev_jwt_secret_key_99887766554433221100';

  // 1. Handshake Authentication Middleware
  io.use((socket, next) => {
    let token = socket.handshake.auth?.token || socket.handshake.headers?.authorization;

    if (token && token.startsWith('Bearer ')) {
      token = token.slice(7).trim();
    }

    if (!token) {
      return next(new Error('Authentication error: No token provided'));
    }

    jwt.verify(token, JWT_SECRET, (err, decoded) => {
      if (err) {
        return next(new Error('Authentication error: Invalid or expired token'));
      }
      socket.user = decoded;
      next();
    });
  });

  // 2. Connection Handler
  io.on('connection', async (socket) => {
    const userId = String(socket.user.id);
    console.log(`[@eventflow/socket] User connected: ${socket.user.email} (ID: ${userId}, Socket: ${socket.id})`);

    // Auto-join personal user room for private notifications & chat delivery
    socket.join(`user:${userId}`);
    socket.join('dashboard:metrics');

    // Register active socket session & online presence in Redis
    if (redisClient) {
      try {
        await redisClient.sAdd(`eventflow:user_sockets:${userId}`, socket.id);
        await redisClient.expire(`eventflow:user_sockets:${userId}`, 86400);
        const added = await redisClient.sAdd(ONLINE_USERS_REDIS_KEY, userId);
        if (added > 0) {
          io.emit('chat:presence', { userId: Number(userId), online: true });
        }
      } catch (redisErr) {
        console.error('[@eventflow/socket] Failed to record socket in Redis:', redisErr.message);
      }
    }

    // Subscribe to specific task channels
    socket.on('task:subscribe', (taskId) => {
      socket.join(`task:${taskId}`);
    });

    socket.on('task:unsubscribe', (taskId) => {
      socket.leave(`task:${taskId}`);
    });

    // Subscribe to chat conversation room (with membership check if DB pool available)
    socket.on('chat:join', async (conversationId) => {
      if (!conversationId) return;
      if (pool) {
        try {
          const check = await pool.query(
            'SELECT 1 FROM conversation_members WHERE conversation_id = $1 AND user_id = $2 LIMIT 1;',
            [conversationId, userId]
          );
          if (check.rows.length === 0) return;
        } catch (err) {
          console.error('[@eventflow/socket] chat:join check failed:', err.message);
          return;
        }
      }
      socket.join(`conversation:${conversationId}`);
    });

    socket.on('chat:leave', (conversationId) => {
      if (conversationId) {
        socket.leave(`conversation:${conversationId}`);
      }
    });

    // Ephemeral typing indicator broadcast to other members in the room
    socket.on('chat:typing', ({ conversationId, userName, isTyping }) => {
      if (!conversationId) return;
      socket.to(`conversation:${conversationId}`).emit('chat:typing', {
        conversationId: Number(conversationId),
        userId: Number(userId),
        userName: userName || socket.user.email,
        isTyping: Boolean(isTyping)
      });
    });

    // Handle Disconnect
    socket.on('disconnect', async (reason) => {
      console.log(`[@eventflow/socket] User disconnected: ${userId} (${reason})`);
      if (redisClient) {
        try {
          await redisClient.sRem(`eventflow:user_sockets:${userId}`, socket.id);
          const remaining = await redisClient.sCard(`eventflow:user_sockets:${userId}`);
          if (remaining === 0) {
            await redisClient.sRem(ONLINE_USERS_REDIS_KEY, userId);
            io.emit('chat:presence', { userId: Number(userId), online: false });
          }
        } catch (redisErr) {
          console.error('[@eventflow/socket] Failed to remove socket from Redis:', redisErr.message);
        }
      }
    });
  });

  return io;
}
