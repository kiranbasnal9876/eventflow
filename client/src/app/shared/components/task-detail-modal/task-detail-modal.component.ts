import { Component, EventEmitter, Input, Output } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Task } from '../../../core/models/task.model';
import {
  formatStatusLabel,
  getActivityIcon,
  getPriorityBadgeClass,
  getStatusBadgeClass,
  isTaskOverdue,
} from '../../utils/task-ui.utils';

@Component({
  selector: 'app-task-detail-modal',
  standalone: true,
  imports: [DatePipe],
  template: `
    @if (isOpen) {
      <div class="modal-backdrop fade show"></div>
      <div
        class="modal fade show d-block"
        tabindex="-1"
        role="dialog"
        aria-modal="true"
        (click)="onBackdropClick($event)"
      >
        <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header bg-light">
              <div class="d-flex align-items-center gap-2">
                <span class="badge bg-dark-subtle text-dark font-monospace">
                  #{{ task?.id }}
                </span>
                <h5 class="modal-title fw-semibold mb-0">
                  {{ task?.title || 'Task Details' }}
                </h5>
              </div>
              <button
                type="button"
                class="btn-close"
                aria-label="Close"
                (click)="closed.emit()"
              ></button>
            </div>

            <div class="modal-body">
              @if (loading) {
                <div class="text-center py-5">
                  <div class="spinner-border text-primary" role="status"></div>
                  <p class="text-muted mt-2 mb-0">Loading task activity and details...</p>
                </div>
              } @else if (task) {
                <div class="d-flex flex-wrap gap-2 mb-3">
                  <span class="badge" [class]="statusClass(task.status)">
                    {{ formatStatus(task.status) }}
                  </span>
                  <span class="badge text-uppercase" [class]="priorityClass(task.priority)">
                    {{ task.priority }} Priority
                  </span>
                  @if (overdue(task.due_date, task.status)) {
                    <span class="badge text-bg-danger">
                      <i class="bi bi-clock-history me-1"></i>Overdue
                    </span>
                  }
                </div>

                <div class="card bg-light border-0 mb-3">
                  <div class="card-body">
                    <h6 class="text-uppercase text-muted small fw-bold mb-2">Description</h6>
                    <p class="mb-0 text-body">
                      {{ task.description || 'No description provided for this task.' }}
                    </p>
                  </div>
                </div>

                <div class="row g-3 mb-4">
                  <div class="col-md-4">
                    <div class="border rounded p-3 h-100">
                      <div class="text-muted small mb-1">Created By</div>
                      <div class="fw-semibold">{{ task.creator.name }}</div>
                      <div class="text-muted small">{{ task.creator.email }}</div>
                    </div>
                  </div>
                  <div class="col-md-4">
                    <div class="border rounded p-3 h-100">
                      <div class="text-muted small mb-1">Deadline</div>
                      <div class="fw-semibold">
                        {{ task.due_date ? (task.due_date | date: 'mediumDate') : 'No deadline' }}
                      </div>
                      <div class="text-muted small">
                        Created {{ task.created_at | date: 'short' }}
                      </div>
                    </div>
                  </div>
                  <div class="col-md-4">
                    <div class="border rounded p-3 h-100">
                      <div class="text-muted small mb-1">Assignees</div>
                      @if (task.assignees.length === 0) {
                        <span class="text-muted small">Unassigned</span>
                      } @else {
                        <div class="d-flex flex-wrap gap-1 mt-1">
                          @for (a of task.assignees; track a.id) {
                            <span class="badge bg-primary-subtle text-primary">
                              <i class="bi bi-person me-1"></i>{{ a.name }}
                            </span>
                          }
                        </div>
                      }
                    </div>
                  </div>
                </div>

                <h6 class="fw-bold d-flex align-items-center gap-2 mb-3">
                  <i class="bi bi-clock-history text-primary"></i>
                  <span>Task Audit Activity Trail</span>
                  <span class="badge bg-secondary-subtle text-secondary">
                    {{ task.activities?.length || 0 }}
                  </span>
                </h6>

                @if (!task.activities || task.activities.length === 0) {
                  <div class="text-muted small border rounded p-3 text-center bg-light">
                    No activity events recorded yet.
                  </div>
                } @else {
                  <div class="list-group list-group-flush border rounded">
                    @for (act of task.activities; track act.id) {
                      <div class="list-group-item d-flex justify-content-between align-items-start gap-3">
                        <div class="d-flex align-items-start gap-2">
                          <i class="bi fs-5 mt-1" [class]="activityIcon(act.action)"></i>
                          <div>
                            <div class="fw-semibold small">
                              {{ act.action }}
                              @if (act.user?.name) {
                                <span class="fw-normal text-muted">by {{ act.user?.name }}</span>
                              }
                            </div>
                            <div class="text-muted small font-monospace">
                              {{ formatDetails(act.details) }}
                            </div>
                          </div>
                        </div>
                        <small class="text-muted text-nowrap">
                          {{ act.created_at | date: 'short' }}
                        </small>
                      </div>
                    }
                  </div>
                }
              }
            </div>

            <div class="modal-footer bg-light">
              @if (task) {
                <button
                  type="button"
                  class="btn btn-outline-primary"
                  (click)="editRequested.emit(task)"
                >
                  <i class="bi bi-pencil me-1"></i>Edit Task
                </button>
              }
              <button type="button" class="btn btn-secondary" (click)="closed.emit()">
                Close
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class TaskDetailModalComponent {
  @Input() isOpen = false;
  @Input() task: Task | null = null;
  @Input() loading = false;

  @Output() closed = new EventEmitter<void>();
  @Output() editRequested = new EventEmitter<Task>();

  readonly statusClass = getStatusBadgeClass;
  readonly formatStatus = formatStatusLabel;
  readonly priorityClass = getPriorityBadgeClass;
  readonly activityIcon = getActivityIcon;
  readonly overdue = isTaskOverdue;

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }

  formatDetails(details: Record<string, unknown>): string {
    if (!details) return '';
    const entries = Object.entries(details).filter(([k]) => k !== 'eventId');
    if (entries.length === 0) return 'Event recorded';
    return entries
      .map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join(' | ');
  }
}

