import { Component, EventEmitter, Input, OnDestroy, OnInit, Output, inject, signal } from '@angular/core';
import { DatePipe, UpperCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subject, Subscription, debounceTime, distinctUntilChanged } from 'rxjs';
import { AuthService } from '../../../core/services/auth.service';
import { TaskService } from '../../../core/services/task.service';
import { SocketService } from '../../../core/services/socket.service';
import { NotificationService } from '../../../core/services/notification.service';
import { User } from '../../../core/models/auth.model';
import {
  Task,
  TaskFilters,
  TaskPagination,
  TaskPriority,
  TaskStatus,
} from '../../../core/models/task.model';
import { TaskModalComponent, TaskSaveEvent } from '../task-modal/task-modal.component';
import { TaskDetailModalComponent } from '../task-detail-modal/task-detail-modal.component';
import {
  formatStatusLabel,
  getPriorityBadgeClass,
  getStatusBadgeClass,
  isTaskOverdue,
} from '../../utils/task-ui.utils';

@Component({
  selector: 'app-task-workspace',
  standalone: true,
  imports: [
    DatePipe,
    UpperCasePipe,
    FormsModule,
    TaskModalComponent,
    TaskDetailModalComponent,
  ],
  template: `
    <div class="card border-0 shadow-sm">
      <div
        class="card-header bg-white py-3 d-flex flex-wrap justify-content-between align-items-center gap-2"
      >
        <div>
          <h5 class="mb-0 fw-bold">
            <i class="bi bi-kanban text-primary me-2"></i>Task Management
          </h5>
          <small class="text-muted">
            Updates stream automatically through Kafka &amp; Socket.IO
          </small>
        </div>
        <button
          type="button"
          class="btn btn-primary btn-sm px-3 py-2 d-inline-flex align-items-center gap-2"
          (click)="openCreateModal()"
        >
          <i class="bi bi-plus-lg"></i>
          <span>New Task</span>
        </button>
      </div>

      <!-- Filters Bar -->
      <div class="card-body border-bottom bg-light py-3">
        <div class="row g-2 align-items-center">
          <div class="col-md-4">
            <div class="input-group input-group-sm">
              <span class="input-group-text bg-white">
                <i class="bi bi-search text-muted"></i>
              </span>
              <input
                type="text"
                class="form-control"
                placeholder="Search title or description..."
                [ngModel]="searchTerm()"
                (ngModelChange)="onSearchChange($event)"
              />
            </div>
          </div>

          <div class="col-6 col-md-2">
            <select
              class="form-select form-select-sm"
              [ngModel]="statusFilter()"
              (ngModelChange)="onStatusFilterChange($event)"
            >
              <option value="">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="in_progress">In Progress</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          <div class="col-6 col-md-2">
            <select
              class="form-select form-select-sm"
              [ngModel]="priorityFilter()"
              (ngModelChange)="onPriorityFilterChange($event)"
            >
              <option value="">All Priorities</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>

          <div class="col-auto">
            <div class="form-check form-switch mb-0">
              <input
                id="assignedToMeSwitch"
                type="checkbox"
                class="form-check-input"
                [checked]="assignedToMeOnly()"
                (change)="toggleAssignedToMe()"
              />
              <label for="assignedToMeSwitch" class="form-check-label small fw-medium">
                Assigned to me
              </label>
            </div>
          </div>

          @if (hasActiveFilters()) {
            <div class="col-auto ms-auto">
              <button
                type="button"
                class="btn btn-link btn-sm text-decoration-none p-0"
                (click)="resetFilters()"
              >
                <i class="bi bi-x-circle me-1"></i>Clear filters
              </button>
            </div>
          }
        </div>
      </div>

      <!-- Tasks Table -->
      <div class="table-responsive">
        @if (loading()) {
          <div class="text-center py-5">
            <div class="spinner-border text-primary" role="status"></div>
            <p class="text-muted small mt-2 mb-0">Loading tasks...</p>
          </div>
        } @else if (errorMessage()) {
          <div class="p-4">
            <div class="alert alert-danger mb-0 d-flex justify-content-between align-items-center">
              <span>{{ errorMessage() }}</span>
              <button type="button" class="btn btn-sm btn-outline-danger" (click)="loadTasks()">
                Retry
              </button>
            </div>
          </div>
        } @else if (tasks().length === 0) {
          <div class="text-center py-5 px-3">
            <i class="bi bi-inbox fs-1 text-muted d-block mb-2"></i>
            <h6 class="fw-semibold text-dark">No tasks found</h6>
            <p class="text-muted small mb-3">
              Create a new task or adjust your filters to see matching items.
            </p>
            <button type="button" class="btn btn-primary btn-sm" (click)="openCreateModal()">
              <i class="bi bi-plus-lg me-1"></i>Create First Task
            </button>
          </div>
        } @else {
          <table class="table table-hover align-middle mb-0">
            <thead class="table-light">
              <tr class="small text-uppercase text-muted">
                <th class="ps-3">Task</th>
                <th>Status</th>
                <th>Priority</th>
                <th>Assignees</th>
                @if (!compact) {
                  <th>Deadline</th>
                }
                <th class="text-end pe-3">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (task of tasks(); track task.id) {
                <tr>
                  <td class="ps-3" style="min-width: 220px">
                    <button
                      type="button"
                      class="btn btn-link p-0 text-start text-decoration-none fw-semibold text-dark"
                      (click)="openDetailModal(task.id)"
                    >
                      <span class="text-muted font-monospace small me-1">#{{ task.id }}</span>
                      {{ task.title }}
                    </button>
                    @if (task.description) {
                      <div class="text-muted small text-truncate" style="max-width: 280px">
                        {{ task.description }}
                      </div>
                    }
                    @if (overdue(task.due_date, task.status)) {
                      <span class="badge text-bg-danger mt-1" style="font-size: 0.68rem">
                        Overdue
                      </span>
                    }
                  </td>

                  <td style="min-width: 145px">
                    <select
                      class="form-select form-select-sm fw-medium"
                      [class.border-warning]="task.status === 'pending'"
                      [class.border-primary]="task.status === 'in_progress'"
                      [class.border-success]="task.status === 'completed'"
                      [ngModel]="task.status"
                      (ngModelChange)="quickChangeStatus(task, $event)"
                    >
                      <option value="pending">Pending</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="archived">Archived</option>
                    </select>
                  </td>

                  <td>
                    <span class="badge text-uppercase" [class]="priorityClass(task.priority)">
                      {{ task.priority | uppercase }}
                    </span>
                  </td>

                  <td style="min-width: 150px">
                    @if (!task.assignees || task.assignees.length === 0) {
                      <span class="text-muted small">Unassigned</span>
                    } @else {
                      <div class="d-flex flex-wrap gap-1">
                        @for (assignee of task.assignees.slice(0, 2); track assignee.id) {
                          <span class="badge bg-secondary-subtle text-dark fw-normal">
                            {{ assignee.name }}
                          </span>
                        }
                        @if (task.assignees.length > 2) {
                          <span class="badge bg-dark-subtle text-dark">
                            +{{ task.assignees.length - 2 }}
                          </span>
                        }
                      </div>
                    }
                  </td>

                  @if (!compact) {
                    <td class="small text-muted text-nowrap">
                      {{ task.due_date ? (task.due_date | date: 'mediumDate') : '—' }}
                    </td>
                  }

                  <td class="text-end pe-3 text-nowrap">
                    <div class="btn-group btn-group-sm">
                      <button
                        type="button"
                        class="btn btn-outline-secondary"
                        title="View Activity & Details"
                        (click)="openDetailModal(task.id)"
                      >
                        <i class="bi bi-eye"></i>
                      </button>
                      <button
                        type="button"
                        class="btn btn-outline-primary"
                        title="Edit Task"
                        (click)="openEditModal(task)"
                      >
                        <i class="bi bi-pencil"></i>
                      </button>
                      <button
                        type="button"
                        class="btn btn-outline-danger"
                        title="Delete Task"
                        (click)="taskToDelete.set(task)"
                      >
                        <i class="bi bi-trash"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        }
      </div>

      <!-- Pagination Footer -->
      @if (pagination().total > 0) {
        <div
          class="card-footer bg-white d-flex flex-wrap justify-content-between align-items-center gap-2 py-2 px-3"
        >
          <small class="text-muted">
            Page {{ pagination().page }} of {{ pagination().totalPages || 1 }} ({{
              pagination().total
            }}
            total tasks)
          </small>
          <div class="btn-group btn-group-sm">
            <button
              type="button"
              class="btn btn-outline-secondary"
              [disabled]="pagination().page <= 1"
              (click)="goToPage(pagination().page - 1)"
            >
              <i class="bi bi-chevron-left"></i> Prev
            </button>
            <button
              type="button"
              class="btn btn-outline-secondary"
              [disabled]="pagination().page >= pagination().totalPages"
              (click)="goToPage(pagination().page + 1)"
            >
              Next <i class="bi bi-chevron-right"></i>
            </button>
          </div>
        </div>
      }
    </div>

    <!-- Create / Edit Modal -->
    <app-task-modal
      [isOpen]="modalOpen()"
      [taskToEdit]="editingTask()"
      [users]="users()"
      [saving]="savingTask()"
      [errorMessage]="modalError()"
      (closed)="closeTaskModal()"
      (saved)="handleSaveTask($event)"
    ></app-task-modal>

    <!-- View Detail & Activity Modal -->
    <app-task-detail-modal
      [isOpen]="detailOpen()"
      [task]="detailTask()"
      [loading]="detailLoading()"
      (closed)="closeDetailModal()"
      (editRequested)="switchDetailToEdit($event)"
    ></app-task-detail-modal>

    <!-- Delete Confirmation Modal -->
    @if (taskToDelete()) {
      <div class="modal-backdrop fade show"></div>
      <div class="modal fade show d-block" tabindex="-1" role="dialog" aria-modal="true">
        <div class="modal-dialog modal-dialog-centered modal-sm">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header bg-danger text-white py-2">
              <h6 class="modal-title mb-0">
                <i class="bi bi-exclamation-triangle-fill me-2"></i>Delete Task
              </h6>
              <button
                type="button"
                class="btn-close btn-close-white"
                (click)="taskToDelete.set(null)"
              ></button>
            </div>
            <div class="modal-body small">
              Are you sure you want to delete task
              <strong>#{{ taskToDelete()?.id }} {{ taskToDelete()?.title }}</strong>? This action
              publishes a <code>TASK_DELETED</code> event and cannot be undone.
            </div>
            <div class="modal-footer bg-light py-2">
              <button
                type="button"
                class="btn btn-sm btn-secondary"
                [disabled]="deleting()"
                (click)="taskToDelete.set(null)"
              >
                Cancel
              </button>
              <button
                type="button"
                class="btn btn-sm btn-danger"
                [disabled]="deleting()"
                (click)="confirmDeleteTask()"
              >
                {{ deleting() ? 'Deleting...' : 'Delete' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class TaskWorkspaceComponent implements OnInit, OnDestroy {
  private readonly taskService = inject(TaskService);
  private readonly authService = inject(AuthService);
  private readonly socketService = inject(SocketService);
  private readonly notificationService = inject(NotificationService);

  @Input() pageSize = 10;
  @Input() compact = false;

  @Output() tasksMutated = new EventEmitter<void>();

  readonly tasks = signal<Task[]>([]);
  readonly users = signal<User[]>([]);
  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);
  readonly pagination = signal<TaskPagination>({
    total: 0,
    page: 1,
    limit: 10,
    totalPages: 1,
  });

  // Filters
  readonly searchTerm = signal('');
  readonly statusFilter = signal<TaskStatus | ''>('');
  readonly priorityFilter = signal<TaskPriority | ''>('');
  readonly assignedToMeOnly = signal(false);
  readonly currentPage = signal(1);

  // Modals state
  readonly modalOpen = signal(false);
  readonly editingTask = signal<Task | null>(null);
  readonly savingTask = signal(false);
  readonly modalError = signal<string | null>(null);

  readonly detailOpen = signal(false);
  readonly detailTask = signal<Task | null>(null);
  readonly detailLoading = signal(false);

  readonly taskToDelete = signal<Task | null>(null);
  readonly deleting = signal(false);

  readonly statusClass = getStatusBadgeClass;
  readonly formatStatus = formatStatusLabel;
  readonly priorityClass = getPriorityBadgeClass;
  readonly overdue = isTaskOverdue;

  private readonly searchSubject = new Subject<string>();
  private readonly subs = new Subscription();

  ngOnInit(): void {
    this.loadUsers();
    this.loadTasks();

    this.subs.add(
      this.searchSubject
        .pipe(debounceTime(300), distinctUntilChanged())
        .subscribe((term) => {
          this.searchTerm.set(term);
          this.currentPage.set(1);
          this.loadTasks();
        })
    );

    // Real-time Socket.IO refreshes
    this.subs.add(
      this.socketService.taskCreated$.subscribe(() => this.loadTasks(true))
    );
    this.subs.add(
      this.socketService.taskUpdated$.subscribe((evt) => {
        this.loadTasks(true);
        if (this.detailOpen() && this.detailTask()?.id === evt.taskId) {
          this.openDetailModal(evt.taskId);
        }
      })
    );
    this.subs.add(
      this.socketService.taskDeleted$.subscribe((evt) => {
        this.loadTasks(true);
        if (this.detailOpen() && this.detailTask()?.id === evt.taskId) {
          this.closeDetailModal();
        }
      })
    );
  }

  hasActiveFilters(): boolean {
    return Boolean(
      this.searchTerm() ||
        this.statusFilter() ||
        this.priorityFilter() ||
        this.assignedToMeOnly()
    );
  }

  onSearchChange(value: string): void {
    this.searchSubject.next(value);
  }

  onStatusFilterChange(status: TaskStatus | ''): void {
    this.statusFilter.set(status);
    this.currentPage.set(1);
    this.loadTasks();
  }

  onPriorityFilterChange(priority: TaskPriority | ''): void {
    this.priorityFilter.set(priority);
    this.currentPage.set(1);
    this.loadTasks();
  }

  toggleAssignedToMe(): void {
    this.assignedToMeOnly.update((v) => !v);
    this.currentPage.set(1);
    this.loadTasks();
  }

  resetFilters(): void {
    this.searchTerm.set('');
    this.statusFilter.set('');
    this.priorityFilter.set('');
    this.assignedToMeOnly.set(false);
    this.currentPage.set(1);
    this.loadTasks();
  }

  goToPage(page: number): void {
    this.currentPage.set(page);
    this.loadTasks();
  }

  loadUsers(): void {
    this.authService.listUsers().subscribe({
      next: (res) => this.users.set(res.data.users),
      error: () => {
        // Non-fatal
      },
    });
  }

  loadTasks(silent = false): void {
    if (!silent) {
      this.loading.set(true);
    }
    this.errorMessage.set(null);

    const filters: TaskFilters = {
      status: this.statusFilter(),
      priority: this.priorityFilter(),
      search: this.searchTerm(),
      assigned_to: this.assignedToMeOnly()
        ? this.authService.currentUser()?.id ?? null
        : null,
      page: this.currentPage(),
      limit: this.pageSize,
    };

    this.taskService.getTasks(filters).subscribe({
      next: (res) => {
        this.tasks.set(res.data.tasks);
        this.pagination.set(res.data.pagination);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(
          err.error?.error?.message || 'Failed to load tasks from API service.'
        );
      },
    });
  }

  quickChangeStatus(task: Task, newStatus: TaskStatus): void {
    if (task.status === newStatus) return;
    this.taskService.updateTask(task.id, { status: newStatus }).subscribe({
      next: () => {
        this.notificationService.showFeedbackToast(
          'Task Updated',
          `Task #${task.id} moved to ${formatStatusLabel(newStatus)}`
        );
        this.loadTasks(true);
        this.tasksMutated.emit();
      },
      error: () => {
        this.loadTasks(true);
      },
    });
  }

  openCreateModal(): void {
    this.editingTask.set(null);
    this.modalError.set(null);
    this.modalOpen.set(true);
  }

  openEditModal(task: Task): void {
    this.editingTask.set(task);
    this.modalError.set(null);
    this.modalOpen.set(true);
  }

  closeTaskModal(): void {
    this.modalOpen.set(false);
    this.editingTask.set(null);
    this.modalError.set(null);
  }

  handleSaveTask(evt: TaskSaveEvent): void {
    this.savingTask.set(true);
    this.modalError.set(null);

    if (evt.mode === 'create' && evt.createDto) {
      this.taskService.createTask(evt.createDto).subscribe({
        next: (res) => {
          this.savingTask.set(false);
          this.closeTaskModal();
          this.notificationService.showFeedbackToast(
            'Task Created',
            `Task #${res.data.task.id} created & published to Kafka`
          );
          this.loadTasks();
          this.tasksMutated.emit();
        },
        error: (err) => {
          this.savingTask.set(false);
          this.modalError.set(err.error?.error?.message || 'Failed to create task.');
        },
      });
    } else if (evt.mode === 'edit' && evt.taskId && evt.updateDto) {
      const taskId = evt.taskId;
      this.taskService.updateTask(taskId, evt.updateDto).subscribe({
        next: () => {
          this.taskService.replaceAssignees(taskId, evt.assigneeIds).subscribe({
            next: () => {
              this.savingTask.set(false);
              this.closeTaskModal();
              this.notificationService.showFeedbackToast(
                'Task Updated',
                `Task #${taskId} changes saved`
              );
              this.loadTasks(true);
              this.tasksMutated.emit();
            },
            error: (err) => {
              this.savingTask.set(false);
              this.modalError.set(
                err.error?.error?.message || 'Task updated, but assignee update failed.'
              );
            },
          });
        },
        error: (err) => {
          this.savingTask.set(false);
          this.modalError.set(err.error?.error?.message || 'Failed to update task.');
        },
      });
    }
  }

  openDetailModal(taskId: number): void {
    this.detailOpen.set(true);
    this.detailLoading.set(true);
    this.socketService.subscribeToTask(taskId);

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

  closeDetailModal(): void {
    const id = this.detailTask()?.id;
    if (id) {
      this.socketService.unsubscribeFromTask(id);
    }
    this.detailOpen.set(false);
    this.detailTask.set(null);
  }

  switchDetailToEdit(task: Task): void {
    this.closeDetailModal();
    this.openEditModal(task);
  }

  confirmDeleteTask(): void {
    const target = this.taskToDelete();
    if (!target) return;

    this.deleting.set(true);
    this.taskService.deleteTask(target.id).subscribe({
      next: () => {
        this.deleting.set(false);
        this.taskToDelete.set(null);
        this.notificationService.showFeedbackToast(
          'Task Deleted',
          `Task #${target.id} removed`
        );
        this.loadTasks(true);
        this.tasksMutated.emit();
      },
      error: () => {
        this.deleting.set(false);
      },
    });
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    this.searchSubject.complete();
  }
}

