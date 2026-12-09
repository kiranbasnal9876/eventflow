export interface AppNotification {
  id: number;
  user_id: number;
  task_id: number | null;
  type: string;
  title: string;
  message: string;
  is_read: boolean;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  success: boolean;
  data: {
    unreadCount: number;
    notifications: AppNotification[];
  };
}

export interface LiveToast {
  id: string;
  title: string;
  message: string;
  type: string;
  taskId?: number | null;
  timestamp: string;
}

