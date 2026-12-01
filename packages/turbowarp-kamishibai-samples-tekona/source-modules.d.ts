export function tekonaSourceModules(
  source: string,
  entryPath?: string,
  switches?: Readonly<Record<string, string>>,
): Record<string, string>;

export function writeTekonaSourceModules(
  directory: string,
  source: string,
  switches?: Readonly<Record<string, string>>,
): Promise<void>;

export function countDisabledPoseBlocks(project: {
  targets: Array<{
    blocks: Record<string, {opcode: string; parent?: string | null; fields?: Record<string, unknown[]>}>;
  }>;
}): number;
