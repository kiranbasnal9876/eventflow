import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { DatePipe, UpperCasePipe } from '@angular/common';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { SocketService } from '../../core/services/socket.service';
import { NotificationService } from '../../core/services/notification.service';
import { ChatService } from '../../core/services/chat.service';
import { ToastContainerComponent } from '../../shared/components/toast-container/toast-container.component';

@Component({
  selector: 'app-main-layout',
  standalone: true,
  imports: [
    DatePipe,
    UpperCasePipe,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    ToastContainerComponent,
  ],
  templateUrl: './main-layout.component.html',
})
export class MainLayoutComponent implements OnInit, OnDestroy {
  readonly authService = inject(AuthService);
  readonly socketService = inject(SocketService);
  readonly notificationService = inject(NotificationService);
  readonly chatService = inject(ChatService);
  private readonly router = inject(Router);

  readonly mobileMenuOpen = signal(false);
  private subscriptions = new Subscription();

  ngOnInit(): void {
    const token = this.authService.token();
    const user = this.authService.currentUser();

    if (token) {
      this.socketService.connect(token);
      this.chatService.loadConversations().subscribe();
      this.chatService.loadOnlineUsers().subscribe();
    }

    if (user?.id) {
      this.loadNotifications(user.id);
    } else if (token) {
      this.subscriptions.add(
        this.authService.fetchProfile().subscribe({
          next: (res) => this.loadNotifications(res.data.user.id),
        })
      );
    }

    this.subscriptions.add(
      this.socketService.notificationReceived$.subscribe((notification) => {
        this.notificationService.pushRealtimeNotification(notification);
      })
    );

    this.subscriptions.add(
      this.socketService.chatMessage$.subscribe((evt) => {
        const myId = this.authService.currentUser()?.id;
        const shouldNotify = this.chatService.applyIncomingMessage(evt, myId);
        if (shouldNotify && !this.router.url.startsWith('/messages')) {
          const title =
            evt.conversationType === 'group'
              ? `${evt.conversationName} (${evt.message.sender.name})`
              : `Message from ${evt.message.sender.name}`;
          this.notificationService.showFeedbackToast(title, evt.message.content, 'TASK_ASSIGNED');
        }
      })
    );

    this.subscriptions.add(
      this.socketService.chatGroupUpdated$.subscribe(() => {
        this.chatService.loadConversations().subscribe();
      })
    );

    this.subscriptions.add(
      this.socketService.chatPresence$.subscribe((evt) => {
        this.chatService.updatePresence(evt.userId, evt.online);
      })
    );
  }

  private loadNotifications(userId: number): void {
    this.subscriptions.add(
      this.notificationService.loadUserNotifications(userId).subscribe({
        error: () => {
          // Non-fatal if notification service HTTP is temporarily offline
        },
      })
    );
  }

  markRead(notificationId: number): void {
    this.notificationService.markAsRead(notificationId).subscribe();
  }

  markAllRead(): void {
    const userId = this.authService.currentUser()?.id;
    if (!userId) return;
    this.notificationService.markAllAsRead(userId).subscribe();
  }

  logout(): void {
    this.socketService.disconnect();
    this.notificationService.clear();
    this.chatService.clear();
    this.authService.logout(true);
  }

  ngOnDestroy(): void {
    this.subscriptions.unsubscribe();
    this.socketService.disconnect();
  }
}
