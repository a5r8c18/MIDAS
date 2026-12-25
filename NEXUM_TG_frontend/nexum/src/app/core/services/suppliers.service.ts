import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

@Injectable({ providedIn: 'root' })
export class SuppliersService {
  private readonly apiUrl = `${environment.apiUrl}/suppliers`;

  constructor(private http: HttpClient) {}

  getAll(filters?: any): Observable<any> {
    let params = new HttpParams();
    if (filters?.search) params = params.set('search', filters.search);
    if (filters?.isActive !== undefined) params = params.set('isActive', String(filters.isActive));
    return this.http.get(this.apiUrl, { params });
  }
  

  getStatistics(): Observable<any> {
    return this.http.get(`${this.apiUrl}/statistics`);
  }

  getOne(id: string): Observable<any> {
    return this.http.get(`${this.apiUrl}/${id}`);
  }
  /** Quita strings vacíos: el backend rechaza '' en campos @Length(1,…) e @IsEmail. */
  private clean(data: any): any {
    const out: any = {};
    for (const [k, v] of Object.entries(data || {})) {
      if (v === '' || v === null || v === undefined) continue;
      out[k] = v;
    }
    return out;
  }

  create(data: any): Observable<any> {
    return this.http.post(this.apiUrl, this.clean(data));
  }

  update(id: string, data: any): Observable<any> {
    return this.http.put(`${this.apiUrl}/${id}`, this.clean(data));
  }

  deactivate(id: string): Observable<any> {
    return this.http.put(`${this.apiUrl}/${id}/deactivate`, {});
  }
}
