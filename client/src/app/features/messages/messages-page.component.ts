import {
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DatePipe, UpperCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { AuthService } from '../../core/services/auth.service';
import { ChatService } from '../../core/services/chat.service';
import { SocketService } from '../../core/services/socket.service';
import { NotificationService } from '../../core/services/notification.service';
import { User } from '../../core/models/auth.model';
import { ChatMessage, Conversation, ConversationMember } from '../../core/models/chat.model';
import {
  CreateGroupModalComponent,
  CreateGroupSubmitEvent,
} from './components/create-group-modal.component';
import { ManageGroupModalComponent } from './components/manage-group-modal.component';

@Component({
  selector: 'app-messages-page',
  standalone: true,
  imports: [
    DatePipe,
    UpperCasePipe,
    FormsModule,
    CreateGroupModalComponent,
    ManageGroupModalComponent,
  ],
  template: `
    <div class="d-flex flex-column" style="height: calc(100vh - 115px); min-height: 460px">
      <div class="card border-0 shadow-sm flex-grow-1 overflow-hidden d-flex flex-column">
        <div class="row g-0 flex-grow-1 h-100 overflow-hidden">
          <!-- Left Pane: Conversations List -->
          <div class="col-md-5 col-lg-4 border-end d-flex flex-column h-100 bg-white">
            <div class="p-3 border-bottom">
              <div class="d-flex justify-content-between align-items-center mb-2">
                <h5 class="fw-bold mb-0">
                  <i class="bi bi-chat-dots-fill text-primary me-2"></i>Messages
                </h5>
                <div class="d-flex gap-1">
                  <button
                    type="button"
                    class="btn btn-outline-primary btn-sm"
                    title="Start 1-to-1 Direct Chat"
                    (click)="showNewChatPicker.set(!showNewChatPicker())"
                  >
                    <i class="bi bi-chat-plus me-1"></i>Chat
                  </button>
                  @if (isAdmin()) {
                    <button
                      type="button"
                      class="btn btn-primary btn-sm"
                      title="Create Communication Group (Admin)"
                      (click)="createGroupOpen.set(true)"
                    >
                      <i class="bi bi-people-fill me-1"></i>Group
                    </button>
                  }
                </div>
              </div>

              <!-- Quick 1-to-1 DM User Picker -->
              @if (showNewChatPicker()) {
                <div class="border rounded p-2 mb-2 bg-light">
                  <div class="d-flex justify-content-between align-items-center mb-1">
                    <small class="fw-semibold text-muted">Start Direct Chat With:</small>
                    <button
                      type="button"
                      class="btn-close btn-sm"
                      style="font-size: 0.65rem"
                      (click)="showNewChatPicker.set(false)"
                    ></button>
                  </div>
                  <div style="max-height: 150px; overflow-y: auto">
                    @for (u of otherUsers(); track u.id) {
                      <button
                        type="button"
                        class="btn btn-sm btn-light w-100 text-start d-flex justify-content-between align-items-center mb-1 border"
                        (click)="startDirectChat(u)"
                      >
                        <span class="d-flex align-items-center gap-2 text-truncate">
                          <span
                            class="rounded-circle d-inline-block flex-shrink-0"
                            [class.bg-success]="chatService.isUserOnline(u.id)"
                            [class.bg-secondary]="!chatService.isUserOnline(u.id)"
                            style="width: 8px; height: 8px"
                          ></span>
                          <span class="text-truncate small fw-medium">{{ u.name }}</span>
                        </span>
                        <span class="badge bg-secondary-subtle text-secondary text-uppercase">
                          {{ u.role }}
                        </span>
                      </button>
                    } @empty {
                      <div class="text-muted small text-center py-2">No other users available.</div>
                    }
                  </div>
                </div>
              }

              <!-- Search & Type Filter -->
              <div class="input-group input-group-sm mb-2">
                <span class="input-group-text bg-white">
                  <i class="bi bi-search text-muted"></i>
                </span>
                <input
                  type="text"
                  class="form-control"
                  placeholder="Search conversations..."
                  [ngModel]="searchTerm()"
                  (ngModelChange)="searchTerm.set($event)"
                />
              </div>

              <div class="btn-group btn-group-sm w-100">
                <button
                  type="button"
                  class="btn"
                  [class.btn-dark]="filterTab() === 'all'"
                  [class.btn-outline-secondary]="filterTab() !== 'all'"
                  (click)="filterTab.set('all')"
                >
                  All
                </button>
                <button
                  type="button"
                  class="btn"
                  [class.btn-dark]="filterTab() === 'direct'"
                  [class.btn-outline-secondary]="filterTab() !== 'direct'"
                  (click)="filterTab.set('direct')"
                >
                  Direct
                </button>
                <button
                  type="button"
                  class="btn"
                  [class.btn-dark]="filterTab() === 'group'"
                  [class.btn-outline-secondary]="filterTab() !== 'group'"
                  (click)="filterTab.set('group')"
                >
                  Groups
                </button>
              </div>
            </div>

            <!-- Conversations Scroll List -->
            <div class="flex-grow-1 overflow-auto">
              @if (loadingConvs()) {
                <div class="text-center py-4">
                  <div class="spinner-border spinner-border-sm text-primary"></div>
                </div>
              } @else if (filteredConversations().length === 0) {
                <div class="text-center text-muted p-4 small">
                  <i class="bi bi-chat-square-text fs-2 d-block mb-2"></i>
                  No conversations yet. Click <strong>Chat</strong> to message someone
                  @if (isAdmin()) {
                    or <strong>Group</strong> to create a team channel
                  }.
                </div>
              } @else {
                <div class="list-group list-group-flush">
                  @for (conv of filteredConversations(); track conv.id) {
                    <button
                      type="button"
                      class="list-group-item list-group-item-action p-3 text-start border-bottom"
                      [class.bg-primary-subtle]="activeConversation()?.id === conv.id"
                      (click)="selectConversation(conv)"
                    >
                      <div class="d-flex justify-content-between align-items-start gap-2">
                        <div class="d-flex align-items-center gap-2 min-w-0">
                          <span
                            class="rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0 position-relative"
                            [class.bg-primary]="conv.type === 'group'"
                            [class.bg-dark]="conv.type === 'direct'"
                            style="width: 38px; height: 38px"
                          >
                            <i
                              class="bi text-white"
                              [class.bi-people-fill]="conv.type === 'group'"
                              [class.bi-person-fill]="conv.type === 'direct'"
                            ></i>
                            @if (conv.type === 'direct' && isDirectPartnerOnline(conv)) {
                              <span
                                class="position-absolute bottom-0 end-0 bg-success border border-white rounded-circle"
                                style="width: 10px; height: 10px"
                              ></span>
                            }
                          </span>
                          <div class="min-w-0">
                            <div class="d-flex align-items-center gap-1">
                              <span class="fw-semibold small text-truncate">
                                {{ getConversationTitle(conv) }}
                              </span>
                              @if (conv.type === 'group') {
                                <span class="badge bg-info-subtle text-info-emphasis" style="font-size: 0.65rem">
                                  {{ conv.members.length }}
                                </span>
                              } @else if (getDirectPartner(conv); as partner) {
                                <span
                                  class="badge bg-secondary-subtle text-secondary text-uppercase"
                                  style="font-size: 0.62rem"
                                >
                                  {{ partner.role }}
                                </span>
                              }
                            </div>
                            <div class="text-muted small text-truncate" style="max-width: 190px">
                              {{ conv.last_message?.content || 'No messages yet' }}
                            </div>
                          </div>
                        </div>

                        <div class="text-end flex-shrink-0">
                          <div class="text-muted" style="font-size: 0.7rem">
                            {{ (conv.last_message?.created_at || conv.updated_at) | date: 'shortTime' }}
                          </div>
                          @if (conv.unread_count > 0) {
                            <span class="badge rounded-pill text-bg-danger mt-1">
                              {{ conv.unread_count }}
                            </span>
                          }
                        </div>
                      </div>
                    </button>
                  }
                </div>
              }
            </div>
          </div>

          <!-- Right Pane: Active Message Thread -->
          <div class="col-md-7 col-lg-8 d-flex flex-column h-100 bg-light">
            @if (!activeConversation()) {
              <div class="flex-grow-1 d-flex flex-column align-items-center justify-content-center text-muted p-4 text-center">
                <i class="bi bi-chat-left-dots fs-1 text-primary mb-3"></i>
                <h5 class="fw-semibold text-dark">EventFlow Real-Time Messenger</h5>
                <p class="small mb-0" style="max-width: 380px">
                  Select a direct conversation or group on the left to exchange live messages across
                  Kafka &amp; Socket.IO.
                </p>
              </div>
            } @else {
              <!-- Thread Header -->
              <div class="bg-white border-bottom p-3 d-flex justify-content-between align-items-center gap-2 flex-shrink-0">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <span
                    class="rounded-circle d-inline-flex align-items-center justify-content-center flex-shrink-0"
                    [class.bg-primary]="activeConversation()!.type === 'group'"
                    [class.bg-dark]="activeConversation()!.type === 'direct'"
                    style="width: 40px; height: 40px"
                  >
                    <i
                      class="bi text-white"
                      [class.bi-people-fill]="activeConversation()!.type === 'group'"
                      [class.bi-person-fill]="activeConversation()!.type === 'direct'"
                    ></i>
                  </span>
                  <div class="min-w-0">
                    <h6 class="fw-bold mb-0 text-truncate">
                      {{ getConversationTitle(activeConversation()!) }}
                    </h6>
                    <small class="text-muted">
                      @if (activeConversation()!.type === 'group') {
                        {{ activeConversation()!.members.length }} members
                        @if (activeConversation()!.description) {
                          &bull; {{ activeConversation()!.description }}
                        }
                      } @else if (getDirectPartner(activeConversation()!); as partner) {
                        <span
                          [class.text-success]="chatService.isUserOnline(partner.id)"
                        >
                          {{ chatService.isUserOnline(partner.id) ? 'Online' : 'Offline' }}
                        </span>
                        &bull; {{ partner.role | uppercase }} ({{ partner.email }})
                      }
                    </small>
                  </div>
                </div>

                @if (isAdmin() && activeConversation()!.type === 'group') {
                  <button
                    type="button"
                    class="btn btn-outline-primary btn-sm flex-shrink-0"
                    (click)="manageGroupOpen.set(true)"
                  >
                    <i class="bi bi-people me-1"></i>Manage Members
                  </button>
                }
              </div>

              <!-- Message History -->
              <div #messageScroll class="flex-grow-1 overflow-auto p-3">
                @if (loadingMessages()) {
                  <div class="text-center py-5">
                    <div class="spinner-border text-primary"></div>
                  </div>
                } @else if (messages().length === 0) {
                  <div class="text-center text-muted small py-5">
                    No messages yet. Say hello to start the conversation!
                  </div>
                } @else {
                  <div class="d-flex flex-column gap-2">
                    @for (msg of messages(); track msg.id) {
                      @if (msg.message_type === 'system') {
                        <div class="text-center my-2">
                          <span class="badge bg-secondary-subtle text-secondary fw-normal px-3 py-2">
                            {{ msg.content }}
                          </span>
                        </div>
                      } @else {
                        <div
                          class="d-flex"
                          [class.justify-content-end]="isOwnMessage(msg)"
                          [class.justify-content-start]="!isOwnMessage(msg)"
                        >
                          <div
                            class="rounded-3 p-2 px-3 shadow-sm"
                            style="max-width: 72%"
                            [class.bg-primary]="isOwnMessage(msg)"
                            [class.text-white]="isOwnMessage(msg)"
                            [class.bg-white]="!isOwnMessage(msg)"
                            [class.border]="!isOwnMessage(msg)"
                          >
                            @if (!isOwnMessage(msg)) {
                              <div class="d-flex align-items-center gap-1 mb-1">
                                <span class="fw-semibold small text-primary">
                                  {{ msg.sender.name }}
                                </span>
                                <span
                                  class="badge bg-light text-dark border"
                                  style="font-size: 0.62rem"
                                >
                                  {{ msg.sender.role | uppercase }}
                                </span>
                              </div>
                            }
                            <div class="small" style="white-space: pre-wrap; word-break: break-word">
                              {{ msg.content }}
                            </div>
                            <div
                              class="text-end mt-1"
                              [class.text-white-50]="isOwnMessage(msg)"
                              [class.text-muted]="!isOwnMessage(msg)"
                              style="font-size: 0.68rem"
                            >
                              {{ msg.created_at | date: 'shortTime' }}
                            </div>
                          </div>
                        </div>
                      }
                    }
                  </div>
                }
              </div>

              <!-- Typing Indicator & Message Composer -->
              <div class="bg-white border-top p-3 flex-shrink-0">
                @if (typingLabel()) {
                  <div class="text-muted small mb-1 fst-italic">
                    <i class="bi bi-three-dots me-1"></i>{{ typingLabel() }}
                  </div>
                }
                <form class="d-flex gap-2" (ngSubmit)="onSendMessage()">
                  <input
                    type="text"
                    class="form-control"
                    name="draftMessage"
                    placeholder="Type a message and press Enter..."
                    [ngModel]="draftMessage()"
                    (ngModelChange)="onDraftChange($event)"
                    [disabled]="sendingMessage()"
                  />
                  <button
                    type="submit"
                    class="btn btn-primary px-4 d-inline-flex align-items-center gap-1"
                    [disabled]="!draftMessage().trim() || sendingMessage()"
                  >
                    <i class="bi bi-send-fill"></i>
                    <span class="d-none d-sm-inline">Send</span>
                  </button>
                </form>
              </div>
            }
          </div>
        </div>
      </div>
    </div>

    <!-- Admin Create Group Modal -->
    <app-create-group-modal
      [isOpen]="createGroupOpen()"
      [users]="allUsers()"
      [currentUserId]="currentUserId()"
      [saving]="groupBusy()"
      [errorMessage]="groupError()"
      (closed)="createGroupOpen.set(false); groupError.set(null)"
      (submitted)="handleCreateGroup($event)"
    ></app-create-group-modal>

    <!-- Admin Manage Group Members Modal -->
    <app-manage-group-modal
      [isOpen]="manageGroupOpen()"
      [conversation]="activeConversation()"
      [allUsers]="allUsers()"
      [busy]="groupBusy()"
      [errorMessage]="groupError()"
      (closed)="manageGroupOpen.set(false); groupError.set(null)"
      (addMembers)="handleAddMembers($event)"
      (removeMember)="handleRemoveMember($event)"
    ></app-manage-group-modal>
  `,
})
export class MessagesPageComponent implements OnInit, OnDestroy {
  readonly authService = inject(AuthService);
  readonly chatService = inject(ChatService);
  private readonly socketService = inject(SocketService);
  private readonly notificationService = inject(NotificationService);

  @ViewChild('messageScroll') private messageScrollRef?: ElementRef<HTMLDivElement>;

  readonly allUsers = signal<User[]>([]);
  readonly messages = signal<ChatMessage[]>([]);
  readonly loadingConvs = signal(false);
  readonly loadingMessages = signal(false);
  readonly sendingMessage = signal(false);

  readonly showNewChatPicker = signal(false);
  readonly searchTerm = signal('');
  readonly filterTab = signal<'all' | 'direct' | 'group'>('all');
  readonly draftMessage = signal('');

  readonly createGroupOpen = signal(false);
  readonly manageGroupOpen = signal(false);
  readonly groupBusy = signal(false);
  readonly groupError = signal<string | null>(null);

  readonly typingUsers = signal<Map<number, string>>(new Map());
  private typingTimer: ReturnType<typeof setTimeout> | null = null;
  private isCurrentlyTyping = false;
  private readonly subs = new Subscription();

  readonly currentUserId = computed(() => {
    const id = this.authService.currentUser()?.id;
    return id ? Number(id) : null;
  });

  readonly isAdmin = computed(() => this.authService.currentUser()?.role === 'admin');

  readonly otherUsers = computed(() =>
    this.allUsers().filter((u) => Number(u.id) !== this.currentUserId())
  );

  readonly activeConversation = computed(() => {
    const activeId = this.chatService.activeConversationId();
    if (!activeId) return null;
    return this.chatService.conversations().find((c) => Number(c.id) === Number(activeId)) || null;
  });

  readonly filteredConversations = computed(() => {
    const tab = this.filterTab();
    const term = this.searchTerm().trim().toLowerCase();

    return this.chatService.conversations().filter((conv) => {
      if (tab !== 'all' && conv.type !== tab) return false;
      if (!term) return true;
      const title = this.getConversationTitle(conv).toLowerCase();
      return title.includes(term);
    });
  });

  readonly typingLabel = computed(() => {
    const names = Array.from(this.typingUsers().values());
    if (names.length === 0) return '';
    return names.length === 1 ? `${names[0]} is typing...` : `${names.join(', ')} are typing...`;
  });

  ngOnInit(): void {
    this.loadingConvs.set(true);
    this.chatService.loadConversations().subscribe({
      next: () => {
        this.loadingConvs.set(false);
        const first = this.chatService.conversations()[0];
        if (first && !this.chatService.activeConversationId()) {
          this.selectConversation(first);
        }
      },
      error: () => this.loadingConvs.set(false),
    });

    this.chatService.loadOnlineUsers().subscribe();
    this.authService.listUsers().subscribe({
      next: (res) => this.allUsers.set(res.data.users),
    });

    // Listen for incoming real-time messages
    this.subs.add(
      this.socketService.chatMessage$.subscribe((evt) => {
        if (Number(this.chatService.activeConversationId()) === Number(evt.conversationId)) {
          this.messages.update((list) =>
            list.some((m) => Number(m.id) === Number(evt.message.id))
              ? list
              : [...list, evt.message]
          );
          this.scrollToBottom();
          if (Number(evt.message.sender_id) !== this.currentUserId()) {
            this.chatService.markAsRead(evt.conversationId).subscribe();
          }
        }
      })
    );

    // Listen for group updates
    this.subs.add(
      this.socketService.chatGroupUpdated$.subscribe((evt) => {
        this.chatService.loadConversations().subscribe(() => {
          if (
            evt.action === 'GROUP_MEMBER_REMOVED' &&
            Number(evt.removedUserId) === this.currentUserId() &&
            Number(this.chatService.activeConversationId()) === Number(evt.conversationId)
          ) {
            this.chatService.activeConversationId.set(null);
            this.messages.set([]);
          } else if (
            Number(this.chatService.activeConversationId()) === Number(evt.conversationId)
          ) {
            this.loadMessages(evt.conversationId);
          }
        });
      })
    );

    // Listen for typing indicator
    this.subs.add(
      this.socketService.chatTyping$.subscribe((evt) => {
        if (
          Number(evt.conversationId) !== Number(this.chatService.activeConversationId()) ||
          Number(evt.userId) === this.currentUserId()
        ) {
          return;
        }
        this.typingUsers.update((map) => {
          const next = new Map(map);
          if (evt.isTyping) {
            next.set(evt.userId, evt.userName);
          } else {
            next.delete(evt.userId);
          }
          return next;
        });
      })
    );
  }

  getDirectPartner(conv: Conversation): ConversationMember | null {
    if (conv.type !== 'direct') return null;
    const myId = this.currentUserId();
    return conv.members.find((m) => Number(m.id) !== myId) || conv.members[0] || null;
  }

  getConversationTitle(conv: Conversation): string {
    if (conv.type === 'group') {
      return conv.name || `Group #${conv.id}`;
    }
    return this.getDirectPartner(conv)?.name || 'Direct Chat';
  }

  isDirectPartnerOnline(conv: Conversation): boolean {
    const partner = this.getDirectPartner(conv);
    return partner ? this.chatService.isUserOnline(partner.id) : false;
  }

  isOwnMessage(msg: ChatMessage): boolean {
    return Number(msg.sender_id) === this.currentUserId();
  }

  selectConversation(conv: Conversation): void {
    const prevId = this.chatService.activeConversationId();
    if (prevId && Number(prevId) !== Number(conv.id)) {
      this.socketService.leaveConversation(prevId);
    }

    this.chatService.activeConversationId.set(conv.id);
    this.typingUsers.set(new Map());
    this.socketService.joinConversation(conv.id);
    this.loadMessages(conv.id);

    if (conv.unread_count > 0) {
      this.chatService.markAsRead(conv.id).subscribe();
    }
  }

  private loadMessages(conversationId: number): void {
    this.loadingMessages.set(true);
    this.chatService.getMessages(conversationId).subscribe({
      next: (res) => {
        this.messages.set(res.data.messages);
        this.loadingMessages.set(false);
        this.scrollToBottom();
      },
      error: () => this.loadingMessages.set(false),
    });
  }

  startDirectChat(user: User): void {
    this.showNewChatPicker.set(false);
    this.chatService.openDirectConversation(user.id).subscribe({
      next: (res) => this.selectConversation(res.data.conversation),
    });
  }

  onDraftChange(value: string): void {
    this.draftMessage.set(value);
    const convId = this.chatService.activeConversationId();
    const userName = this.authService.currentUser()?.name || 'User';
    if (!convId) return;

    if (!this.isCurrentlyTyping && value.trim().length > 0) {
      this.isCurrentlyTyping = true;
      this.socketService.sendTyping(convId, userName, true);
    }

    if (this.typingTimer) clearTimeout(this.typingTimer);
    this.typingTimer = setTimeout(() => {
      if (this.isCurrentlyTyping) {
        this.isCurrentlyTyping = false;
        this.socketService.sendTyping(convId, userName, false);
      }
    }, 1500);
  }

  onSendMessage(): void {
    const convId = this.chatService.activeConversationId();
    const content = this.draftMessage().trim();
    if (!convId || !content || this.sendingMessage()) return;

    const userName = this.authService.currentUser()?.name || 'User';
    if (this.isCurrentlyTyping) {
      this.isCurrentlyTyping = false;
      this.socketService.sendTyping(convId, userName, false);
    }

    this.sendingMessage.set(true);
    this.draftMessage.set('');

    this.chatService.sendMessage(convId, content).subscribe({
      next: (res) => {
        this.sendingMessage.set(false);
        const msg = res.data.message;
        this.messages.update((list) =>
          list.some((m) => Number(m.id) === Number(msg.id)) ? list : [...list, msg]
        );
        this.scrollToBottom();
      },
      error: () => {
        this.sendingMessage.set(false);
        this.draftMessage.set(content);
      },
    });
  }

  handleCreateGroup(evt: CreateGroupSubmitEvent): void {
    this.groupBusy.set(true);
    this.groupError.set(null);

    this.chatService
      .createGroup({
        name: evt.name,
        description: evt.description,
        member_ids: evt.memberIds,
      })
      .subscribe({
        next: (res) => {
          this.groupBusy.set(false);
          this.createGroupOpen.set(false);
          this.notificationService.showFeedbackToast(
            'Group Created',
            `Group "${res.data.conversation.name}" is ready`
          );
          this.selectConversation(res.data.conversation);
        },
        error: (err) => {
          this.groupBusy.set(false);
          this.groupError.set(err.error?.error?.message || 'Failed to create group.');
        },
      });
  }

  handleAddMembers(userIds: number[]): void {
    const conv = this.activeConversation();
    if (!conv) return;
    this.groupBusy.set(true);
    this.groupError.set(null);

    this.chatService.addGroupMembers(conv.id, userIds).subscribe({
      next: () => {
        this.groupBusy.set(false);
        this.loadMessages(conv.id);
      },
      error: (err) => {
        this.groupBusy.set(false);
        this.groupError.set(err.error?.error?.message || 'Failed to add members.');
      },
    });
  }

  handleRemoveMember(userId: number): void {
    const conv = this.activeConversation();
    if (!conv) return;
    this.groupBusy.set(true);
    this.groupError.set(null);

    this.chatService.removeGroupMember(conv.id, userId).subscribe({
      next: () => {
        this.groupBusy.set(false);
        this.loadMessages(conv.id);
      },
      error: (err) => {
        this.groupBusy.set(false);
        this.groupError.set(err.error?.error?.message || 'Failed to remove member.');
      },
    });
  }

  private scrollToBottom(): void {
    setTimeout(() => {
      const el = this.messageScrollRef?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }, 30);
  }

  ngOnDestroy(): void {
    const activeId = this.chatService.activeConversationId();
    if (activeId) {
      this.socketService.leaveConversation(activeId);
    }
    this.chatService.activeConversationId.set(null);
    if (this.typingTimer) clearTimeout(this.typingTimer);
    this.subs.unsubscribe();
  }
}

