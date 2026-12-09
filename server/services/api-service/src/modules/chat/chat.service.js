import { dbPool, withTransaction } from '../../config/db.js';
import { getKafkaProducer } from '../../config/kafka.js';
import { TOPICS, EVENT_TYPES, createDomainEvent } from '@eventflow/shared';

function buildOperationalError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.isOperational = true;
  return error;
}

export class ChatService {
  static async publishChatEvent(eventType, conversationId, payload) {
    try {
      const producer = await getKafkaProducer();
      const domainEvent = createDomainEvent({
        eventType,
        entityId: String(conversationId),
        payload
      });

      await producer.send({
        topic: TOPICS.CHAT_EVENTS,
        messages: [
          {
            key: String(conversationId),
            value: JSON.stringify(domainEvent),
            headers: { 'event-type': eventType }
          }
        ]
      });
    } catch (err) {
      console.error(`[@eventflow/api-service] Non-fatal Kafka chat publish error for ${eventType}:`, err.message);
    }
  }

  /**
   * Ensures a user belongs to the conversation and returns their membership row
   */
  static async assertMembership(queryable, conversationId, userId) {
    const convRes = await queryable.query('SELECT id, type, name, created_by FROM conversations WHERE id = $1;', [
      conversationId
    ]);
    if (convRes.rows.length === 0) {
      throw buildOperationalError(`Conversation #${conversationId} not found`, 404);
    }

    const memRes = await queryable.query(
      'SELECT id, member_role FROM conversation_members WHERE conversation_id = $1 AND user_id = $2;',
      [conversationId, userId]
    );
    if (memRes.rows.length === 0) {
      throw buildOperationalError('You are not a member of this conversation', 403);
    }

    return {
      conversation: convRes.rows[0],
      membership: memRes.rows[0]
    };
  }

  /**
   * Hydrates a single conversation with members, last message, and unread count for userId
   */
  static async getConversationById(queryable, conversationId, userId) {
    const sql = `
      SELECT
        c.id,
        c.type,
        c.name,
        c.description,
        c.created_by,
        c.created_at,
        c.updated_at,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', u.id,
                'name', u.name,
                'email', u.email,
                'role', u.role,
                'member_role', cm.member_role,
                'joined_at', cm.joined_at
              )
              ORDER BY cm.joined_at ASC
            )
            FROM conversation_members cm
            JOIN users u ON u.id = cm.user_id
            WHERE cm.conversation_id = c.id
          ),
          '[]'
        ) AS members,
        (
          SELECT json_build_object(
            'id', m.id,
            'content', m.content,
            'message_type', m.message_type,
            'sender_id', m.sender_id,
            'sender_name', su.name,
            'created_at', m.created_at
          )
          FROM messages m
          JOIN users su ON su.id = m.sender_id
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC, m.id DESC
          LIMIT 1
        ) AS last_message,
        (
          SELECT COUNT(*)::int
          FROM messages m
          WHERE m.conversation_id = c.id
            AND m.sender_id <> $2
            AND m.created_at > me.last_read_at
        ) AS unread_count
      FROM conversations c
      JOIN conversation_members me ON me.conversation_id = c.id AND me.user_id = $2
      WHERE c.id = $1;
    `;
    const res = await queryable.query(sql, [conversationId, userId]);
    if (res.rows.length === 0) {
      throw buildOperationalError('Conversation not found or access denied', 404);
    }
    return res.rows[0];
  }

  /**
   * Lists all direct & group conversations for the authenticated user
   */
  static async listUserConversations(userId) {
    const sql = `
      SELECT
        c.id,
        c.type,
        c.name,
        c.description,
        c.created_by,
        c.created_at,
        c.updated_at,
        COALESCE(
          (
            SELECT json_agg(
              json_build_object(
                'id', u.id,
                'name', u.name,
                'email', u.email,
                'role', u.role,
                'member_role', cm.member_role,
                'joined_at', cm.joined_at
              )
              ORDER BY cm.joined_at ASC
            )
            FROM conversation_members cm
            JOIN users u ON u.id = cm.user_id
            WHERE cm.conversation_id = c.id
          ),
          '[]'
        ) AS members,
        (
          SELECT json_build_object(
            'id', m.id,
            'content', m.content,
            'message_type', m.message_type,
            'sender_id', m.sender_id,
            'sender_name', su.name,
            'created_at', m.created_at
          )
          FROM messages m
          JOIN users su ON su.id = m.sender_id
          WHERE m.conversation_id = c.id
          ORDER BY m.created_at DESC, m.id DESC
          LIMIT 1
        ) AS last_message,
        (
          SELECT COUNT(*)::int
          FROM messages m
          WHERE m.conversation_id = c.id
            AND m.sender_id <> $1
            AND m.created_at > me.last_read_at
        ) AS unread_count
      FROM conversations c
      JOIN conversation_members me ON me.conversation_id = c.id AND me.user_id = $1
      ORDER BY c.updated_at DESC, c.id DESC;
    `;
    const res = await dbPool.query(sql, [userId]);
    return res.rows;
  }

