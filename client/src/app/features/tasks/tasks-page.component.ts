import { Component } from '@angular/core';
import { TaskWorkspaceComponent } from '../../shared/components/task-workspace/task-workspace.component';

@Component({
  selector: 'app-tasks-page',
  standalone: true,
  imports: [TaskWorkspaceComponent],
  template: `
    <div class="mb-4">
      <h3 class="fw-bold mb-1">All Tasks</h3>
      <p class="text-muted small mb-0">
        Create, assign, filter, and monitor every task across your organization
      </p>
    </div>

    <app-task-workspace [pageSize]="12" [compact]="false"></app-task-workspace>
  `,
})
export class TasksPageComponent {}

