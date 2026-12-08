import { Injectable } from '@angular/core';
import type { Bank } from '../../../shared/bank-catalog';
import { CardDto, CardInput } from './models';

/** The Access session ended: the API answered with a redirect or HTML instead of JSON. */
export class SessionExpiredError extends Error {
  constructor() {
    super('Phiên đăng nhập hết hạn — tải lại trang để đăng nhập');
  }
}

/** A request the API refused, carrying its Vietnamese `message`. */
export class ApiError extends Error {}

@Injectable({ providedIn: 'root' })
export class Api {
  private bankRequest?: Promise<Bank[]>;

  banks(): Promise<Bank[]> {
    return this.bankRequest ??= this.request<Bank[]>('GET', '/api/banks').catch((error) => {
      this.bankRequest = undefined;
      throw error;
    });
  }

  list(): Promise<CardDto[]> {
    return this.request('GET', '/api/cards');
  }

  create(input: CardInput): Promise<CardDto> {
    return this.request('POST', '/api/cards', input);
  }

  update(id: number, input: CardInput): Promise<CardDto> {
    return this.request('PUT', `/api/cards/${id}`, input);
  }

  remove(id: number): Promise<void> {
    return this.request('DELETE', `/api/cards/${id}`);
  }

  markPaid(id: number, cycleMonth: string): Promise<void> {
    return this.request('PUT', `/api/cards/${id}/payments/${cycleMonth}`);
  }

  unmarkPaid(id: number, cycleMonth: string): Promise<void> {
    return this.request('DELETE', `/api/cards/${id}/payments/${cycleMonth}`);
  }

  private async request<T>(method: string, url: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        credentials: 'same-origin',
        redirect: 'manual', // Access answers an expired session with a redirect to its login page
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError('Không có kết nối mạng');
    }
    if (res.type === 'opaqueredirect' || res.status === 401 || (res.status >= 300 && res.status < 400)) {
      throw new SessionExpiredError();
    }
    if (res.status === 204) return undefined as T;
    if (!res.headers.get('content-type')?.includes('application/json')) throw new SessionExpiredError();
    const data = await res.json();
    if (!res.ok) throw new ApiError(data?.message ?? 'Có lỗi xảy ra');
    return data as T;
  }
}
