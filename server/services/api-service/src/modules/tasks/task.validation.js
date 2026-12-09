import { z } from 'zod';

export const createTaskSchema = z.object({
  title: z
    .string({ required_error: 'Task title is required' })
    .trim()
    .min(3, 'Title must be at least 3 characters')
    .max(255, 'Title cannot exceed 255 characters'),
  description: z.string().trim().optional().default(''),
  status: z
    .enum(['pending', 'in_progress', 'completed', 'archived'])
    .optional()
    .default('pending'),
  priority: z
    .enum(['low', 'medium', 'high', 'urgent'])
    .optional()
    .default('medium'),
  due_date: z
    .string()
    .datetime({ message: 'due_date must be a valid ISO 8601 string' })
    .optional()
    .nullable(),
  assigned_to: z
    .array(z.number().int().positive())
    .optional()
    .default([])
});

export const updateTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, 'Title must be at least 3 characters')
    .max(255, 'Title cannot exceed 255 characters')
    .optional(),
  description: z.string().trim().optional(),
  status: z
    .enum(['pending', 'in_progress', 'completed', 'archived'])
    .optional(),
  priority: z
    .enum(['low', 'medium', 'high', 'urgent'])
    .optional(),
  due_date: z
    .string()
    .datetime({ message: 'due_date must be a valid ISO 8601 string' })
    .optional()
    .nullable()
});

export const assignTaskSchema = z.object({
  user_ids: z
    .array(z.number().int().positive(), { required_error: 'user_ids array is required' })
    .min(1, 'At least one user ID must be provided')
});

export const replaceAssigneesSchema = z.object({
  user_ids: z.array(z.number().int().positive(), {
    required_error: 'user_ids array is required'
  })
});

