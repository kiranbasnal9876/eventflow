import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  ChatMessage,
  Conversation,
  RealtimeChatMessageEvent,
} from '../models/chat.model';

@Injectable({
  providedIn: 'root',
})
export class ChatService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiServiceUrl}/chat`;
  private readonly notificationBaseUrl = `${environment.notificationServiceUrl}/notifications`;

  readonly conversations = signal<Conversation[]>([]);
  readonly activeConversationId = signal<number | null>(null);
  readonly onlineUserIds = signal<Set<number>>(new Set());

  readonly totalUnreadCount = computed(() =>
    this.conversations().reduce((sum, conv) => sum + (conv.unread_count || 0), 0)
  );

  loadConversations(): Observable<{ success: boolean; data: { conversations: Conversation[] } }> {
    return this.http
      .get<{ success: boolean; data: { conversations: Conversation[] } }>(
        `${this.baseUrl}/conversations`
      )
      .pipe(tap((res) => this.conversations.set(res.data.conversations)));
  }

  loadOnlineUsers(): Observable<{ success: boolean; data: { onlineUserIds: number[] } }> {
    return this.http
      .get<{ success: boolean; data: { onlineUserIds: number[] } }>(
        `${this.notificationBaseUrl}/online-users`
      )
      .pipe(tap((res) => this.onlineUserIds.set(new Set(res.data.onlineUserIds))));
  }

  openDirectConversation(
    targetUserId: number
  ): Observable<{ success: boolean; data: { conversation: Conversation } }> {
    return this.http
      .post<{ success: boolean; data: { conversation: Conversation } }>(
        `${this.baseUrl}/conversations/direct`,
        { target_user_id: targetUserId }
      )
      .pipe(tap((res) => this.upsertConversation(res.data.conversation)));
  }

  createGroup(payload: {
    name: string;
    description?: string;
    member_ids: number[];
  }): Observable<{ success: boolean; message: string; data: { conversation: Conversation } }> {
    return this.http
      .post<{ success: boolean; message: string; data: { conversation: Conversation } }>(
        `${this.baseUrl}/conversations/group`,
        payload
      )
      .pipe(tap((res) => this.upsertConversation(res.data.conversation)));
  }

  addGroupMembers(
    conversationId: number,
    userIds: number[]
  ): Observable<{ success: boolean; data: { conversation: Conversation } }> {
    return this.http
      .post<{ success: boolean; data: { conversation: Conversation } }>(
        `${this.baseUrl}/conversations/${conversationId}/members`,
        { user_ids: userIds }
      )
      .pipe(tap((res) => this.upsertConversation(res.data.conversation)));
  }

  removeGroupMember(
    conversationId: number,
    userId: number
  ): Observable<{ success: boolean; data: { conversation: Conversation } }> {
    return this.http
      .delete<{ success: boolean; data: { conversation: Conversation } }>(
        `${this.baseUrl}/conversations/${conversationId}/members/${userId}`
      )
      .pipe(tap((res) => this.upsertConversation(res.data.conversation)));
  }

  getMessages(
    conversationId: number,
    limit = 60
  ): Observable<{ success: boolean; data: { messages: ChatMessage[] } }> {
    return this.http.get<{ success: boolean; data: { messages: ChatMessage[] } }>(
      `${this.baseUrl}/conversations/${conversationId}/messages?limit=${limit}`
    );
  }

  sendMessage(
    conversationId: number,
    content: string
  ): Observable<{ success: boolean; data: { message: ChatMessage } }> {
    return this.http.post<{ success: boolean; data: { message: ChatMessage } }>(
      `${this.baseUrl}/conversations/${conversationId}/messages`,
      { content }
    );
  }

  markAsRead(conversationId: number): Observable<{ success: boolean }> {
    return this.http
      .put<{ success: boolean }>(`${this.baseUrl}/conversations/${conversationId}/read`, {})
      .pipe(
        tap(() => {
          this.conversations.update((list) =>
            list.map((c) =>
              Number(c.id) === Number(conversationId) ? { ...c, unread_count: 0 } : c
            )
          );
        })
      );
  }

  upsertConversation(conv: Conversation): void {
    this.conversations.update((list) => {
      const exists = list.some((c) => Number(c.id) === Number(conv.id));
      const updated = exists
        ? list.map((c) => (Number(c.id) === Number(conv.id) ? conv : c))
        : [conv, ...list];
      return [...updated].sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      );
    });
  }

  applyIncomingMessage(
    evt: RealtimeChatMessageEvent,
    currentUserId: number | null | undefined
  ): boolean {
    const activeId = this.activeConversationId();
    const isViewingThisConv = Number(activeId) === Number(evt.conversationId);
    const isFromOther = Number(evt.message.sender_id) !== Number(currentUserId);
    let found = false;

    this.conversations.update((list) => {
      const next = list.map((c) => {
        if (Number(c.id) !== Number(evt.conversationId)) return c;
        found = true;
        return {
          ...c,
          updated_at: evt.message.created_at,
          last_message: {
            id: evt.message.id,
            content: evt.message.content,
            message_type: evt.message.message_type,
            sender_id: evt.message.sender_id,
            sender_name: evt.message.sender.name,
            created_at: evt.message.created_at,
          },
          unread_count:
            !isViewingThisConv && isFromOther ? (c.unread_count || 0) + 1 : 0,
        };
      });

      return [...next].sort(
        (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
      );
    });

    if (!found) {
      this.loadConversations().subscribe();
    }

    return !isViewingThisConv && isFromOther;
  }

  updatePresence(userId: number, online: boolean): void {
    this.onlineUserIds.update((prev) => {
      const next = new Set(prev);
      if (online) {
        next.add(Number(userId));
      } else {
        next.delete(Number(userId));
      }
      return next;
    });
  }

  isUserOnline(userId: number): boolean {
    return this.onlineUserIds().has(Number(userId));
  }

  clear(): void {
    this.conversations.set([]);
    this.activeConversationId.set(null);
    this.onlineUserIds.set(new Set());
  }
}

