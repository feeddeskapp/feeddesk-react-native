import { query, type ApiClient } from '../api/client';
import type { BoardItemDetail, BoardPage, BoardSort, VoteResult } from '../types';

export interface BoardApi {
  list(params: { sort: BoardSort; q: string; cursor: string | null }): Promise<BoardPage>;
  item(id: string): Promise<BoardItemDetail>;
  vote(id: string, voted: boolean): Promise<VoteResult>;
}

export class RestBoardApi implements BoardApi {
  constructor(private readonly api: ApiClient) {}

  list(params: { sort: BoardSort; q: string; cursor: string | null }): Promise<BoardPage> {
    return this.api.request<BoardPage>('GET', `/sdk/v1/board${query({ sort: params.sort, q: params.q, cursor: params.cursor })}`);
  }

  item(id: string): Promise<BoardItemDetail> {
    return this.api.request<BoardItemDetail>('GET', `/sdk/v1/board/${encodeURIComponent(id)}`);
  }

  vote(id: string, voted: boolean): Promise<VoteResult> {
    return this.api.request<VoteResult>(voted ? 'POST' : 'DELETE', `/sdk/v1/board/${encodeURIComponent(id)}/vote`);
  }
}
