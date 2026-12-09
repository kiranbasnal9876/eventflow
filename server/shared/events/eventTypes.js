/**
 * EventFlow Domain Event Constants
 */

export const TOPICS = Object.freeze({
  TASK_EVENTS: 'task-events',
  USER_EVENTS: 'user-events',
  NOTIFICATION_EVENTS: 'notification-events',
  ACTIVITY_EVENTS: 'activity-events',
  CHAT_EVENTS: 'chat-events',
  DEAD_LETTER: 'dead-letter-events'
});

export const EVENT_TYPES = Object.freeze({
  // Task Domain Events
  TASK_CREATED: 'TASK_CREATED',
  TASK_UPDATED: 'TASK_UPDATED',
  TASK_DELETED: 'TASK_DELETED',
  TASK_ASSIGNED: 'TASK_ASSIGNED',
  TASK_STATUS_CHANGED: 'TASK_STATUS_CHANGED',

  // User Domain Events
  USER_REGISTERED: 'USER_REGISTERED',
  USER_LOGGED_IN: 'USER_LOGGED_IN',

  // Notification Events
  NOTIFICATION_SENT: 'NOTIFICATION_SENT',
  NOTIFICATION_READ: 'NOTIFICATION_READ',

  // Chat & Group Communication Events
  MESSAGE_SENT: 'MESSAGE_SENT',
  GROUP_CREATED: 'GROUP_CREATED',
  GROUP_MEMBER_ADDED: 'GROUP_MEMBER_ADDED',
  GROUP_MEMBER_REMOVED: 'GROUP_MEMBER_REMOVED'
});