  /**
   * Creates or retrieves an existing 1-to-1 direct conversation between two users
   */
  static async createOrGetDirectConversation(currentUserId, targetUserId) {
    const a = Number(currentUserId);
    const b = Number(targetUserId);

    if (a === b) {
      throw buildOperationalError('Cannot start a direct conversation with yourself', 400);
    }

    const targetRes = await dbPool.query('SELECT id, name FROM users WHERE id = $1;', [b]);
    if (targetRes.rows.length === 0) {
      throw buildOperationalError(`Target user #${b} not found`, 404);
    }

    const directKey = `dm:${Math.min(a, b)}:${Math.max(a, b)}`;

    return withTransaction(dbPool, async (client) => {
      let convRes = await client.query('SELECT id FROM conversations WHERE direct_key = $1;', [
        directKey
      ]);

      let conversationId;
      if (convRes.rows.length > 0) {
        conversationId = convRes.rows[0].id;
      } else {
        const inserted = await client.query(
          `INSERT INTO conversations (type, direct_key, created_by)
           VALUES ('direct', $1, $2)
           ON CONFLICT (direct_key) DO UPDATE SET updated_at = conversations.updated_at
           RETURNING id;`,
          [directKey, a]
        );
        conversationId = inserted.rows[0].id;
      }

      // Ensure both users are registered as members
      await client.query(
        `INSERT INTO conversation_members (conversation_id, user_id, member_role)
         VALUES ($1, $2, 'member'), ($1, $3, 'member')
         ON CONFLICT (conversation_id, user_id) DO NOTHING;`,
        [conversationId, a, b]
      );

      return this.getConversationById(client, conversationId, a);
    });
  }

  /**
   * Creates a group conversation (Admin only) and adds selected users
   */
  static async createGroupConversation(adminUserId, { name, description = '', member_ids = [] }) {
    const adminId = Number(adminUserId);
    const uniqueMemberIds = [...new Set([adminId, ...member_ids.map((id) => Number(id))])];

    // Verify all specified users exist
    const usersRes = await dbPool.query(
      'SELECT id, name FROM users WHERE id = ANY($1::bigint[]);',
      [uniqueMemberIds]
    );
    if (usersRes.rows.length !== uniqueMemberIds.length) {
      throw buildOperationalError('One or more selected member IDs do not exist', 400);
    }

    const adminUser = usersRes.rows.find((u) => Number(u.id) === adminId);

    const { conversation, systemMessage } = await withTransaction(dbPool, async (client) => {
      const convRes = await client.query(
        `INSERT INTO conversations (type, name, description, created_by)
         VALUES ('group', $1, $2, $3)
         RETURNING id;`,
        [name, description || null, adminId]
      );
      const conversationId = convRes.rows[0].id;

      for (const uid of uniqueMemberIds) {
        const memberRole = uid === adminId ? 'owner' : 'member';
        await client.query(
          `INSERT INTO conversation_members (conversation_id, user_id, member_role)
           VALUES ($1, $2, $3)
           ON CONFLICT (conversation_id, user_id) DO NOTHING;`,
          [conversationId, uid, memberRole]
        );
      }

      const sysMsgRes = await client.query(
        `INSERT INTO messages (conversation_id, sender_id, content, message_type)
         VALUES ($1, $2, $3, 'system')
         RETURNING id, conversation_id, sender_id, content, message_type, created_at;`,
        [conversationId, adminId, `${adminUser?.name || 'Admin'} created group "${name}"`]
      );

      const hydrated = await this.getConversationById(client, conversationId, adminId);
      return { conversation: hydrated, systemMessage: sysMsgRes.rows[0] };
    });

    await this.publishChatEvent(EVENT_TYPES.GROUP_CREATED, conversation.id, {
      conversationId: conversation.id,
      name: conversation.name,
      description: conversation.description,
      createdBy: adminId,
      memberIds: uniqueMemberIds,
      systemMessage
    });

    return conversation;
  }

