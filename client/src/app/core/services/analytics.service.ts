import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import { AnalyticsOverview } from '../models/analytics.model';
import { StreamEventItem } from '../models/activity.model';

@Injectable({
  providedIn: 'root',
})
export class AnalyticsService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.analyticsServiceUrl}/analytics`;

  getOverview(): Observable<{ success: boolean; data: { overview: AnalyticsOverview } }> {
    return this.http.get<{ success: boolean; data: { overview: AnalyticsOverview } }>(
      `${this.baseUrl}/overview`
    );
  }

  getTimeline(): Observable<{
    success: boolean;
    data: { count: number; timeline: StreamEventItem[] };
  }> {
    return this.http.get<{
      success: boolean;
      data: { count: number; timeline: StreamEventItem[] };
    }>(`${this.baseUrl}/timeline`);
  }

  syncMetrics(): Observable<{ success: boolean; message: string }> {
    return this.http.post<{ success: boolean; message: string }>(`${this.baseUrl}/sync`, {});
  }
}

