import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { of, Subject } from 'rxjs';
import { MessagesPageComponent } from './messages-page.component';
import { AuthService } from '../../core/services/auth.service';
import { ChatService } from '../../core/services/chat.service';
import { SocketService } from '../../core/services/socket.service';
import { NotificationService } from '../../core/services/notification.service';
import { User } from '../../core/models/auth.model';
import { Conversation } from '../../core/models/chat.model';

describe('MessagesPageComponent', () => {
  const adminUser: User = { id: 1, name: 'Admin', email: 'admin@eventflow.dev', role: 'admin' };
  const regularUser: User = { id: 2, name: 'Dev', email: 'dev@eventflow.dev', role: 'user' };

  const sampleConv: Conversation = {
    id: 10,
    type: 'direct',
    name: null,
    description: null,
    created_by: 1,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    members: [
      { id: 1, name: 'Admin', email: 'admin@eventflow.dev', role: 'admin', member_role: 'member', joined_at: '' },
      { id: 2, name: 'Dev', email: 'dev@eventflow.dev', role: 'user', member_role: 'member', joined_at: '' },
    ],
    last_message: null,
    unread_count: 0,
  };

  function setup(user: User) {
    const conversationsSig = signal<Conversation[]>([sampleConv]);
    const activeIdSig = signal<number | null>(null);

    const authMock = {
      currentUser: signal<User | null>(user).asReadonly(),
      listUsers: vi.fn().mockReturnValue(of({ success: true, data: { users: [adminUser, regularUser] } })),
    };

    const chatMock = {
      conversations: conversationsSig.asReadonly(),
      activeConversationId: activeIdSig,
      onlineUserIds: signal(new Set<number>([1, 2])).asReadonly(),
      totalUnreadCount: signal(0).asReadonly(),
      loadConversations: vi.fn().mockReturnValue(of({ success: true, data: { conversations: [sampleConv] } })),
      loadOnlineUsers: vi.fn().mockReturnValue(of({ success: true, data: { onlineUserIds: [1, 2] } })),
      getMessages: vi.fn().mockReturnValue(of({ success: true, data: { messages: [] } })),
      sendMessage: vi.fn().mockReturnValue(
        of({
          success: true,
          data: {
            message: {
              id: 100,
              conversation_id: 10,
              sender_id: user.id,
              content: 'Hello!',
              message_type: 'text',
              created_at: new Date().toISOString(),
              sender: user,
            },
          },
        })
      ),
      markAsRead: vi.fn().mockReturnValue(of({ success: true })),
      isUserOnline: vi.fn().mockReturnValue(true),
    };

    const socketMock = {
      chatMessage$: new Subject(),
      chatGroupUpdated$: new Subject(),
      chatTyping$: new Subject(),
      joinConversation: vi.fn(),
      leaveConversation: vi.fn(),
      sendTyping: vi.fn(),
    };

    const notifMock = {
      showFeedbackToast: vi.fn(),
    };

    return {
      chatMock,
      configure: () =>
        TestBed.configureTestingModule({
          imports: [MessagesPageComponent],
          providers: [
            { provide: AuthService, useValue: authMock },
            { provide: ChatService, useValue: chatMock },
            { provide: SocketService, useValue: socketMock },
            { provide: NotificationService, useValue: notifMock },
          ],
        }).compileComponents(),
    };
  }

  it('shows the Create Group button for Admin users', async () => {
    const { configure } = setup(adminUser);
    await configure();
    const fixture = TestBed.createComponent(MessagesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const text = (fixture.nativeElement as HTMLElement).textContent || '';
    expect(text).toContain('Chat');
    expect(text).toContain('Group');
  });

  it('hides the Create Group button for non-Admin users', async () => {
    const { configure } = setup(regularUser);
    await configure();
    const fixture = TestBed.createComponent(MessagesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    const buttons = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button'));
    const hasGroupBtn = buttons.some((b) => b.getAttribute('title')?.includes('Create Communication Group'));
    expect(hasGroupBtn).toBe(false);
  });

  it('sends a message through ChatService', async () => {
    const { configure, chatMock } = setup(regularUser);
    await configure();
    const fixture = TestBed.createComponent(MessagesPageComponent);
    fixture.detectChanges();
    await fixture.whenStable();

    fixture.componentInstance.draftMessage.set('Hello Admin');
    fixture.componentInstance.onSendMessage();
    expect(chatMock.sendMessage).toHaveBeenCalledWith(10, 'Hello Admin');
  });
});

