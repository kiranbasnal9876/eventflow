import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { AnalyticsService } from '../../core/services/analytics.service';
import { ActivityService } from '../../core/services/activity.service';
import { SocketService } from '../../core/services/socket.service';
import { AnalyticsOverview } from '../../core/models/analytics.model';
import { ActivityRecord } from '../../core/models/activity.model';
import { TaskWorkspaceComponent } from '../../shared/components/task-workspace/task-workspace.component';
import { getActivityIcon } from '../../shared/utils/task-ui.utils';

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [DatePipe, RouterLink, TaskWorkspaceComponent],
  template: `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
      <div>
        <h3 class="fw-bold mb-1">Dashboard Overview</h3>
        <p class="text-muted small mb-0">
          Real-time metrics hydrated from Redis &amp; synchronized across Kafka microservices
        </p>
      </div>
      <button
        type="button"
        class="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
        (click)="refreshAll()"
      >
        <i class="bi bi-arrow-clockwise"></i>
        <span>Sync Metrics</span>
      </button>
    </div>

    <!-- Analytics KPI Cards -->
    <div class="row g-3 mb-4">
      <div class="col-sm-6 col-xl-3">
        <div class="card border-0 shadow-sm h-100">
          <div class="card-body d-flex align-items-center justify-content-between">
            <div>
              <div class="text-muted small fw-medium mb-1">Total Tasks</div>
              <h3 class="fw-bold mb-0">{{ overview().totalTasks }}</h3>
              <small class="text-muted">{{ overview().totalUsers }} registered users</small>
            </div>
            <div class="rounded-3 bg-primary-subtle text-primary p-3">
              <i class="bi bi-layers-fill fs-4"></i>
            </div>
          </div>
        </div>
      </div>

      <div class="col-sm-6 col-xl-3">
        <div class="card border-0 shadow-sm h-100">
          <div class="card-body d-flex align-items-center justify-content-between">
            <div>
              <div class="text-muted small fw-medium mb-1">Pending</div>
              <h3 class="fw-bold mb-0 text-warning-emphasis">
                {{ overview().tasksByStatus.pending }}
              </h3>
              <small class="text-muted">Awaiting action</small>
            </div>
            <div class="rounded-3 bg-warning-subtle text-warning-emphasis p-3">
              <i class="bi bi-hourglass-split fs-4"></i>
            </div>
          </div>
        </div>
      </div>

      <div class="col-sm-6 col-xl-3">
        <div class="card border-0 shadow-sm h-100">
          <div class="card-body d-flex align-items-center justify-content-between">
            <div>
              <div class="text-muted small fw-medium mb-1">In Progress</div>
              <h3 class="fw-bold mb-0 text-primary">
                {{ overview().tasksByStatus.in_progress }}
              </h3>
              <small class="text-muted">Active workload</small>
            </div>
            <div class="rounded-3 bg-info-subtle text-info-emphasis p-3">
              <i class="bi bi-lightning-charge-fill fs-4"></i>
            </div>
          </div>
        </div>
      </div>

      <div class="col-sm-6 col-xl-3">
        <div class="card border-0 shadow-sm h-100">
          <div class="card-body d-flex align-items-center justify-content-between">
            <div>
              <div class="text-muted small fw-medium mb-1">Completed</div>
              <h3 class="fw-bold mb-0 text-success">
                {{ overview().tasksByStatus.completed }}
              </h3>
              <small class="text-muted">
                Urgent: {{ overview().tasksByPriority.urgent }} | High:
                {{ overview().tasksByPriority.high }}
              </small>
            </div>
            <div class="rounded-3 bg-success-subtle text-success p-3">
              <i class="bi bi-check2-all fs-4"></i>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- Main Content: Task Management Table + Live Activity Timeline -->
    <div class="row g-4">
      <div class="col-xl-8">
        <app-task-workspace
          [pageSize]="6"
          [compact]="true"
          (tasksMutated)="onTasksMutated()"
        ></app-task-workspace>
      </div>

      <div class="col-xl-4">
        <div class="card border-0 shadow-sm h-100">
          <div class="card-header bg-white py-3 d-flex justify-content-between align-items-center">
            <div>
              <h6 class="fw-bold mb-0">
                <i class="bi bi-activity text-primary me-2"></i>Recent Activity Timeline
              </h6>
              <small class="text-muted">Audit trail from Activity Service</small>
            </div>
            <a routerLink="/activity" class="small text-decoration-none fw-medium">View All</a>
          </div>

          <div class="card-body p-0">
            @if (activities().length === 0) {
              <div class="p-4 text-center text-muted small">
                No recent task activity recorded yet.
              </div>
            } @else {
              <div class="list-group list-group-flush">
                @for (act of activities(); track act.id) {
                  <div class="list-group-item px-3 py-3">
                    <div class="d-flex align-items-start gap-2">
                      <i class="bi mt-1" [class]="activityIcon(act.action)"></i>
                      <div class="flex-grow-1 min-w-0">
                        <div class="d-flex justify-content-between align-items-center gap-2">
                          <span class="fw-semibold small text-truncate">
                            {{ act.task_title || 'Task #' + act.task_id }}
                          </span>
                          <small class="text-muted text-nowrap" style="font-size: 0.72rem">
                            {{ act.created_at | date: 'shortTime' }}
                          </small>
                        </div>
                        <div class="small text-muted">
                          <span class="badge bg-light text-dark border me-1">
                            {{ act.action }}
                          </span>
                          @if (act.user?.name) {
                            <span>by {{ act.user?.name }}</span>
                          }
                        </div>
                      </div>
                    </div>
                  </div>
                }
              </div>
            }
          </div>
        </div>
      </div>
    </div>
  `,
})
export class DashboardComponent implements OnInit, OnDestroy {
  private readonly analyticsService = inject(AnalyticsService);
  private readonly activityService = inject(ActivityService);
  private readonly socketService = inject(SocketService);

