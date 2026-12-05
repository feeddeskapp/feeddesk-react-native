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

export type XhrFactory = () => XMLHttpRequest;

const defaultXhr: XhrFactory | null = typeof XMLHttpRequest === 'undefined' ? null : () => new XMLHttpRequest();

export function sendWithXhr(createXhr: XhrFactory, request: TransportRequest): Promise<TransportResponse> {
  return new Promise((resolve, reject) => {
    const xhr = createXhr();
    xhr.open(request.method, request.url);
    for (const [name, value] of Object.entries(request.headers)) xhr.setRequestHeader(name, value);
    xhr.onload = () => resolve({ status: xhr.status, text: xhr.responseText ?? '' });
    xhr.onerror = () => reject(new TypeError('Network request failed'));
    xhr.ontimeout = () => reject(new TypeError('Network request timed out'));
    xhr.send(request.body ?? null);
  });
}

export class FetchTransport implements Transport {
  constructor(
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
    private readonly createXhr: XhrFactory | null = defaultXhr,
  ) {}

  async send(request: TransportRequest): Promise<TransportResponse> {
    if (typeof request.body !== 'string' && request.body !== undefined && this.createXhr) {
      return sendWithXhr(this.createXhr, request);
    }
    const res = await this.fetchFn(request.url, {
      method: request.method,
      headers: request.headers,
      body: request.body as BodyInit | undefined,
    });
    const text = await res.text().catch(() => '');
    return { status: res.status, text };
  }
}
