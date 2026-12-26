import { getUncommittedChanges, gitAddAll, stashSave } from './git.ts';
import { logWarn, spinner } from '../prompts/common.ts';
import { promptUncommittedChangesForMerge } from '../prompts/worktree.ts';

interface StashOptions {
  includeUntracked: boolean;
  /** Stash in this worktree instead of the current directory. */
  dir?: string;
  /** Stash description. */
  message?: string;
}

/**
 * Stashes the working tree behind a spinner. With `includeUntracked`, everything
 * (including untracked files) is staged first so it ends up in the stash.
 */
export async function stashCurrentChanges({ includeUntracked, dir, message }: StashOptions) {
  const s = spinner();
  if (includeUntracked) {
    s.start('Staging all untracked files and stashing...');
    await gitAddAll(dir);
    await stashSave(message, dir);
    s.stop('All changes staged and stashed.');
  } else {
    s.start('Stashing current changes...');
    await stashSave(message, dir);
    s.stop('Current changes stashed.');
  }
}

/**
 * Before merging into the current branch: when it has uncommitted changes, asks whether to
 * stash them (with or without untracked files) or merge anyway.
 */
export async function guardBeforeMerge(): Promise<void> {
  const changes = await getUncommittedChanges();
  if (changes) {
    logWarn(`Uncommitted changes detected:\n${changes}`);
    const action = await promptUncommittedChangesForMerge();
    if (action === 'add-and-stash') {
      await stashCurrentChanges({ includeUntracked: true });
    } else if (action === 'stash-first') {
      await stashCurrentChanges({ includeUntracked: false });
    }
    // 'merge-anyway' — fall through and merge
  }
}
