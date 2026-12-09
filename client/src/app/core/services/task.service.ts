import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';
import {
  CreateTaskDto,
  Task,
  TaskFilters,
  TaskListResponse,
  UpdateTaskDto,
} from '../models/task.model';

@Injectable({
  providedIn: 'root',
})
export class TaskService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiServiceUrl}/tasks`;

  getTasks(filters: TaskFilters = {}): Observable<TaskListResponse> {
    let params = new HttpParams();

    if (filters.status) params = params.set('status', filters.status);
    if (filters.priority) params = params.set('priority', filters.priority);
    if (filters.search) params = params.set('search', filters.search.trim());
    if (filters.assigned_to) params = params.set('assigned_to', String(filters.assigned_to));
    if (filters.page) params = params.set('page', String(filters.page));
    if (filters.limit) params = params.set('limit', String(filters.limit));

    return this.http.get<TaskListResponse>(this.baseUrl, { params });
  }

  getTaskById(taskId: number): Observable<{ success: boolean; data: { task: Task } }> {
    return this.http.get<{ success: boolean; data: { task: Task } }>(`${this.baseUrl}/${taskId}`);
  }

  createTask(dto: CreateTaskDto): Observable<{ success: boolean; message: string; data: { task: Task } }> {
    return this.http.post<{ success: boolean; message: string; data: { task: Task } }>(this.baseUrl, dto);
  }

  updateTask(
    taskId: number,
    dto: UpdateTaskDto
  ): Observable<{ success: boolean; message: string; data: { task: Task } }> {
    return this.http.put<{ success: boolean; message: string; data: { task: Task } }>(
      `${this.baseUrl}/${taskId}`,
      dto
    );
  }

  replaceAssignees(
    taskId: number,
    userIds: number[]
  ): Observable<{ success: boolean; message: string; data: { task: Task } }> {
    return this.http.put<{ success: boolean; message: string; data: { task: Task } }>(
      `${this.baseUrl}/${taskId}/assign`,
      { user_ids: userIds }
    );
  }

  assignTask(
    taskId: number,
    userIds: number[]
  ): Observable<{ success: boolean; message: string; data: { task: Task } }> {
    return this.http.post<{ success: boolean; message: string; data: { task: Task } }>(
      `${this.baseUrl}/${taskId}/assign`,
      { user_ids: userIds }
    );
  }

  deleteTask(taskId: number): Observable<{ success: boolean; message: string }> {
    return this.http.delete<{ success: boolean; message: string }>(`${this.baseUrl}/${taskId}`);
  }
}

