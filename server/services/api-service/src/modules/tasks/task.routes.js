import { Router } from 'express';
import { TaskController } from './task.controller.js';
import { createTaskSchema, updateTaskSchema, assignTaskSchema, replaceAssigneesSchema } from './task.validation.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import { authenticateToken } from '../../middlewares/auth.middleware.js';

const router = Router();

// All task routes require authentication
router.use(authenticateToken);

router.post('/', validateBody(createTaskSchema), TaskController.createTask);
router.get('/', TaskController.getTasks);
router.get('/:id', TaskController.getTaskById);
router.put('/:id', validateBody(updateTaskSchema), TaskController.updateTask);
router.post('/:id/assign', validateBody(assignTaskSchema), TaskController.assignTask);
router.put('/:id/assign', validateBody(replaceAssigneesSchema), TaskController.replaceAssignees);
router.delete('/:id', TaskController.deleteTask);

export default router;

