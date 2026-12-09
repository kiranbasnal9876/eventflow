import { Component, inject } from '@angular/core';
import { DatePipe } from '@angular/common';
import { NotificationService } from '../../../core/services/notification.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [DatePipe],
  template: `
    <div
      class="toast-container position-fixed top-0 end-0 p-3"
      style="z-index: 1090"
      aria-live="polite"
      aria-atomic="true"
    >
      @for (toast of notificationService.toasts(); track toast.id) {
        <div
          class="toast show border-0 shadow-lg mb-2"
          role="alert"
          aria-live="assertive"
          aria-atomic="true"
        >
          <div class="toast-header bg-dark text-white border-0">
            <i
              class="bi me-2"
              [class.bi-bell-fill]="toast.type !== 'INFO'"
              [class.text-warning]="toast.type === 'TASK_ASSIGNED'"
              [class.text-info]="toast.type === 'STATUS_UPDATED'"
              [class.bi-check-circle-fill]="toast.type === 'INFO'"
              [class.text-success]="toast.type === 'INFO'"
            ></i>
            <strong class="me-auto">{{ toast.title }}</strong>
            <small class="text-white-50">{{ toast.timestamp | date: 'shortTime' }}</small>
            <button
              type="button"
              class="btn-close btn-close-white ms-2"
              aria-label="Close"
              (click)="notificationService.dismissToast(toast.id)"
            ></button>
          </div>
          <div class="toast-body bg-white rounded-bottom">
            {{ toast.message }}
          </div>
        </div>
      }
    </div>
  `,
})
export class ToastContainerComponent {
  readonly notificationService = inject(NotificationService);
}

