import { UserRole } from './auth.model';

export type ConversationType = 'direct' | 'group';

export interface ConversationMember {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  member_role: 'owner' | 'admin' | 'member';
  joined_at: string;
}

export interface LastMessagePreview {
  id: number;
  content: string;
  message_type: 'text' | 'system';
  sender_id: number;
  sender_name: string;
  created_at: string;
}

export interface Conversation {
  id: number;
  type: ConversationType;
  name: string | null;
  description: string | null;
  created_by: number;
  created_at: string;
  updated_at: string;
  members: ConversationMember[];
  last_message: LastMessagePreview | null;
  unread_count: number;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  sender_id: number;
  content: string;
  message_type: 'text' | 'system';
  created_at: string;
  sender: {
    id: number;
    name: string;
    email: string;
    role: UserRole;
  };
}

export interface RealtimeChatMessageEvent {
  conversationId: number;
  conversationType: ConversationType;
  conversationName: string | null;
  message: ChatMessage;
}

export interface RealtimeGroupEvent {
  action: 'GROUP_CREATED' | 'GROUP_MEMBER_ADDED' | 'GROUP_MEMBER_REMOVED';
  conversationId: number;
  name: string;
  removedUserId?: number;
}

export interface RealtimeTypingEvent {
  conversationId: number;
  userId: number;
  userName: string;
  isTyping: boolean;
}

export interface RealtimePresenceEvent {
  userId: number;
  online: boolean;
}

