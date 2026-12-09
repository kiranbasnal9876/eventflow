import { Router } from 'express';
import { AuthController } from './auth.controller.js';
import { registerSchema, loginSchema, demoLoginSchema } from './auth.validation.js';
import { validateBody } from '../../middlewares/validate.middleware.js';
import { authenticateToken } from '../../middlewares/auth.middleware.js';

const router = Router();

router.post('/register', validateBody(registerSchema), AuthController.register);
router.post('/login', validateBody(loginSchema), AuthController.login);
router.get('/demo-accounts', AuthController.getDemoAccounts);
router.post('/demo-login', validateBody(demoLoginSchema), AuthController.demoLogin);
router.get('/me', authenticateToken, AuthController.getProfile);
router.get('/users', authenticateToken, AuthController.listUsers);

export default router;

