import type { ApiClient } from '../api/client';
import type { ChangelogEntry, RoadmapColumn } from '../types';

export interface ContentApi {
  roadmap(): Promise<RoadmapColumn[]>;
  changelog(): Promise<ChangelogEntry[]>;
}

const ORDER = ['planned', 'in_progress', 'released'];

export class RestContentApi implements ContentApi {
  constructor(private readonly api: ApiClient) {}

  async roadmap(): Promise<RoadmapColumn[]> {
    const res = await this.api.request<{ columns?: RoadmapColumn[] }>('GET', '/sdk/v1/roadmap');
    return (res?.columns ?? []).slice().sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  }

  async changelog(): Promise<ChangelogEntry[]> {
    const res = await this.api.request<{ items?: ChangelogEntry[] }>('GET', '/sdk/v1/changelog');
    return res?.items ?? [];
  }
}
