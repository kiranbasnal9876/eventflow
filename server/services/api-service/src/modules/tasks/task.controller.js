import { TaskService } from './task.service.js';

export class TaskController {
  static async createTask(req, res, next) {
    try {
      const task = await TaskService.createTask(req.body, req.user.id);
      res.status(201).json({
        success: true,
        message: 'Task created successfully',
        data: { task }
      });
    } catch (err) {
      next(err);
    }
  }

  static async getTasks(req, res, next) {
    try {
      const result = await TaskService.getTasks(req.query);
      res.status(200).json({
        success: true,
        data: result
      });
    } catch (err) {
      next(err);
    }
  }

  static async getTaskById(req, res, next) {
    try {
      const task = await TaskService.getTaskById(req.params.id);
      res.status(200).json({
        success: true,
        data: { task }
      });
    } catch (err) {
      next(err);
    }
  }

  static async updateTask(req, res, next) {
    try {
      const updated = await TaskService.updateTask(req.params.id, req.body, req.user.id);
      res.status(200).json({
        success: true,
        message: 'Task updated successfully',
        data: { task: updated }
      });
    } catch (err) {
      next(err);
    }
  }

  static async assignTask(req, res, next) {
    try {
      const task = await TaskService.assignTask(req.params.id, req.body.user_ids, req.user.id);
      res.status(200).json({
        success: true,
        message: 'Task assigned successfully',
        data: { task }
      });
    } catch (err) {
      next(err);
    }
  }

  static async replaceAssignees(req, res, next) {
    try {
      const task = await TaskService.replaceTaskAssignees(req.params.id, req.body.user_ids, req.user.id);
      res.status(200).json({
        success: true,
        message: 'Task assignees updated successfully',
        data: { task }
      });
    } catch (err) {
      next(err);
    }
  }

  static async deleteTask(req, res, next) {
    try {
      const result = await TaskService.deleteTask(req.params.id, req.user.id);
      res.status(200).json({
        success: true,
        message: result.message
      });
    } catch (err) {
      next(err);
    }
  }
}

