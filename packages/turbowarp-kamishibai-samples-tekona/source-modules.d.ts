export function tekonaSourceModules(
  source: string,
  entryPath?: string,
  switches?: Readonly<Record<string, string>>,
  options?: {splitAssets?: boolean},
): Record<string, string>;

export function writeTekonaSourceModules(
  directory: string,
  source: string,
  switches?: Readonly<Record<string, string>>,
  options?: {splitAssets?: boolean},
): Promise<void>;

export function countDisabledPoseBlocks(project: {
  targets: Array<{
    blocks: Record<string, {opcode: string; parent?: string | null; fields?: Record<string, unknown[]>}>;
  }>;
}): number;
