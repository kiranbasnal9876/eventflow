import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { NotificationService } from '../../core/services/notification.service';
import { TaskService } from '../../core/services/task.service';
import { Task } from '../../core/models/task.model';
import { TaskDetailModalComponent } from '../../shared/components/task-detail-modal/task-detail-modal.component';

@Component({
  selector: 'app-notifications-page',
  standalone: true,
  imports: [DatePipe, TaskDetailModalComponent],
  template: `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
      <div>
        <h3 class="fw-bold mb-1">Notification Center</h3>
        <p class="text-muted small mb-0">
          Real-time alerts pushed from Kafka via Socket.IO &amp; persisted in PostgreSQL
        </p>
      </div>

      <div class="d-flex align-items-center gap-2">
        @if (notificationService.unreadCount() > 0) {
          <button type="button" class="btn btn-primary btn-sm" (click)="markAllRead()">
            <i class="bi bi-check2-all me-1"></i>Mark All Read
          </button>
        }
        <button type="button" class="btn btn-outline-secondary btn-sm" (click)="reload()">
          <i class="bi bi-arrow-clockwise me-1"></i>Refresh
        </button>
      </div>
    </div>

    <div class="btn-group mb-3">
      <button
        type="button"
        class="btn btn-sm"
        [class.btn-dark]="filterMode() === 'all'"
        [class.btn-outline-dark]="filterMode() !== 'all'"
        (click)="filterMode.set('all')"
      >
        All ({{ notificationService.notifications().length }})
      </button>
      <button
        type="button"
        class="btn btn-sm"
        [class.btn-dark]="filterMode() === 'unread'"
        [class.btn-outline-dark]="filterMode() !== 'unread'"
        (click)="filterMode.set('unread')"
      >
        Unread ({{ notificationService.unreadCount() }})
      </button>
    </div>

    <div class="card border-0 shadow-sm">
      @if (filteredNotifications().length === 0) {
        <div class="card-body text-center py-5 text-muted">
          <i class="bi bi-bell-slash fs-1 d-block mb-2"></i>
          <p class="mb-0 small">No notifications match the selected filter.</p>
        </div>
      } @else {
        <div class="list-group list-group-flush">
          @for (n of filteredNotifications(); track n.id) {
            <div
              class="list-group-item px-4 py-3 d-flex flex-wrap justify-content-between align-items-center gap-3"
              [class.bg-primary-subtle]="!n.is_read"
            >
              <div class="d-flex align-items-start gap-3">
                <div
                  class="rounded-circle d-flex align-items-center justify-content-center flex-shrink-0"
                  [class.bg-primary]="!n.is_read"
                  [class.text-white]="!n.is_read"
                  [class.bg-light]="n.is_read"
                  [class.text-muted]="n.is_read"
                  style="width: 38px; height: 38px"
                >
                  <i class="bi bi-bell-fill"></i>
                </div>
                <div>
                  <div class="d-flex align-items-center gap-2">
                    <span class="fw-semibold">{{ n.title }}</span>
                    <span class="badge bg-secondary-subtle text-secondary">{{ n.type }}</span>
                    @if (!n.is_read) {
                      <span class="badge text-bg-primary">New</span>
                    }
                  </div>
                  <p class="mb-1 small text-body">{{ n.message }}</p>
                  <small class="text-muted">{{ n.created_at | date: 'medium' }}</small>
                </div>
              </div>

              <div class="d-flex align-items-center gap-2">
                @if (n.task_id) {
                  <button
                    type="button"
                    class="btn btn-outline-secondary btn-sm"
                    (click)="inspectTask(n.task_id)"
                  >
                    <i class="bi bi-eye me-1"></i>View Task #{{ n.task_id }}
                  </button>
                }
                @if (!n.is_read) {
                  <button
                    type="button"
                    class="btn btn-outline-primary btn-sm"
                    (click)="markRead(n.id)"
                  >
                    Mark Read
                  </button>
                }
              </div>
            </div>
          }
        </div>
      }
    </div>

    <app-task-detail-modal
      [isOpen]="detailOpen()"
      [task]="detailTask()"
      [loading]="detailLoading()"
      (closed)="detailOpen.set(false)"
    ></app-task-detail-modal>
  `,
})
export class NotificationsPageComponent {
  readonly notificationService = inject(NotificationService);
  private readonly authService = inject(AuthService);
  private readonly taskService = inject(TaskService);

  readonly filterMode = signal<'all' | 'unread'>('all');
  readonly detailOpen = signal(false);
  readonly detailTask = signal<Task | null>(null);
  readonly detailLoading = signal(false);

  readonly filteredNotifications = computed(() => {
    const items = this.notificationService.notifications();
    return this.filterMode() === 'unread' ? items.filter((n) => !n.is_read) : items;
  });

  reload(): void {
    const userId = this.authService.currentUser()?.id;
    if (!userId) return;
    this.notificationService.loadUserNotifications(userId).subscribe();
  }

  markRead(id: number): void {
    this.notificationService.markAsRead(id).subscribe();
  }

  markAllRead(): void {
    const userId = this.authService.currentUser()?.id;
    if (!userId) return;
    this.notificationService.markAllAsRead(userId).subscribe();
  }

  inspectTask(taskId: number): void {
    this.detailOpen.set(true);
    this.detailLoading.set(true);
    this.taskService.getTaskById(taskId).subscribe({
      next: (res) => {
        this.detailTask.set(res.data.task);
        this.detailLoading.set(false);
      },
      error: () => {
        this.detailLoading.set(false);
      },
    });
  }
}

