export interface ActivityRecord {
  id: number;
  task_id: number;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
  task_title?: string;
  task_status?: string;
  task_priority?: string;
  user?: {
    id: number | null;
    name: string | null;
    email?: string | null;
  };
}

export interface StreamEventItem {
  eventType: string;
  entityId: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

