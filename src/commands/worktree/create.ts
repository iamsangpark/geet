/**
 * commands/worktree/create.ts
 * Implements:
 *   geet worktree new   — create a new branch + worktree interactively
 *   geet worktree add   — check out an existing local branch as a worktree
 */

import path from 'path';
import { GeetError, userMessage } from '../../utils/errors.ts';
import { WORKTREE_BASE, BRANCH_PREFIX, SYMLINK_PATHS, readProjectMap } from '../../config.ts';
import {
  addWorktree,
  getCurrentBranch,
  getMainWorktree,
  listLocalBranches,
  localBranchExists,
  setBranchBase,
} from '../../utils/git.ts';
import { copyToClipboard } from '../../utils/clipboard.ts';
import { intro, logInfo, logWarn, spinner } from '../../prompts/common.ts';
import {
  promptWorktreeSmartAdd,
  promptWorktreeProjectName,
  promptSelectExistingBranch,
} from '../../prompts/worktree.ts';
import { buildWorktreeNames } from './utils/naming.ts';
import { linkPaths } from './utils/symlinks.ts';
import { findInitScripts } from '../../utils/initScripts.ts';
import { openWorktree } from '../../utils/openWorktree.ts';

interface CreateOptions {
  folder?: string;
  branch?: string;
  existing?: boolean;
  init?: boolean;
}

async function worktreeCreateImpl(introText: string, options: CreateOptions) {
  intro(introText);

  let dir = options.folder;
  let branch = options.branch;

  if (!dir || !branch) {
    let mappedProjectName: string | undefined;
    try {
      const main = await getMainWorktree();
      if (main) {
        const projectMap = await readProjectMap();
        mappedProjectName = projectMap[path.basename(main.path)];
      }
    } catch {
      // project map is optional — silently skip on any error
    }

    if (mappedProjectName) {
      logInfo(`Using project mapping: ${mappedProjectName}`);
    }

    if (options.existing) {
      const s = spinner();
      s.start('Loading local branches...');
      const branches = await listLocalBranches();
      s.stop();

      if (branches.length === 0) {
        throw new GeetError(
          'No local branches available (all are already checked out in a worktree).',
        );
      }

      branch = await promptSelectExistingBranch(branches);

      const { projectName } = await promptWorktreeProjectName(mappedProjectName);
      const folderName = branch.startsWith(BRANCH_PREFIX)
        ? branch.slice(BRANCH_PREFIX.length)
        : branch;
      dir = path.join(WORKTREE_BASE, projectName, folderName);
    } else {
      const names = buildWorktreeNames(await promptWorktreeSmartAdd(mappedProjectName));
      dir = names.dir;
      branch = names.branch;
    }
  }

  if (!dir || !branch) throw new GeetError('Worktree folder and branch are required.');

  const resolvedDir = path.resolve(dir);
  // Keep the spinner message short: clack redraws it in place, and a line wider
  // than the terminal wraps, leaving a repeated copy per animation frame.
  logInfo(`Worktree path: ${resolvedDir}`);
  logInfo(`Branch:        ${branch}`);
  // A new branch is cut from the HEAD of the directory geet runs in, so that branch is its base.
  const baseBranch = (await localBranchExists(branch)) ? undefined : await getCurrentBranch();
  const s = spinner();
  s.start('Adding worktree...');
  await addWorktree(branch, resolvedDir);
  s.stop('Worktree created.');

  if (baseBranch && baseBranch !== 'HEAD') {
    try {
      await setBranchBase(branch, baseBranch);
      logInfo(`Base branch:   ${baseBranch}`);
    } catch (err) {
      logWarn(`Could not record base branch: ${userMessage(err)}`);
    }
  }

  await copyToClipboard(resolvedDir, 'Path copied to clipboard');

  await postWorktreeCreate(resolvedDir, { skipInit: !options.init });
}

export function worktreeNewAction(options: CreateOptions) {
  return worktreeCreateImpl('geet wt new', options);
}

export function worktreeAddAction(options: CreateOptions) {
  return worktreeCreateImpl('geet wt add', { ...options, existing: true });
}

/**
 * After a worktree is created:
 *   1. Create configured symlinks from the main worktree
 *   2. Open the worktree (herdr workspace or an interactive shell), running
 *      ~/.geet/init/default.sh then ~/.geet/init/<repo-name>.sh (each if executable)
 *      inside the new herdr workspace, or in this terminal before the shell
 */
async function postWorktreeCreate(dir: string, { skipInit = false } = {}) {
  const mainWorktree = await getMainWorktree();

  if (mainWorktree && SYMLINK_PATHS.length > 0) {
    await linkPaths(mainWorktree.path, dir, SYMLINK_PATHS);
  }

  const initScripts = mainWorktree && !skipInit ? await findInitScripts(mainWorktree.path) : [];

  await openWorktree(dir, mainWorktree?.path, { initScripts });
}
