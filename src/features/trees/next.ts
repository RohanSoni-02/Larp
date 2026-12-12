import type { SkillTree } from '@/src/types/app';

/** Prefer the closest unfinished node, then the first unlocked one. */
export function nextPracticeNode(tree?: SkillTree) {
  const nodes = (tree?.branches ?? []).flatMap((branch) =>
    branch.nodes.map((node) => ({ ...node, branchName: branch.name })),
  );
  return (
    nodes
      .filter((node) => node.state === 'in_progress')
      .sort((a, b) => b.sessionsLogged / b.sessionsToLand - a.sessionsLogged / a.sessionsToLand)[0] ??
    nodes.find((node) => node.state === 'available') ??
    null
  );
}
