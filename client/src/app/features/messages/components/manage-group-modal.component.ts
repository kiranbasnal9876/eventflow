import { Component, EventEmitter, Input, OnChanges, Output, SimpleChanges, signal } from '@angular/core';
import { UpperCasePipe } from '@angular/common';
import { User } from '../../../core/models/auth.model';
import { Conversation } from '../../../core/models/chat.model';

@Component({
  selector: 'app-manage-group-modal',
  standalone: true,
  imports: [UpperCasePipe],
  template: `
    @if (isOpen && conversation) {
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
                <i class="bi bi-gear-fill text-primary me-2"></i>
                Manage Group: {{ conversation.name }}
              </h5>
              <button
                type="button"
                class="btn-close"
                [disabled]="busy"
                (click)="closed.emit()"
              ></button>
            </div>

            <div class="modal-body">
              @if (errorMessage) {
                <div class="alert alert-danger py-2 small">{{ errorMessage }}</div>
              }

              <h6 class="fw-bold small text-uppercase text-muted mb-2">
                Current Members ({{ conversation.members.length }})
              </h6>
              <div class="list-group mb-4">
                @for (m of conversation.members; track m.id) {
                  <div
                    class="list-group-item d-flex justify-content-between align-items-center py-2"
                  >
                    <div>
                      <div class="fw-medium small">
                        {{ m.name }}
                        <span class="badge bg-light text-dark border ms-1">
                          {{ m.role | uppercase }}
                        </span>
                        @if (m.id === conversation.created_by) {
                          <span class="badge bg-primary-subtle text-primary ms-1">Owner</span>
                        }
                      </div>
                      <small class="text-muted">{{ m.email }}</small>
                    </div>
                    @if (m.id !== conversation.created_by) {
                      <button
                        type="button"
                        class="btn btn-outline-danger btn-sm"
                        [disabled]="busy"
                        (click)="removeMember.emit(m.id)"
                      >
                        <i class="bi bi-person-dash me-1"></i>Remove
                      </button>
                    }
                  </div>
                }
              </div>

              <h6 class="fw-bold small text-uppercase text-muted mb-2">Add New Members</h6>
              @if (nonMembers.length === 0) {
                <div class="border rounded p-3 text-center text-muted small bg-light">
                  All registered users are already in this group.
                </div>
              } @else {
                <div class="border rounded p-2 bg-light mb-3" style="max-height: 170px; overflow-y: auto">
                  @for (u of nonMembers; track u.id) {
                    <label
                      class="d-flex align-items-center justify-content-between p-2 mb-1 rounded border bg-white cursor-pointer"
                    >
                      <div class="d-flex align-items-center gap-2">
                        <input
                          type="checkbox"
                          class="form-check-input mt-0"
                          [checked]="selectedToAdd().includes(u.id)"
                          (change)="toggleAdd(u.id)"
                        />
                        <div>
                          <div class="fw-medium small">{{ u.name }}</div>
                          <div class="text-muted" style="font-size: 0.72rem">{{ u.email }}</div>
                        </div>
                      </div>
                      <span class="badge bg-secondary-subtle text-secondary text-uppercase">
                        {{ u.role }}
                      </span>
                    </label>
                  }
                </div>
                <button
                  type="button"
                  class="btn btn-primary btn-sm w-100"
                  [disabled]="selectedToAdd().length === 0 || busy"
                  (click)="submitAdd()"
                >
                  <i class="bi bi-person-plus me-1"></i>
                  Add Selected ({{ selectedToAdd().length }})
                </button>
              }
            </div>

            <div class="modal-footer bg-light">
              <button
                type="button"
                class="btn btn-secondary btn-sm"
                [disabled]="busy"
                (click)="closed.emit()"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    }
  `,
})
export class ManageGroupModalComponent implements OnChanges {
  @Input() isOpen = false;
  @Input() conversation: Conversation | null = null;
  @Input() allUsers: User[] = [];
  @Input() busy = false;
  @Input() errorMessage: string | null = null;

  @Output() closed = new EventEmitter<void>();
  @Output() addMembers = new EventEmitter<number[]>();
  @Output() removeMember = new EventEmitter<number>();

  readonly selectedToAdd = signal<number[]>([]);

  get nonMembers(): User[] {
    if (!this.conversation) return [];
    const memberIds = new Set(this.conversation.members.map((m) => Number(m.id)));
    return this.allUsers.filter((u) => !memberIds.has(Number(u.id)));
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['isOpen'] || changes['conversation']) {
      this.selectedToAdd.set([]);
    }
  }

  toggleAdd(userId: number): void {
    const id = Number(userId);
    this.selectedToAdd.update((list) =>
      list.includes(id) ? list.filter((x) => x !== id) : [...list, id]
    );
  }

  submitAdd(): void {
    if (this.selectedToAdd().length > 0) {
      this.addMembers.emit(this.selectedToAdd());
    }
  }

  onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget && !this.busy) {
      this.closed.emit();
    }
  }
}

