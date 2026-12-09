import { Router } from 'express';
import { ChatController } from './chat.controller.js';
import {
  addGroupMembersSchema,
  createDirectConversationSchema,
  createGroupConversationSchema,
  sendMessageSchema
} from './chat.validation.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import { authenticateToken, requireRole } from '../../middlewares/auth.middleware.js';

const router = Router();

router.use(authenticateToken);

// Conversation listing & creation
router.get('/conversations', ChatController.listConversations);
router.post(
  '/conversations/direct',
  validateBody(createDirectConversationSchema),
  ChatController.createDirectConversation
);
router.post(
  '/conversations/group',
  requireRole('admin'),
  validateBody(createGroupConversationSchema),
  ChatController.createGroupConversation
);

// Admin-only group member management
router.post(
  '/conversations/:id/members',
  requireRole('admin'),
  validateBody(addGroupMembersSchema),
  ChatController.addGroupMembers
);
router.delete(
  '/conversations/:id/members/:userId',
  requireRole('admin'),
  ChatController.removeGroupMember
);

// Bidirectional messaging & read receipts
router.get('/conversations/:id/messages', ChatController.getMessages);
router.post(
  '/conversations/:id/messages',
  validateBody(sendMessageSchema),
  ChatController.sendMessage
);
router.put('/conversations/:id/read', ChatController.markAsRead);

export default router;

