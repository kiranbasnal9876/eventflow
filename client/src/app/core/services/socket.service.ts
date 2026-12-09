import { Injectable, OnDestroy, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../../environments/environment';
import { AppNotification } from '../models/notification.model';
import {
  RealtimeChatMessageEvent,
  RealtimeGroupEvent,
  RealtimePresenceEvent,
  RealtimeTypingEvent,
} from '../models/chat.model';

export type SocketConnectionStatus = 'connected' | 'connecting' | 'disconnected';

export interface RealtimeTaskEvent {
  taskId: number;
  title?: string;
  status?: string;
  priority?: string;
  previousStatus?: string;
  currentStatus?: string;
}

@Injectable({
  providedIn: 'root',
})
export class SocketService implements OnDestroy {
  private socket: Socket | null = null;

  readonly connectionStatus = signal<SocketConnectionStatus>('disconnected');
  readonly socketId = signal<string | null>(null);

  readonly notificationReceived$ = new Subject<AppNotification>();
  readonly taskCreated$ = new Subject<RealtimeTaskEvent>();
  readonly taskUpdated$ = new Subject<RealtimeTaskEvent>();
  readonly taskDeleted$ = new Subject<{ taskId: number }>();

  // Chat & Group Communication Streams
  readonly chatMessage$ = new Subject<RealtimeChatMessageEvent>();
  readonly chatGroupUpdated$ = new Subject<RealtimeGroupEvent>();
  readonly chatTyping$ = new Subject<RealtimeTypingEvent>();
  readonly chatPresence$ = new Subject<RealtimePresenceEvent>();

  connect(token: string): void {
    if (this.socket?.connected) {
      return;
    }

    this.disconnect();
    this.connectionStatus.set('connecting');

    this.socket = io(environment.socketUrl, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 1500,
    });

    this.socket.on('connect', () => {
      this.connectionStatus.set('connected');
      this.socketId.set(this.socket?.id ?? null);
    });

    this.socket.on('disconnect', () => {
      this.connectionStatus.set('disconnected');
      this.socketId.set(null);
    });

    this.socket.on('connect_error', () => {
      this.connectionStatus.set('disconnected');
    });

    this.socket.on('notification:new', (notification: AppNotification) => {
      this.notificationReceived$.next(notification);
    });

    this.socket.on('task:created', (payload: RealtimeTaskEvent) => {
      this.taskCreated$.next(payload);
    });

    this.socket.on('task:updated', (payload: RealtimeTaskEvent) => {
      this.taskUpdated$.next(payload);
    });

    this.socket.on('task:deleted', (payload: { taskId: number }) => {
      this.taskDeleted$.next(payload);
    });

    this.socket.on('chat:message', (payload: RealtimeChatMessageEvent) => {
      this.chatMessage$.next(payload);
    });

    this.socket.on('chat:group_updated', (payload: RealtimeGroupEvent) => {
      this.chatGroupUpdated$.next(payload);
    });

    this.socket.on('chat:typing', (payload: RealtimeTypingEvent) => {
      this.chatTyping$.next(payload);
    });

    this.socket.on('chat:presence', (payload: RealtimePresenceEvent) => {
      this.chatPresence$.next(payload);
    });
  }

  subscribeToTask(taskId: number): void {
    this.socket?.emit('task:subscribe', taskId);
  }

  unsubscribeFromTask(taskId: number): void {
    this.socket?.emit('task:unsubscribe', taskId);
  }

  joinConversation(conversationId: number): void {
    this.socket?.emit('chat:join', conversationId);
  }

  leaveConversation(conversationId: number): void {
    this.socket?.emit('chat:leave', conversationId);
  }

  sendTyping(conversationId: number, userName: string, isTyping: boolean): void {
    this.socket?.emit('chat:typing', { conversationId, userName, isTyping });
  }

  disconnect(): void {
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.connectionStatus.set('disconnected');
    this.socketId.set(null);
  }

  ngOnDestroy(): void {
    this.disconnect();
  }
}
