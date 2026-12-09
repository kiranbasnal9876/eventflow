import { Injectable, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AppNotification,
  LiveToast,
  NotificationListResponse,
} from '../models/notification.model';

@Injectable({
  providedIn: 'root',
})
export class NotificationService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.notificationServiceUrl}/notifications`;

  readonly notifications = signal<AppNotification[]>([]);
  readonly unreadCount = signal<number>(0);
  readonly toasts = signal<LiveToast[]>([]);

  loadUserNotifications(userId: number): Observable<NotificationListResponse> {
    return this.http
      .get<NotificationListResponse>(`${this.baseUrl}/user/${userId}`)
      .pipe(
        tap((res) => {
          this.notifications.set(res.data.notifications);
          this.unreadCount.set(res.data.unreadCount);
        })
      );
  }

  markAsRead(notificationId: number): Observable<{ success: boolean; data: { notification: AppNotification } }> {
    return this.http
      .put<{ success: boolean; data: { notification: AppNotification } }>(
        `${this.baseUrl}/${notificationId}/read`,
        {}
      )
      .pipe(
        tap((res) => {
          const updated = res.data.notification;
          this.notifications.update((items) =>
            items.map((item) => (item.id === updated.id ? updated : item))
          );
          this.unreadCount.set(
            this.notifications().filter((item) => !item.is_read).length
          );
        })
      );
  }

  markAllAsRead(userId: number): Observable<{ success: boolean; message: string }> {
    return this.http
      .put<{ success: boolean; message: string }>(`${this.baseUrl}/user/${userId}/read-all`, {})
      .pipe(
        tap(() => {
          const now = new Date().toISOString();
          this.notifications.update((items) =>
            items.map((item) => ({ ...item, is_read: true, read_at: item.read_at || now }))
          );
          this.unreadCount.set(0);
        })
      );
  }

  pushRealtimeNotification(notification: AppNotification): void {
    this.notifications.update((items) => {
      if (items.some((item) => item.id === notification.id)) {
        return items;
      }
      return [notification, ...items];
    });
    if (!notification.is_read) {
      this.unreadCount.update((count) => count + 1);
    }

    const toastId = `${notification.id}-${Date.now()}`;
    const toast: LiveToast = {
      id: toastId,
      title: notification.title,
      message: notification.message,
      type: notification.type,
      taskId: notification.task_id,
      timestamp: notification.created_at,
    };

    this.toasts.update((list) => [toast, ...list].slice(0, 4));
    setTimeout(() => this.dismissToast(toastId), 5500);
  }

  showFeedbackToast(title: string, message: string, type = 'INFO'): void {
    const toastId = `local-${Date.now()}-${Math.random()}`;
    const toast: LiveToast = {
      id: toastId,
      title,
      message,
      type,
      timestamp: new Date().toISOString(),
    };
    this.toasts.update((list) => [toast, ...list].slice(0, 4));
    setTimeout(() => this.dismissToast(toastId), 4000);
  }

  dismissToast(toastId: string): void {
    this.toasts.update((list) => list.filter((t) => t.id !== toastId));
  }

  clear(): void {
    this.notifications.set([]);
    this.unreadCount.set(0);
    this.toasts.set([]);
  }
}