  /**
   * Adds users to an existing group (Admin only)
   */
  static async addGroupMembers(conversationId, adminUserId, userIds) {
    const adminId = Number(adminUserId);
    const targetIds = [...new Set(userIds.map((id) => Number(id)))];

    const convRes = await dbPool.query(
      'SELECT id, type, name FROM conversations WHERE id = $1;',
      [conversationId]
    );
    if (convRes.rows.length === 0) {
      throw buildOperationalError(`Conversation #${conversationId} not found`, 404);
    }
    if (convRes.rows[0].type !== 'group') {
      throw buildOperationalError('Members can only be added to group conversations', 400);
    }

    const usersRes = await dbPool.query(
      'SELECT id, name FROM users WHERE id = ANY($1::bigint[]);',
      [[adminId, ...targetIds]]
    );
    const adminUser = usersRes.rows.find((u) => Number(u.id) === adminId);
    const targetUsers = usersRes.rows.filter((u) => targetIds.includes(Number(u.id)));
    if (targetUsers.length !== targetIds.length) {
      throw buildOperationalError('One or more target user IDs do not exist', 400);
    }

    const { conversation, addedNames, memberIds } = await withTransaction(dbPool, async (client) => {
      // Ensure acting admin is also a member if managing the group
      await client.query(
        `INSERT INTO conversation_members (conversation_id, user_id, member_role)
         VALUES ($1, $2, 'admin')
         ON CONFLICT (conversation_id, user_id) DO NOTHING;`,
        [conversationId, adminId]
      );

      const newlyAddedNames = [];
      for (const target of targetUsers) {
        const ins = await client.query(
          `INSERT INTO conversation_members (conversation_id, user_id, member_role)
           VALUES ($1, $2, 'member')
           ON CONFLICT (conversation_id, user_id) DO NOTHING
           RETURNING user_id;`,
          [conversationId, target.id]
        );
        if (ins.rows.length > 0) {
          newlyAddedNames.push(target.name);
        }
      }

      if (newlyAddedNames.length > 0) {
        await client.query(
          `INSERT INTO messages (conversation_id, sender_id, content, message_type)
           VALUES ($1, $2, $3, 'system');`,
          [
            conversationId,
            adminId,
            `${adminUser?.name || 'Admin'} added ${newlyAddedNames.join(', ')} to the group`
          ]
        );
        await client.query('UPDATE conversations SET updated_at = NOW() WHERE id = $1;', [
          conversationId
        ]);
      }

      const hydrated = await this.getConversationById(client, conversationId, adminId);
      const currentMembers = (hydrated.members || []).map((m) => Number(m.id));
      return { conversation: hydrated, addedNames: newlyAddedNames, memberIds: currentMembers };
    });

    if (addedNames.length > 0) {
      await this.publishChatEvent(EVENT_TYPES.GROUP_MEMBER_ADDED, conversation.id, {
        conversationId: conversation.id,
        name: conversation.name,
        addedUserIds: targetIds,
        addedNames,
        memberIds
      });
    }

    return conversation;
  }

