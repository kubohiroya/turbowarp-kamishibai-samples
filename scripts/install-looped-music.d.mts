interface Track {
  actor: string;
  title: string;
  file: string;
  duration: number;
  volume: number;
  start: string;
  fadeIn?: number;
  stops: {event: string; seconds: number; stopAll?: boolean}[];
}

export function installLoopedMusic(
  archive: Record<string, Uint8Array>,
  project: Record<string, unknown>,
  tracks: readonly Track[],
): void;
