import { TaskPriority, TaskStatus } from '../../core/models/task.model';

export function getStatusBadgeClass(status: string): string {
  switch (status as TaskStatus) {
    case 'completed':
      return 'text-bg-success';
    case 'in_progress':
      return 'text-bg-primary';
    case 'archived':
      return 'text-bg-secondary';
    case 'pending':
    default:
      return 'text-bg-warning';
  }
}

export function formatStatusLabel(status: string): string {
  switch (status) {
    case 'in_progress':
      return 'In Progress';
    case 'completed':
      return 'Completed';
    case 'archived':
      return 'Archived';
    case 'pending':
      return 'Pending';
    default:
      return status;
  }
}

export function getPriorityBadgeClass(priority: string): string {
  switch (priority as TaskPriority) {
    case 'urgent':
      return 'bg-danger-subtle text-danger border border-danger-subtle';
    case 'high':
      return 'bg-warning-subtle text-warning-emphasis border border-warning-subtle';
    case 'medium':
      return 'bg-info-subtle text-info-emphasis border border-info-subtle';
    case 'low':
    default:
      return 'bg-secondary-subtle text-secondary-emphasis border border-secondary-subtle';
  }
}

export function getActivityBadgeClass(action: string): string {
  switch (action) {
    case 'CREATED':
      return 'bg-success-subtle text-success';
    case 'STATUS_CHANGED':
      return 'bg-primary-subtle text-primary';
    case 'ASSIGNED':
      return 'bg-info-subtle text-info-emphasis';
    case 'DELETED':
      return 'bg-danger-subtle text-danger';
    case 'UPDATED':
    default:
      return 'bg-warning-subtle text-warning-emphasis';
  }
}

export function getActivityIcon(action: string): string {
  switch (action) {
    case 'CREATED':
      return 'bi-plus-circle-fill text-success';
    case 'STATUS_CHANGED':
      return 'bi-arrow-repeat text-primary';
    case 'ASSIGNED':
      return 'bi-person-plus-fill text-info';
    case 'DELETED':
      return 'bi-trash-fill text-danger';
    case 'UPDATED':
    default:
      return 'bi-pencil-square text-warning';
  }
}

export function isTaskOverdue(dueDate: string | null, status: string): boolean {
  if (!dueDate || status === 'completed' || status === 'archived') {
    return false;
  }
  return new Date(dueDate).getTime() < Date.now();
}

export function toDateInputValue(isoDate: string | null): string {
  if (!isoDate) return '';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString().slice(0, 10);
}

export function toIsoEndOfDay(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const parsed = new Date(`${dateStr}T18:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