  /**
   * Removes a user from a group (Admin only)
   */
  static async removeGroupMember(conversationId, adminUserId, targetUserId) {
    const adminId = Number(adminUserId);
    const removeId = Number(targetUserId);

    const convRes = await dbPool.query(
      'SELECT id, type, name, created_by FROM conversations WHERE id = $1;',
      [conversationId]
    );
    if (convRes.rows.length === 0) {
      throw buildOperationalError(`Conversation #${conversationId} not found`, 404);
    }
    const conv = convRes.rows[0];
    if (conv.type !== 'group') {
      throw buildOperationalError('Members can only be removed from group conversations', 400);
    }
    if (Number(conv.created_by) === removeId) {
      throw buildOperationalError('The group owner cannot be removed from the group', 400);
    }

    const { conversation, memberIds, removedUser } = await withTransaction(dbPool, async (client) => {
      const targetUserRes = await client.query('SELECT id, name FROM users WHERE id = $1;', [removeId]);
      const adminUserRes = await client.query('SELECT id, name FROM users WHERE id = $1;', [adminId]);

      const delRes = await client.query(
        'DELETE FROM conversation_members WHERE conversation_id = $1 AND user_id = $2 RETURNING user_id;',
        [conversationId, removeId]
      );
      if (delRes.rows.length === 0) {
        throw buildOperationalError('User is not a member of this group', 404);
      }

      const removedName = targetUserRes.rows[0]?.name || `User #${removeId}`;
      const adminName = adminUserRes.rows[0]?.name || 'Admin';

      await client.query(
        `INSERT INTO messages (conversation_id, sender_id, content, message_type)
         VALUES ($1, $2, $3, 'system');`,
        [conversationId, adminId, `${adminName} removed ${removedName} from the group`]
      );
      await client.query('UPDATE conversations SET updated_at = NOW() WHERE id = $1;', [
        conversationId
      ]);

      const hydrated = await this.getConversationById(client, conversationId, adminId);
      const remainingMemberIds = (hydrated.members || []).map((m) => Number(m.id));
      return {
        conversation: hydrated,
        memberIds: remainingMemberIds,
        removedUser: targetUserRes.rows[0]
      };
    });

    await this.publishChatEvent(EVENT_TYPES.GROUP_MEMBER_REMOVED, conversation.id, {
      conversationId: conversation.id,
      name: conversation.name,
      removedUserId: removeId,
      removedUserName: removedUser?.name,
      memberIds: [...memberIds, removeId]
    });

    return conversation;
  }

  /**
   * Fetches message history for a conversation (member-only)
   */
  static async getMessages(conversationId, userId, { limit = 50, beforeId } = {}) {
    await this.assertMembership(dbPool, conversationId, userId);

    const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 50));
    const params = [conversationId];
    let beforeClause = '';

    if (beforeId) {
      beforeClause = 'AND m.id < $2';
      params.push(parseInt(beforeId, 10));
    }

    const sql = `
      SELECT * FROM (
        SELECT
          m.id,
          m.conversation_id,
          m.sender_id,
          m.content,
          m.message_type,
          m.created_at,
          json_build_object(
            'id', u.id,
            'name', u.name,
            'email', u.email,
            'role', u.role
          ) AS sender
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        WHERE m.conversation_id = $1 ${beforeClause}
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT ${limitNum}
      ) sub
      ORDER BY sub.created_at ASC, sub.id ASC;
    `;

    const res = await dbPool.query(sql, params);
    return res.rows;
  }

  /**
   * Persists a message and publishes MESSAGE_SENT to Kafka chat-events topic
   */
  static async sendMessage(conversationId, senderId, content) {
    const uid = Number(senderId);

    const { message, memberIds, conversationMeta } = await withTransaction(dbPool, async (client) => {
      const { conversation } = await this.assertMembership(client, conversationId, uid);

      const insertRes = await client.query(
        `INSERT INTO messages (conversation_id, sender_id, content, message_type)
         VALUES ($1, $2, $3, 'text')
         RETURNING id, conversation_id, sender_id, content, message_type, created_at;`,
        [conversationId, uid, content]
      );
      const rawMessage = insertRes.rows[0];

      await client.query('UPDATE conversations SET updated_at = NOW() WHERE id = $1;', [
        conversationId
      ]);

      await client.query(
        `UPDATE conversation_members
         SET last_read_at = NOW()
         WHERE conversation_id = $1 AND user_id = $2;`,
        [conversationId, uid]
      );

      const senderRes = await client.query(
        'SELECT id, name, email, role FROM users WHERE id = $1;',
        [uid]
      );

      const membersRes = await client.query(
        'SELECT user_id FROM conversation_members WHERE conversation_id = $1;',
        [conversationId]
      );

      return {
        message: {
          ...rawMessage,
          sender: senderRes.rows[0]
        },
        memberIds: membersRes.rows.map((r) => Number(r.user_id)),
        conversationMeta: conversation
      };
    });

    await this.publishChatEvent(EVENT_TYPES.MESSAGE_SENT, conversationId, {
      conversationId: Number(conversationId),
      conversationType: conversationMeta.type,
      conversationName: conversationMeta.name,
      message,
      memberIds
    });

    return message;
  }

  /**
   * Marks all messages in a conversation as read for userId
   */
  static async markAsRead(conversationId, userId) {
    await this.assertMembership(dbPool, conversationId, userId);

    await dbPool.query(
      `UPDATE conversation_members
       SET last_read_at = NOW()
       WHERE conversation_id = $1 AND user_id = $2;`,
      [conversationId, userId]
    );

    return { conversationId: Number(conversationId), readAt: new Date().toISOString() };
  }
}

