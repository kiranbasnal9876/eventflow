import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { ActivityRecord } from '../models/activity.model';

@Injectable({
  providedIn: 'root',
})
export class ActivityService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.activityServiceUrl}/activity`;

  getGlobalActivities(
    limit = 30
  ): Observable<{ success: boolean; data: { activities: ActivityRecord[] } }> {
    return this.http.get<{ success: boolean; data: { activities: ActivityRecord[] } }>(
      `${this.baseUrl}?limit=${limit}`
    );
  }

  getTaskActivities(
    taskId: number
  ): Observable<{ success: boolean; data: { activities: ActivityRecord[] } }> {
    return this.http.get<{ success: boolean; data: { activities: ActivityRecord[] } }>(
      `${this.baseUrl}/task/${taskId}`
    );
  }
}

