export type TaskStatus = 'pending' | 'in_progress' | 'completed' | 'archived';
export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';

export interface TaskUserRef {
  id: number;
  name: string;
  email?: string;
}

export interface TaskActivityItem {
  id: number;
  task_id?: number;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
  user?: TaskUserRef;
}

export interface Task {
  id: number;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  due_date: string | null;
  created_at: string;
  updated_at: string;
  creator: TaskUserRef;
  assignees: TaskUserRef[];
  activities?: TaskActivityItem[];
}

export interface TaskPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface TaskListResponse {
  success: boolean;
  data: {
    tasks: Task[];
    pagination: TaskPagination;
  };
}

export interface TaskFilters {
  status?: TaskStatus | '';
  priority?: TaskPriority | '';
  search?: string;
  assigned_to?: number | null;
  page?: number;
  limit?: number;
}

export interface CreateTaskDto {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  due_date?: string | null;
  assigned_to?: number[];
}

export interface UpdateTaskDto {
  title?: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  due_date?: string | null;
}

