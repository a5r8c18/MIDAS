import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../environments/environment';

export interface ExchangeRatesResult {
  currency: string;
  segmentoI: number | null;
  segmentoII: number | null;
  segmentoIII: number | null;
  informal: number | null;
  fechaBcc: string | null;
  fechaInformal: string | null;
  fetchedAt: string;
}

@Injectable({ providedIn: 'root' })
export class ExchangeRatesService {
  private readonly apiUrl = `${environment.apiUrl}/exchange-rates`;

  constructor(private http: HttpClient) {}

  getUsdRates(): Observable<ExchangeRatesResult> {
    return this.http.get<ExchangeRatesResult>(this.apiUrl);
  }
}