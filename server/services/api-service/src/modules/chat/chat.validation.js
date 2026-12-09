import { z } from 'zod';

export const createDirectConversationSchema = z.object({
  target_user_id: z.coerce
    .number({ required_error: 'target_user_id is required' })
    .int()
    .positive('target_user_id must be a positive integer')
});

export const createGroupConversationSchema = z.object({
  name: z
    .string({ required_error: 'Group name is required' })
    .trim()
    .min(2, 'Group name must be at least 2 characters')
    .max(150, 'Group name cannot exceed 150 characters'),
  description: z
    .string()
    .trim()
    .max(500, 'Description cannot exceed 500 characters')
    .optional()
    .default(''),
  member_ids: z
    .array(z.coerce.number().int().positive())
    .optional()
    .default([])
});

export const addGroupMembersSchema = z.object({
  user_ids: z
    .array(z.coerce.number().int().positive(), { required_error: 'user_ids array is required' })
    .min(1, 'At least one user ID must be provided')
});

export const sendMessageSchema = z.object({
  content: z
    .string({ required_error: 'Message content is required' })
    .trim()
    .min(1, 'Message cannot be empty')
    .max(4000, 'Message cannot exceed 4000 characters')
});

