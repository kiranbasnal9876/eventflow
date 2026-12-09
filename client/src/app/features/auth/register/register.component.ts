import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { AuthService } from '../../../core/services/auth.service';
import { UserRole } from '../../../core/models/auth.model';

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  template: `
    <div class="min-vh-100 d-flex align-items-center justify-content-center bg-light py-5 px-3">
      <div class="card border-0 shadow-lg" style="max-width: 470px; width: 100%">
        <div class="card-body p-4 p-sm-5">
          <div class="text-center mb-4">
            <div
              class="d-inline-flex align-items-center justify-content-center rounded-3 bg-primary text-white mb-3"
              style="width: 52px; height: 52px"
            >
              <i class="bi bi-person-plus-fill fs-3"></i>
            </div>
            <h3 class="fw-bold mb-1">Create EventFlow Account</h3>
            <p class="text-muted small mb-0">
              Register to publish Kafka task events & receive live alerts
            </p>
          </div>

          @if (errorMessage()) {
            <div class="alert alert-danger py-2 small d-flex align-items-center gap-2">
              <i class="bi bi-exclamation-circle-fill"></i>
              <span>{{ errorMessage() }}</span>
            </div>
          }

          <form [formGroup]="form" (ngSubmit)="onSubmit()">
            <div class="mb-3">
              <label for="name" class="form-label fw-medium small">Full Name</label>
              <input
                id="name"
                type="text"
                class="form-control"
                formControlName="name"
                placeholder="Jane Doe"
                [class.is-invalid]="isFieldInvalid('name')"
              />
              @if (isFieldInvalid('name')) {
                <div class="text-danger small mt-1">Name must be at least 2 characters.</div>
              }
            </div>

            <div class="mb-3">
              <label for="email" class="form-label fw-medium small">Email Address</label>
              <input
                id="email"
                type="email"
                class="form-control"
                formControlName="email"
                placeholder="jane@eventflow.dev"
                [class.is-invalid]="isFieldInvalid('email')"
              />
              @if (isFieldInvalid('email')) {
                <div class="text-danger small mt-1">Please enter a valid email address.</div>
              }
            </div>

            <div class="row g-3 mb-4">
              <div class="col-sm-7">
                <label for="password" class="form-label fw-medium small">Password</label>
                <input
                  id="password"
                  type="password"
                  class="form-control"
                  formControlName="password"
                  placeholder="Min 6 characters"
                  [class.is-invalid]="isFieldInvalid('password')"
                />
                @if (isFieldInvalid('password')) {
                  <div class="text-danger small mt-1">Min 6 characters required.</div>
                }
              </div>

              <div class="col-sm-5">
                <label for="role" class="form-label fw-medium small">Role</label>
                <select id="role" class="form-select" formControlName="role">
                  <option value="user">User</option>
                  <option value="manager">Manager</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              class="btn btn-primary w-100 py-2 fw-semibold d-flex align-items-center justify-content-center gap-2"
              [disabled]="loading()"
            >
              @if (loading()) {
                <span class="spinner-border spinner-border-sm" role="status"></span>
                <span>Creating account...</span>
              } @else {
                <i class="bi bi-check2-circle"></i>
                <span>Register & Enter Workspace</span>
              }
            </button>
          </form>

          <hr class="my-4" />

          <p class="text-center text-muted small mb-0">
            Already have an account?
            <a routerLink="/login" class="fw-semibold text-decoration-none">Sign In</a>
          </p>
        </div>
      </div>
    </div>
  `,
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);

  readonly loading = signal(false);
  readonly errorMessage = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required, Validators.minLength(6), Validators.maxLength(100)]],
    role: ['user' as UserRole],
  });

  isFieldInvalid(field: 'name' | 'email' | 'password'): boolean {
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

    this.authService.register(this.form.getRawValue()).subscribe({
      next: () => {
        this.loading.set(false);
        this.router.navigate(['/dashboard']);
      },
      error: (err: HttpErrorResponse) => {
        this.loading.set(false);
        const msg =
          err.error?.error?.message ||
          'Registration failed. Please check inputs and ensure the API service is running.';
        this.errorMessage.set(msg);
      },
    });
  }
}

