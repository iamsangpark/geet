/**
 * prompts/base.ts
 * Prompts for `geet base`: picking a branch's base and ending a base chain.
 */

import * as p from '@clack/prompts';
import { guardCancel, searchSelect } from './common.ts';

/**
 * Presents a searchable list of branches to pick the current branch's base from.
 */
export async function promptSelectBaseBranch(
  branches: string[],
  message = 'Select the base branch:',
): Promise<string> {
  return searchSelect(
    message,
    branches.map((b) => ({ value: b, label: b, searchText: b })),
  );
}

export type ChainMissingBaseChoice = { kind: 'root' } | { kind: 'base'; base: string };

/**
 * Shown while walking a base chain when `branch` has no usable base: end the chain here,
 * use the base detected from history (when there is one), or pick another branch.
 * `allowRoot: false` hides the "root" option (the current branch can't be the root).
 * `pickBase` supplies the branch when the user chooses "Pick a base branch…".
 */
export async function promptChainMissingBase(
  branch: string,
  {
    detected,
    allowRoot,
    pickBase,
  }: { detected?: string; allowRoot: boolean; pickBase: () => Promise<string> },
): Promise<ChainMissingBaseChoice> {
  type Action = 'root' | 'detected' | 'pick';
  const options: { value: Action; label: string }[] = [];
  if (allowRoot) options.push({ value: 'root', label: `"${branch}" is the root` });
  if (detected) {
    options.push({
      value: 'detected',
      label: `Use detected base "${detected}"`,
    });
  }
  options.push({ value: 'pick', label: 'Pick a base branch…' });

  const action = guardCancel(
    await p.select<Action>({
      message: `"${branch}" has no recorded base. Where does the chain end?`,
      options,
    }),
  );
  if (action === 'root') return { kind: 'root' };
  if (action === 'detected' && detected) return { kind: 'base', base: detected };
  return { kind: 'base', base: await pickBase() };
}