  readonly overview = signal<AnalyticsOverview>({
    totalTasks: 0,
    totalUsers: 0,
    tasksByStatus: { pending: 0, in_progress: 0, completed: 0, archived: 0 },
    tasksByPriority: { low: 0, medium: 0, high: 0, urgent: 0 },
  });

  readonly activities = signal<ActivityRecord[]>([]);
  readonly activityIcon = getActivityIcon;

  private readonly subs = new Subscription();

  ngOnInit(): void {
    this.loadOverview();
    this.loadActivities();

    const refreshDelayed = () => {
      // Allow 400ms for Kafka consumers to update Redis & PostgreSQL
      setTimeout(() => {
        this.loadOverview();
        this.loadActivities();
      }, 450);
    };

    this.subs.add(this.socketService.taskCreated$.subscribe(refreshDelayed));
    this.subs.add(this.socketService.taskUpdated$.subscribe(refreshDelayed));
    this.subs.add(this.socketService.taskDeleted$.subscribe(refreshDelayed));
  }

  onTasksMutated(): void {
    setTimeout(() => {
      this.loadOverview();
      this.loadActivities();
    }, 500);
  }

  refreshAll(): void {
    this.analyticsService.syncMetrics().subscribe({
      next: () => this.loadOverview(),
      error: () => this.loadOverview(),
    });
    this.loadActivities();
  }

  private loadOverview(): void {
    this.analyticsService.getOverview().subscribe({
      next: (res) => this.overview.set(res.data.overview),
      error: () => {
        // Non-fatal if analytics service is temporarily offline
      },
    });
  }

  private loadActivities(): void {
    this.activityService.getGlobalActivities(8).subscribe({
      next: (res) => this.activities.set(res.data.activities),
      error: () => {
        // Non-fatal if activity service is temporarily offline
      },
    });
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }
}

