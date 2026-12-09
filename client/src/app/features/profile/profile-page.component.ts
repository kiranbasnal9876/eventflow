import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, UpperCasePipe } from '@angular/common';
import { AuthService } from '../../core/services/auth.service';
import { SocketService } from '../../core/services/socket.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-profile-page',
  standalone: true,
  imports: [DatePipe, UpperCasePipe],
  template: `
    <div class="mb-4">
      <h3 class="fw-bold mb-1">User Profile &amp; Session Diagnostics</h3>
      <p class="text-muted small mb-0">
        Inspect your authenticated JWT identity and active microservice connections
      </p>
    </div>

    <div class="row g-4">
      <div class="col-lg-6">
        <div class="card border-0 shadow-sm h-100">
          <div class="card-header bg-white py-3">
            <h6 class="fw-bold mb-0">
              <i class="bi bi-person-badge text-primary me-2"></i>Account Details
            </h6>
          </div>
          <div class="card-body">
            @if (loading()) {
              <div class="text-center py-4">
                <div class="spinner-border text-primary" role="status"></div>
              </div>
            } @else if (authService.currentUser(); as user) {
              <div class="d-flex align-items-center gap-3 mb-4">
                <div
                  class="rounded-circle bg-primary text-white d-flex align-items-center justify-content-center fw-bold fs-4"
                  style="width: 60px; height: 60px"
                >
                  {{ user.name.charAt(0).toUpperCase() }}
                </div>
                <div>
                  <h5 class="fw-bold mb-0">{{ user.name }}</h5>
                  <div class="text-muted small">{{ user.email }}</div>
                  <span class="badge bg-primary-subtle text-primary mt-1">
                    {{ user.role | uppercase }}
                  </span>
                </div>
              </div>

              <ul class="list-group list-group-flush border rounded">
                <li class="list-group-item d-flex justify-content-between">
                  <span class="text-muted small">User ID</span>
                  <span class="font-monospace fw-semibold">#{{ user.id }}</span>
                </li>
                <li class="list-group-item d-flex justify-content-between">
                  <span class="text-muted small">Role</span>
                  <span class="fw-semibold">{{ user.role }}</span>
                </li>
                <li class="list-group-item d-flex justify-content-between">
                  <span class="text-muted small">Account Created</span>
                  <span class="small">
                    {{ user.created_at ? (user.created_at | date: 'medium') : 'Active Session' }}
                  </span>
                </li>
              </ul>
            }
          </div>
        </div>
      </div>

      <div class="col-lg-6">
        <div class="card border-0 shadow-sm h-100">
          <div class="card-header bg-white py-3">
            <h6 class="fw-bold mb-0">
              <i class="bi bi-diagram-3 text-primary me-2"></i>Connected Microservices
            </h6>
          </div>
          <div class="card-body">
            <ul class="list-group list-group-flush border rounded mb-3">
              <li class="list-group-item d-flex justify-content-between align-items-center">
                <span class="small fw-medium">Socket.IO Real-Time Channel</span>
                <span
                  class="badge"
                  [class.text-bg-success]="socketService.connectionStatus() === 'connected'"
                  [class.text-bg-warning]="socketService.connectionStatus() === 'connecting'"
                  [class.text-bg-danger]="socketService.connectionStatus() === 'disconnected'"
                >
                  {{ socketService.connectionStatus() }}
                </span>
              </li>
              <li class="list-group-item d-flex justify-content-between">
                <span class="text-muted small">Active Socket ID</span>
                <span class="font-monospace small">
                  {{ socketService.socketId() || 'Not connected' }}
                </span>
              </li>
              <li class="list-group-item d-flex justify-content-between">
                <span class="text-muted small">API Service</span>
                <span class="font-monospace small">{{ env.apiServiceUrl }}</span>
              </li>
              <li class="list-group-item d-flex justify-content-between">
                <span class="text-muted small">Notification Service</span>
                <span class="font-monospace small">{{ env.notificationServiceUrl }}</span>
              </li>
              <li class="list-group-item d-flex justify-content-between">
                <span class="text-muted small">Activity Service</span>
                <span class="font-monospace small">{{ env.activityServiceUrl }}</span>
              </li>
              <li class="list-group-item d-flex justify-content-between">
                <span class="text-muted small">Analytics Service</span>
                <span class="font-monospace small">{{ env.analyticsServiceUrl }}</span>
              </li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  `,
})
export class ProfilePageComponent implements OnInit {
  readonly authService = inject(AuthService);
  readonly socketService = inject(SocketService);
  readonly env = environment;

  readonly loading = signal(false);

  ngOnInit(): void {
    this.loading.set(true);
    this.authService.fetchProfile().subscribe({
      next: () => this.loading.set(false),
      error: () => this.loading.set(false),
    });
  }
}

