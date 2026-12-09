import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { User } from '../../../core/models/auth.model';

export interface CreateGroupSubmitEvent {
  name: string;
  description: string;
  memberIds: number[];
}

@Component({
  selector: 'app-create-group-modal',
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
        <div class="modal-dialog modal-dialog-centered modal-dialog-scrollable">
          <div class="modal-content border-0 shadow-lg">
            <div class="modal-header bg-light">
              <h5 class="modal-title fw-semibold">
                <i class="bi bi-people-fill text-primary me-2"></i>Create Communication Group
              </h5>
              <button
                type="button"
                class="btn-close"
                [disabled]="saving"
                (click)="closed.emit()"
              ></button>
            </div>

            <form [formGroup]="form" (ngSubmit)="onSubmit()">
              <div class="modal-body">
                @if (errorMessage) {
                  <div class="alert alert-danger py-2 small">{{ errorMessage }}</div>
                }

                <div class="mb-3">
                  <label for="groupName" class="form-label fw-medium small">
                    Group Name <span class="text-danger">*</span>
                  </label>
                  <input
                    id="groupName"
                    type="text"
                    class="form-control"
                    formControlName="name"
                    placeholder="e.g., Kafka Operations Team"
                    [class.is-invalid]="nameInvalid"
                  />
                  @if (nameInvalid) {
                    <div class="invalid-feedback">
                      Group name must be at least 2 characters.
                    </div>
                  }
                </div>

                <div class="mb-3">
                  <label for="groupDesc" class="form-label fw-medium small">Description</label>
                  <input
                    id="groupDesc"
                    type="text"
                    class="form-control"
                    formControlName="description"
                    placeholder="Optional purpose or channel topic"
                  />
                </div>

                <div>
                  <label class="form-label fw-medium small d-flex justify-content-between">
                    <span>Add Members</span>
                    <span class="badge bg-primary-subtle text-primary">
                      {{ selectedIds().length }} selected
                    </span>
                  </label>
                  <div class="border rounded p-2 bg-light" style="max-height: 200px; overflow-y: auto">
                    @for (u of availableUsers; track u.id) {
                      <label
                        class="d-flex align-items-center justify-content-between p-2 mb-1 rounded border bg-white cursor-pointer"
                        [class.border-primary]="isSelected(u.id)"
                      >
                        <div class="d-flex align-items-center gap-2 text-truncate">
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
                        </div>
                        <span class="badge bg-secondary-subtle text-secondary text-uppercase">
                          {{ u.role }}
                        </span>
                      </label>
                    } @empty {
                      <div class="text-center text-muted small py-3">No other users found.</div>
                    }
                  </div>
                </div>
              </div>

              <div class="modal-footer bg-light">
                <button
                  type="button"
                  class="btn btn-outline-secondary btn-sm"
                  [disabled]="saving"
                  (click)="closed.emit()"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  class="btn btn-primary btn-sm px-3"
                  [disabled]="form.invalid || saving"
                >
                  {{ saving ? 'Creating...' : 'Create Group' }}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    }
  `,
})
export class CreateGroupModalComponent implements OnChanges {
  private readonly fb = inject(FormBuilder);

  @Input() isOpen = false;
  @Input() users: User[] = [];
  @Input() currentUserId: number | null = null;
  @Input() saving = false;
  @Input() errorMessage: string | null = null;

  @Output() closed = new EventEmitter<void>();
  @Output() submitted = new EventEmitter<CreateGroupSubmitEvent>();

  readonly selectedIds = signal<number[]>([]);

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(150)]],
    description: ['', [Validators.maxLength(500)]],
  });

  get availableUsers(): User[] {
    return this.users.filter((u) => Number(u.id) !== Number(this.currentUserId));
  }

  get nameInvalid(): boolean {
    const c = this.form.controls.name;
    return c.invalid && (c.dirty || c.touched);
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] && this.isOpen) {
      this.form.reset({ name: '', description: '' });
      this.selectedIds.set([]);
    }
  }

  isSelected(userId: number): boolean {
    return this.selectedIds().includes(Number(userId));
  }

  toggleUser(userId: number): void {
    const id = Number(userId);
    this.selectedIds.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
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
    this.submitted.emit({
      name: raw.name.trim(),
      description: raw.description.trim(),
      memberIds: this.selectedIds(),
    });
  }
}

