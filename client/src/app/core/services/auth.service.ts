import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { Observable, tap } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  AuthResponse,
  DemoAccountsResponse,
  DemoRole,
  LoginPayload,
  RegisterPayload,
  User,
} from '../models/auth.model';

const TOKEN_STORAGE_KEY = 'eventflow_jwt_token';
const USER_STORAGE_KEY = 'eventflow_user';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly baseUrl = `${environment.apiServiceUrl}/auth`;

  private readonly _token = signal<string | null>(this.readStoredToken());
  private readonly _currentUser = signal<User | null>(this.readStoredUser());

  readonly token = this._token.asReadonly();
  readonly currentUser = this._currentUser.asReadonly();
  readonly isAuthenticated = computed(() => Boolean(this._token()));

  login(payload: LoginPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.baseUrl}/login`, payload)
      .pipe(tap((res) => this.persistSession(res.data.user, res.data.token)));
  }

  register(payload: RegisterPayload): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.baseUrl}/register`, payload)
      .pipe(tap((res) => this.persistSession(res.data.user, res.data.token)));
  }

  getDemoAccounts(): Observable<DemoAccountsResponse> {
    return this.http.get<DemoAccountsResponse>(`${this.baseUrl}/demo-accounts`);
  }

  demoLogin(role: DemoRole): Observable<AuthResponse> {
    return this.http
      .post<AuthResponse>(`${this.baseUrl}/demo-login`, { role })
      .pipe(tap((res) => this.persistSession(res.data.user, res.data.token)));
  }

  fetchProfile(): Observable<{ success: boolean; data: { user: User } }> {
    return this.http
      .get<{ success: boolean; data: { user: User } }>(`${this.baseUrl}/me`)
      .pipe(
        tap((res) => {
          this._currentUser.set(res.data.user);
          localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(res.data.user));
        })
      );
  }

  listUsers(): Observable<{ success: boolean; data: { users: User[] } }> {
    return this.http.get<{ success: boolean; data: { users: User[] } }>(`${this.baseUrl}/users`);
  }

  logout(redirect = true): void {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    localStorage.removeItem(USER_STORAGE_KEY);
    this._token.set(null);
    this._currentUser.set(null);
    if (redirect) {
      this.router.navigate(['/login']);
    }
  }

  private persistSession(user: User, token: string): void {
    localStorage.setItem(TOKEN_STORAGE_KEY, token);
    localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    this._token.set(token);
    this._currentUser.set(user);
  }

  private readStoredToken(): string | null {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  }

  private readStoredUser(): User | null {
    const raw = localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as User;
    } catch {
      return null;
    }
  }
}

