import type { BoardApi } from '../src/board/board-api';
import { BoardState, canToggleVote, optimisticVote } from '../src/board/board-state';
import type { BoardItem, VoteResult } from '../src/types';

const item = (id: string, extra: Partial<BoardItem> = {}): BoardItem => ({
  id,
  number: 1,
  title: id,
  status: 'new',
  voteCount: 3,
  createdAt: '2026-01-01T00:00:00Z',
  commentCount: 0,
  voted: false,
  mine: false,
  ...extra,
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('optimistic votes', () => {
  it('toggles count and blocks removing the author vote', () => {
    expect(optimisticVote({ voted: false, voteCount: 2, mine: false })).toEqual({ voted: true, voteCount: 3, mine: false });
    expect(optimisticVote({ voted: true, voteCount: 0, mine: false })).toEqual({ voted: false, voteCount: 0, mine: false });
    expect(canToggleVote({ voted: true, voteCount: 1, mine: true })).toBe(false);
  });

  it('applies immediately, confirms from the server and rolls back on failure', async () => {
    const calls: Array<ReturnType<typeof deferred<VoteResult>>> = [];
    const api: BoardApi = {
      list: async () => ({ items: [item('a'), item('b')], nextCursor: null, total: 2 }),
      item: async (id) => ({ ...item(id), comments: [] }),
      vote: () => {
        const d = deferred<VoteResult>();
        calls.push(d);
        return d.promise;
      },
    };
    const board = new BoardState(api);
    await board.reload();
    const pending = board.toggleVote(board.items[0]!);
    expect(board.items[0]).toMatchObject({ voted: true, voteCount: 4 });
    expect(board.isPending('a')).toBe(true);
    void board.toggleVote(board.items[0]!);
    expect(calls).toHaveLength(1);
    calls[0]!.resolve({ id: 'a', voted: true, voteCount: 10 });
    await pending;
    expect(board.items[0]).toMatchObject({ voted: true, voteCount: 10 });

    const failing = board.toggleVote(board.items[1]!);
    expect(board.items[1]).toMatchObject({ voted: true, voteCount: 4 });
    calls[1]!.reject(new Error('x'));
    await expect(failing).rejects.toThrow('x');
    expect(board.items[1]).toMatchObject({ voted: false, voteCount: 3 });
  });

  it('keeps pending overrides across reloads', async () => {
    const d = deferred<VoteResult>();
    const api: BoardApi = {
      list: async () => ({ items: [item('a')], nextCursor: null, total: 1 }),
      item: async (id) => ({ ...item(id), comments: [] }),
      vote: () => d.promise,
    };
    const board = new BoardState(api);
    await board.reload();
    const vote = board.toggleVote(board.items[0]!);
    await board.reload();
    expect(board.items[0]).toMatchObject({ voted: true, voteCount: 4 });
    d.resolve({ id: 'a', voted: true, voteCount: 4 });
    await vote;
  });
});
