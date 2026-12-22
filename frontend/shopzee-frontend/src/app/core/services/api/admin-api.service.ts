import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, shareReplay } from 'rxjs';
import { API_BASE } from './api.config';

@Injectable({ providedIn: 'root' })
export class AdminApiService {
  private http = inject(HttpClient);
  private _dashboardCache$: Observable<any> | null = null;
  private _dashboardCacheTime = 0;
  private CACHE_TTL = 60_000; // 1 minute

  getDashboard(): Observable<any> {
    const now = Date.now();
    if (!this._dashboardCache$ || now - this._dashboardCacheTime > this.CACHE_TTL) {
      this._dashboardCache$ = this.http.get<any>(`${API_BASE}/admin/dashboard`).pipe(
        shareReplay({ bufferSize: 1, refCount: false })
      );
      this._dashboardCacheTime = now;
    }
    return this._dashboardCache$;
  }

  invalidateDashboard() {
    this._dashboardCache$ = null;
    this._dashboardCacheTime = 0;
  }

  getCustomers(search?: string, page = 1, pageSize = 20): Observable<any> {
    let params = new HttpParams().set('page', page).set('pageSize', pageSize);
    if (search) params = params.set('search', search);
    return this.http.get<any>(`${API_BASE}/admin/customers`, { params });
  }

  toggleCustomer(id: number): Observable<any> {
    return this.http.put(`${API_BASE}/admin/customers/${id}/toggle`, {});
  }

  getAnalytics(range = '30d'): Observable<any> {
    return this.http.get<any>(`${API_BASE}/admin/analytics?range=${range}`);
  }
}
