export type HttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export interface TransportRequest {
  method: HttpMethod;
  url: string;
  headers: Record<string, string>;
  body?: string | FormData;
}

export interface TransportResponse {
  status: number;
  text: string;
}

export interface Transport {
  send(request: TransportRequest): Promise<TransportResponse>;
}

export class FetchTransport implements Transport {
  constructor(private readonly fetchFn: typeof fetch = (...args) => fetch(...args)) {}

  async send(request: TransportRequest): Promise<TransportResponse> {
    const res = await this.fetchFn(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body as BodyInit | undefined,
    });
    const text = await res.text().catch(() => '');
    return { status: res.status, text };
  }
}
