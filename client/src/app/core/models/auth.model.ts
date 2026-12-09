export type UserRole = 'admin' | 'manager' | 'user';

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  created_at?: string;
  updated_at?: string;
}

export interface AuthResponse {
  success: boolean;
  message?: string;
  data: {
    user: User;
    token: string;
  };
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface RegisterPayload {
  name: string;
  email: string;
  password: string;
  role?: UserRole;
}

export type DemoRole = 'admin' | 'user';

export interface DemoAccountOption {
  role: DemoRole;
  label: string;
  name: string;
  email: string;
}

export interface DemoAccountsResponse {
  success: boolean;
  data: {
    enabled: boolean;
    accounts: DemoAccountOption[];
  };
}

