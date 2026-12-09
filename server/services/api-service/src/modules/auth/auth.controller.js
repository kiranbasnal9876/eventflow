import { AuthService } from './auth.service.js';

export class AuthController {
  static async register(req, res, next) {
    try {
      const { user, token } = await AuthService.register(req.body);
      res.status(201).json({
        success: true,
        message: 'User registered successfully',
        data: { user, token }
      });
    } catch (err) {
      next(err);
    }
  }

  static async login(req, res, next) {
    try {
      const { user, token } = await AuthService.login(req.body);
      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: { user, token }
      });
    } catch (err) {
      next(err);
    }
  }

  static async getProfile(req, res, next) {
    try {
      const user = await AuthService.getProfile(req.user.id);
      res.status(200).json({
        success: true,
        data: { user }
      });
    } catch (err) {
      next(err);
    }
  }

  static async listUsers(req, res, next) {
    try {
      const users = await AuthService.listUsers();
      res.status(200).json({
        success: true,
        data: { users }
      });
    } catch (err) {
      next(err);
    }
  }

  static async getDemoAccounts(req, res, next) {
    try {
      const demo = AuthService.getDemoAccounts();
      res.status(200).json({
        success: true,
        data: demo
      });
    } catch (err) {
      next(err);
    }
  }

  static async demoLogin(req, res, next) {
    try {
      const { user, token } = await AuthService.demoLogin(req.body.role);
      res.status(200).json({
        success: true,
        message: 'Demo login successful',
        data: { user, token }
      });
    } catch (err) {
      next(err);
    }
  }
}

