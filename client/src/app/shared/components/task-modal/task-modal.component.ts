import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges,
  inject,
  signal,
} from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { User } from '../../../core/models/auth.model';
import {
  CreateTaskDto,
  Task,
  TaskPriority,
  TaskStatus,
  UpdateTaskDto,
} from '../../../core/models/task.model';
import { toDateInputValue, toIsoEndOfDay } from '../../utils/task-ui.utils';

export interface TaskSaveEvent {
  mode: 'create' | 'edit';
  taskId?: number;
  createDto?: CreateTaskDto;
  updateDto?: UpdateTaskDto;
  assigneeIds: number[];
}

@Component({
  selector: 'app-task-modal',
  standalone: true,
  imports: [ReactiveFormsModule],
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
              <h5 class="modal-title fw-semibold">
                <i
                  class="bi me-2 text-primary"
                  [class.bi-plus-square-fill]="!taskToEdit"
                  [class.bi-pencil-square]="!!taskToEdit"
                ></i>
                {{ taskToEdit ? 'Edit Task #' + taskToEdit.id : 'Create New Task' }}
              </h5>
              <button
                type="button"
                class="btn-close"
                aria-label="Close"
                [disabled]="saving"
                (click)="closed.emit()"
              ></button>
            </div>

            <form [formGroup]="form" (ngSubmit)="onSubmit()">
              <div class="modal-body">
                @if (errorMessage) {
                  <div class="alert alert-danger py-2 d-flex align-items-center gap-2">
                    <i class="bi bi-exclamation-triangle-fill"></i>
                    <span>{{ errorMessage }}</span>
                  </div>
                }

                <div class="mb-3">
                  <label for="taskTitle" class="form-label fw-medium">
                    Task Title <span class="text-danger">*</span>
                  </label>
                  <input
                    id="taskTitle"
                    type="text"
                    class="form-control"
                    formControlName="title"
                    placeholder="e.g., Implement Kafka Dead Letter Replay Worker"
                    [class.is-invalid]="titleInvalid"
                  />
                  @if (titleInvalid) {
                    <div class="invalid-feedback">
                      Title is required and must be at least 3 characters.
                    </div>
                  }
                </div>

                <div class="mb-3">
                  <label for="taskDescription" class="form-label fw-medium">Description</label>
                  <textarea
                    id="taskDescription"
                    rows="3"
                    class="form-control"
                    formControlName="description"
                    placeholder="Describe deliverables, acceptance criteria, or technical notes..."
                  ></textarea>
                </div>

                <div class="row g-3 mb-3">
                  <div class="col-md-4">
                    <label for="taskStatus" class="form-label fw-medium">Status</label>
                    <select id="taskStatus" class="form-select" formControlName="status">
                      <option value="pending">Pending</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="archived">Archived</option>
                    </select>
                  </div>

                  <div class="col-md-4">
                    <label for="taskPriority" class="form-label fw-medium">Priority</label>
                    <select id="taskPriority" class="form-select" formControlName="priority">
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="urgent">Urgent</option>
                    </select>
                  </div>

                  <div class="col-md-4">
                    <label for="taskDueDate" class="form-label fw-medium">Deadline</label>
                    <input
                      id="taskDueDate"
                      type="date"
                      class="form-control"
                      formControlName="due_date"
                    />
                  </div>
                </div>

                <div>
                  <label class="form-label fw-medium d-flex justify-content-between align-items-center">
                    <span>Assign Team Members</span>
                    <span class="badge bg-primary-subtle text-primary">
                      {{ selectedUserIds().length }} selected
                    </span>
                  </label>
                  @if (users.length === 0) {
                    <div class="text-muted small border rounded p-3 bg-light">
                      No team members available.
                    </div>
                  } @else {
                    <div class="border rounded p-2 bg-light" style="max-height: 170px; overflow-y: auto">
                      <div class="row g-2">
                        @for (u of users; track u.id) {
                          <div class="col-sm-6">
                            <label
                              class="d-flex align-items-center gap-2 p-2 rounded border bg-white cursor-pointer"
                              [class.border-primary]="isSelected(u.id)"
                            >
                              <input
                                type="checkbox"
                                class="form-check-input mt-0"
                                [checked]="isSelected(u.id)"
                                (change)="toggleUser(u.id)"
                              />
                              <div class="text-truncate">
                                <div class="fw-medium small text-truncate">{{ u.name }}</div>
                                <div class="text-muted" style="font-size: 0.72rem">{{ u.email }}</div>
                              </div>
                            </label>
                          </div>
                        }
                      </div>
                    </div>
                  }
                </div>
              </div>

              <div class="modal-footer bg-light">
                <button
                  type="button"
                  class="btn btn-outline-secondary"
                  [disabled]="saving"
                  (click)="closed.emit()"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  class="btn btn-primary d-inline-flex align-items-center gap-2"
                  [disabled]="form.invalid || saving"
                >
                  @if (saving) {
                    <span class="spinner-border spinner-border-sm" role="status"></span>
                    <span>Saving...</span>
                  } @else {
                    <i class="bi bi-check2-circle"></i>
                    <span>{{ taskToEdit ? 'Save Changes' : 'Create Task' }}</span>
                  }
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    }
  `,
})
export class TaskModalComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);

  @Input() isOpen = false;
  @Input() taskToEdit: Task | null = null;
  @Input() users: User[] = [];
  @Input() saving = false;
  @Input() errorMessage: string | null = null;

  @Output() closed = new EventEmitter<void>();
  @Output() saved = new EventEmitter<TaskSaveEvent>();

  readonly selectedUserIds = signal<number[]>([]);

  readonly form = this.fb.nonNullable.group({
    title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(255)]],
    description: [''],
    status: ['pending' as TaskStatus, Validators.required],
    priority: ['medium' as TaskPriority, Validators.required],
    due_date: [''],
  });

  get titleInvalid(): boolean {
    const ctrl = this.form.controls.title;
    return ctrl.invalid && (ctrl.dirty || ctrl.touched);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] || changes['taskToEdit']) {
      if (this.isOpen) {
        if (this.taskToEdit) {
          this.form.reset({
            title: this.taskToEdit.title,
            description: this.taskToEdit.description || '',
            status: this.taskToEdit.status,
            priority: this.taskToEdit.priority,
            due_date: toDateInputValue(this.taskToEdit.due_date),
          });
          this.selectedUserIds.set(
            (this.taskToEdit.assignees || []).map((u) => Number(u.id))
          );
        } else {
          this.form.reset({
            title: '',
            description: '',
            status: 'pending',
            priority: 'medium',
            due_date: '',
          });
          this.selectedUserIds.set([]);
        }
      }
    }
  }

  isSelected(userId: number): boolean {
    return this.selectedUserIds().includes(Number(userId));
  }

  toggleUser(userId: number): void {
    const numericId = Number(userId);
    this.selectedUserIds.update((list) =>
      list.includes(numericId)
        ? list.filter((id) => id !== numericId)
        : [...list, numericId]
    );
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget && !this.saving) {
      this.closed.emit();
    }
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    const raw = this.form.getRawValue();
    const isoDueDate = toIsoEndOfDay(raw.due_date);
    const assigneeIds = this.selectedUserIds();

    if (this.taskToEdit) {
      this.saved.emit({
        mode: 'edit',
        taskId: this.taskToEdit.id,
        updateDto: {
          title: raw.title.trim(),
          description: raw.description.trim(),
          status: raw.status,
          priority: raw.priority,
          due_date: isoDueDate,
        },
        assigneeIds,
      });
    } else {
      this.saved.emit({
        mode: 'create',
        createDto: {
          title: raw.title.trim(),
          description: raw.description.trim(),
          status: raw.status,
          priority: raw.priority,
          due_date: isoDueDate,
          assigned_to: assigneeIds,
        },
        assigneeIds,
      });
    }
  }
}

