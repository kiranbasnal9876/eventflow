import { ChatService } from './chat.service.js';

export class ChatController {
  static async listConversations(req, res, next) {
    try {
      const conversations = await ChatService.listUserConversations(req.user.id);
      res.status(200).json({
        success: true,
        data: { conversations }
      });
    } catch (err) {
      next(err);
    }
  }

  static async createDirectConversation(req, res, next) {
    try {
      const conversation = await ChatService.createOrGetDirectConversation(
        req.user.id,
        req.body.target_user_id
      );
      res.status(200).json({
        success: true,
        data: { conversation }
      });
    } catch (err) {
      next(err);
    }
  }

  static async createGroupConversation(req, res, next) {
    try {
      const conversation = await ChatService.createGroupConversation(req.user.id, req.body);
      res.status(201).json({
        success: true,
        message: 'Group created successfully',
        data: { conversation }
      });
    } catch (err) {
      next(err);
    }
  }

  static async addGroupMembers(req, res, next) {
    try {
      const conversation = await ChatService.addGroupMembers(
        req.params.id,
        req.user.id,
        req.body.user_ids
      );
      res.status(200).json({
        success: true,
        message: 'Group members updated successfully',
        data: { conversation }
      });
    } catch (err) {
      next(err);
    }
  }

  static async removeGroupMember(req, res, next) {
    try {
      const conversation = await ChatService.removeGroupMember(
        req.params.id,
        req.user.id,
        req.params.userId
      );
      res.status(200).json({
        success: true,
        message: 'Member removed from group',
        data: { conversation }
      });
    } catch (err) {
      next(err);
    }
  }

  static async getMessages(req, res, next) {
    try {
      const messages = await ChatService.getMessages(req.params.id, req.user.id, req.query);
      res.status(200).json({
        success: true,
        data: { messages }
      });
    } catch (err) {
      next(err);
    }
  }

  static async sendMessage(req, res, next) {
    try {
      const message = await ChatService.sendMessage(
        req.params.id,
        req.user.id,
        req.body.content
      );
      res.status(201).json({
        success: true,
        data: { message }
      });
    } catch (err) {
      next(err);
    }
  }

  static async markAsRead(req, res, next) {
    try {
      const result = await ChatService.markAsRead(req.params.id, req.user.id);
      res.status(200).json({
        success: true,
        data: result
      });
    } catch (err) {
      next(err);
    }
  }
}

