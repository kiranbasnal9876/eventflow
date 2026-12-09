export interface AnalyticsOverview {
  totalTasks: number;
  totalUsers: number;
  tasksByStatus: {
    pending: number;
    in_progress: number;
    completed: number;
    archived: number;
  };
  tasksByPriority: {
    low: number;
    medium: number;
    high: number;
    urgent: number;
  };
}

