import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../../core/services/auth.service';
import { DemoAccountOption, DemoRole } from '../../../core/models/auth.model';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="min-vh-100 d-flex align-items-center justify-content-center bg-light py-5 px-3">
      <div class="card border-0 shadow-lg" style="max-width: 460px; width: 100%">
        <div class="card-body p-4 p-sm-5">
          <div class="text-center mb-4">
            <div
              class="d-inline-flex align-items-center justify-content-center rounded-3 bg-primary text-white mb-3"
              style="width: 52px; height: 52px"
            >
              <i class="bi bi-diagram-3-fill fs-3"></i>
            </div>
            <h3 class="fw-bold mb-1">Welcome to EventFlow</h3>
            <p class="text-muted small mb-0">
              Sign in to manage event-driven tasks &amp; real-time streams
            </p>
          </div>

          @if (apiOffline()) {
            <div class="alert alert-warning py-2 small d-flex justify-content-between align-items-center gap-2">
              <div class="d-flex align-items-start gap-2">
                <i class="bi bi-plug-fill mt-1"></i>
                <div>
                  <strong>API Service Offline (port 5000).</strong>
                  <div class="text-muted" style="font-size: 0.78rem">
                    Start backend services with <code>npm run start:all</code> in
                    <code>server/</code>.
                  </div>
                </div>
              </div>
              <button
                type="button"
                class="btn btn-sm btn-outline-dark flex-shrink-0"
                (click)="loadDemoAccounts()"
              >
                Retry
              </button>
            </div>
          }

          @if (errorMessage()) {
            <div class="alert alert-danger py-2 small d-flex align-items-center gap-2">
              <i class="bi bi-exclamation-circle-fill"></i>
              <span>{{ errorMessage() }}</span>
            </div>
          }

          <form [formGroup]="form" (ngSubmit)="onSubmit()">
            <div class="mb-3">
              <label for="email" class="form-label fw-medium small">Email Address</label>
              <div class="input-group">
                <span class="input-group-text bg-white">
                  <i class="bi bi-envelope text-muted"></i>
                </span>
                <input
                  id="email"
                  type="email"
                  class="form-control"
                  formControlName="email"
                  placeholder="name@company.com"
                  [class.is-invalid]="isFieldInvalid('email')"
                />
              </div>
              @if (isFieldInvalid('email')) {
                <div class="text-danger small mt-1">Please enter a valid email address.</div>
              }
            </div>

            <div class="mb-4">
              <label for="password" class="form-label fw-medium small">Password</label>
              <div class="input-group">
                <span class="input-group-text bg-white">
                  <i class="bi bi-lock text-muted"></i>
                </span>
                <input
                  id="password"
                  type="password"
                  class="form-control"
                  formControlName="password"
                  placeholder="Enter your password"
                  [class.is-invalid]="isFieldInvalid('password')"
                />
              </div>
              @if (isFieldInvalid('password')) {
                <div class="text-danger small mt-1">Password is required.</div>
              }
            </div>

            <button
              type="submit"
              class="btn btn-primary w-100 py-2 fw-semibold d-flex align-items-center justify-content-center gap-2"
              [disabled]="loading() || !!demoLoadingRole()"
            >
              @if (loading()) {
                <span class="spinner-border spinner-border-sm" role="status"></span>
                <span>Signing in...</span>
              } @else {
                <i class="bi bi-box-arrow-in-right"></i>
                <span>Sign In</span>
              }
            </button>
          </form>

          @if (demoAccounts().length > 0) {
            <div class="mt-4 pt-3 border-top">
              <div class="d-flex justify-content-between align-items-center mb-2">
                <span class="text-uppercase text-muted fw-bold" style="font-size: 0.72rem">
                  <i class="bi bi-lightning-charge-fill text-warning me-1"></i>Quick Demo Access
                </span>
                <span class="badge bg-secondary-subtle text-secondary">1-Click Sign In</span>
              </div>

              <div class="row g-2">
                @for (account of demoAccounts(); track account.role) {
                  <div class="col-sm-6">
                    <button
                      type="button"
                      class="btn btn-outline-dark w-100 text-start p-2 d-flex align-items-center gap-2"
                      [disabled]="loading() || !!demoLoadingRole()"
                      (click)="onDemoLogin(account)"
                    >
                      <span
                        class="rounded d-inline-flex align-items-center justify-content-center flex-shrink-0"
                        [class.bg-primary-subtle]="account.role === 'admin'"
                        [class.text-primary]="account.role === 'admin'"
                        [class.bg-success-subtle]="account.role === 'user'"
                        [class.text-success]="account.role === 'user'"
                        style="width: 32px; height: 32px"
                      >
                        @if (demoLoadingRole() === account.role) {
                          <span class="spinner-border spinner-border-sm" role="status"></span>
                        } @else {
                          <i
                            class="bi"
                            [class.bi-shield-check]="account.role === 'admin'"
                            [class.bi-person-workspace]="account.role === 'user'"
                          ></i>
                        }
                      </span>
                      <span class="min-w-0">
                        <span class="d-block fw-semibold small text-truncate">
                          {{ account.label }}
                        </span>
                        <span
                          class="d-block text-muted text-truncate"
                          style="font-size: 0.7rem"
                        >
                          {{ account.email }}
                        </span>
                      </span>
                    </button>
                  </div>
                }
              </div>
            </div>
          }

          <hr class="my-4" />

          <p class="text-center text-muted small mb-0">
            Don't have an account?
            <a routerLink="/register" class="fw-semibold text-decoration-none">Create Account</a>
          </p>
        </div>
      </div>
    </div>
  `,
})
export class LoginComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly loading = signal(false);
  readonly demoLoadingRole = signal<DemoRole | null>(null);
  readonly errorMessage = signal<string | null>(null);
  readonly apiOffline = signal(false);
  readonly demoAccounts = signal<DemoAccountOption[]>([]);

  readonly form = this.fb.nonNullable.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
  });

  ngOnInit(): void {
    this.loadDemoAccounts();
  }

  loadDemoAccounts(): void {
    this.authService.getDemoAccounts().subscribe({
      next: (res) => {
        this.apiOffline.set(false);
        if (res.data.enabled) {
          this.demoAccounts.set(res.data.accounts);
        }
      },
      error: (err: HttpErrorResponse) => {
        if (err.status === 0) {
          this.apiOffline.set(true);
        }
      },
    });
  }

  isFieldInvalid(field: 'email' | 'password'): boolean {
    const ctrl = this.form.controls[field];
    return ctrl.invalid && (ctrl.dirty || ctrl.touched);
  }

  onSubmit(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.authService.login(this.form.getRawValue()).subscribe({
      next: () => {
        this.loading.set(false);
        this.router.navigate(['/dashboard']);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        if (err.status === 0) {
          this.apiOffline.set(true);
          this.errorMessage.set(
            'Cannot connect to API Service at http://localhost:5000. Please start the backend services.'
          );
          return;
        }
        const msg =
          err.error?.error?.message ||
          'Unable to sign in. Please verify your credentials.';
        this.errorMessage.set(msg);
      },
    });
  }

  onDemoLogin(account: DemoAccountOption): void {
    this.demoLoadingRole.set(account.role);
    this.errorMessage.set(null);
    this.form.patchValue({ email: account.email });

    this.authService.demoLogin(account.role).subscribe({
      next: () => {
        this.demoLoadingRole.set(null);
        this.router.navigate(['/dashboard']);
      },
      error: (err: HttpErrorResponse) => {
        this.demoLoadingRole.set(null);
        if (err.status === 0) {
          this.apiOffline.set(true);
        }
        const msg =
          err.error?.error?.message ||
          'Demo sign in failed. Ensure the API service is running and demo mode is enabled.';
        this.errorMessage.set(msg);
      },
    });
  }
}
