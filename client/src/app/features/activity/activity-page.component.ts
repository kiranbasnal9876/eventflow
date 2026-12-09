import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { DatePipe, JsonPipe } from '@angular/common';
import { Subscription } from 'rxjs';
import { ActivityService } from '../../core/services/activity.service';
import { AnalyticsService } from '../../core/services/analytics.service';
import { SocketService } from '../../core/services/socket.service';
import { ActivityRecord, StreamEventItem } from '../../core/models/activity.model';
import { getActivityBadgeClass, getActivityIcon } from '../../shared/utils/task-ui.utils';

@Component({
  selector: 'app-activity-page',
  standalone: true,
  imports: [DatePipe, JsonPipe],
  template: `
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-4">
      <div>
        <h3 class="fw-bold mb-1">Activity Timeline &amp; Kafka Event Stream</h3>
        <p class="text-muted small mb-0">
          Compare persistent PostgreSQL audit logs alongside the live Redis/Kafka event buffer
        </p>
      </div>
      <button type="button" class="btn btn-outline-secondary btn-sm" (click)="refresh()">
        <i class="bi bi-arrow-clockwise me-1"></i>Refresh
      </button>
    </div>

    <ul class="nav nav-pills mb-4 gap-2">
      <li class="nav-item">
        <button
          type="button"
          class="nav-link"
          [class.active]="activeTab() === 'audit'"
          (click)="activeTab.set('audit')"
        >
          <i class="bi bi-journal-check me-2"></i>PostgreSQL Audit History
          <span class="badge bg-light text-dark ms-1">{{ activities().length }}</span>
        </button>
      </li>
      <li class="nav-item">
        <button
          type="button"
          class="nav-link"
          [class.active]="activeTab() === 'stream'"
          (click)="activeTab.set('stream')"
        >
          <i class="bi bi-broadcast-pin me-2"></i>Kafka Stream Buffer (Redis)
          <span class="badge bg-light text-dark ms-1">{{ streamEvents().length }}</span>
        </button>
      </li>
    </ul>

    @if (activeTab() === 'audit') {
      <div class="card border-0 shadow-sm">
        <div class="card-body p-0">
          @if (loading()) {
            <div class="text-center py-5">
              <div class="spinner-border text-primary" role="status"></div>
            </div>
          } @else if (activities().length === 0) {
            <div class="text-center py-5 text-muted small">
              No task activity recorded yet.
            </div>
          } @else {
            <div class="list-group list-group-flush">
              @for (act of activities(); track act.id) {
                <div class="list-group-item px-4 py-3">
                  <div class="d-flex justify-content-between align-items-start gap-3">
                    <div class="d-flex align-items-start gap-3">
                      <i class="bi fs-4 mt-1" [class]="activityIcon(act.action)"></i>
                      <div>
                        <div class="d-flex flex-wrap align-items-center gap-2 mb-1">
                          <span class="badge" [class]="activityBadge(act.action)">
                            {{ act.action }}
                          </span>
                          <span class="fw-semibold">
                            {{ act.task_title || 'Task #' + act.task_id }}
                          </span>
                          @if (act.user?.name) {
                            <span class="text-muted small">by {{ act.user?.name }}</span>
                          }
                        </div>
                        <pre class="bg-light border rounded p-2 mb-0 small text-muted">{{
                          act.details | json
                        }}</pre>
                      </div>
                    </div>
                    <small class="text-muted text-nowrap">
                      {{ act.created_at | date: 'medium' }}
                    </small>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      </div>
    } @else {
      <div class="card border-0 shadow-sm">
        <div class="card-body p-0">
          @if (streamEvents().length === 0) {
            <div class="text-center py-5 text-muted small">
              No Kafka domain events buffered in Redis yet.
            </div>
          } @else {
            <div class="list-group list-group-flush">
              @for (evt of streamEvents(); track $index) {
                <div class="list-group-item px-4 py-3">
                  <div class="d-flex justify-content-between align-items-start gap-3">
                    <div class="flex-grow-1">
                      <div class="d-flex align-items-center gap-2 mb-2">
                        <span class="badge text-bg-dark font-monospace">{{ evt.eventType }}</span>
                        <span class="badge bg-primary-subtle text-primary font-monospace">
                          entityId: {{ evt.entityId }}
                        </span>
                      </div>
                      <pre class="bg-light border rounded p-2 mb-0 small text-dark">{{
                        evt.payload | json
                      }}</pre>
                    </div>
                    <small class="text-muted text-nowrap">
                      {{ evt.timestamp | date: 'medium' }}
                    </small>
                  </div>
                </div>
              }
            </div>
          }
        </div>
      </div>
    }
  `,
})
export class ActivityPageComponent implements OnInit, OnDestroy {
  private readonly activityService = inject(ActivityService);
  private readonly analyticsService = inject(AnalyticsService);
  private readonly socketService = inject(SocketService);

  readonly activeTab = signal<'audit' | 'stream'>('audit');
  readonly loading = signal(false);
  readonly activities = signal<ActivityRecord[]>([]);
  readonly streamEvents = signal<StreamEventItem[]>([]);

  readonly activityIcon = getActivityIcon;
  readonly activityBadge = getActivityBadgeClass;

  private readonly subs = new Subscription();

  ngOnInit(): void {
    this.refresh();

    const reload = () => setTimeout(() => this.refresh(), 500);
    this.subs.add(this.socketService.taskCreated$.subscribe(reload));
    this.subs.add(this.socketService.taskUpdated$.subscribe(reload));
    this.subs.add(this.socketService.taskDeleted$.subscribe(reload));
  }

  refresh(): void {
    this.loading.set(true);
    this.activityService.getGlobalActivities(40).subscribe({
      next: (res) => {
        this.activities.set(res.data.activities);
        this.loading.set(false);
      },
      error: () => this.loading.set(false),
    });

    this.analyticsService.getTimeline().subscribe({
      next: (res) => this.streamEvents.set(res.data.timeline),
      error: () => {
        // Non-fatal
      },
    });
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }
}

