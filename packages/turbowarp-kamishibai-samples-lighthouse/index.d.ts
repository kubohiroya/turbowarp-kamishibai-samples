export declare const storyRoot: string;
export declare const lighthousePlaybackLanguages: readonly ['ja', 'en', 'fr'];
export declare const lighthousePlaybackFilename: 'lighthouse.sb3';
interface LighthouseArtifact {
  path: string;
  size: number;
  sha256: string;
}
export interface LighthousePlaybackManifest<Runtime = unknown> {
  runtime: Runtime;
  playback: LighthouseArtifact;
  locales: typeof lighthousePlaybackLanguages;
  blocks: LighthouseArtifact;
  web: LighthouseArtifact;
}
type Project = Record<string, unknown>;
interface Builder {
  root: string;
  cli: string;
  authorOptions: string[];
  refreshRuntime: (sourceDirectory: string) => Promise<void>;
}
interface Services {
  arrangeSb3(archive: Uint8Array): Uint8Array;
  buildEditableBlockSource(
    input: string,
    sourceDirectory: string,
    archive: Uint8Array,
    refreshRuntime: Builder['refreshRuntime'],
    appRoot: string,
    entryFile: string,
  ): Promise<Uint8Array>;
  readExportedDsl4Source(
    result: string,
    appRoot: string,
    project: Project,
  ): Promise<string>;
  canonicalDsl4ProjectStory(
    source: string,
    project: Project,
    archive: Record<string, Uint8Array>,
    appRoot: string,
    assetRoot: string,
  ): Promise<string>;
  packageWeb(
    input: string,
    outputDirectory: string,
    title: string,
  ): Promise<string>;
}
interface BuildOptions {
  base: Uint8Array;
  builder: Builder;
  services: Services;
  outputDirectory: string;
}
/** Build the multilingual SB3, Web player and Japanese editable block project. */
export declare function buildLighthouseFromBase(
  options: BuildOptions,
): Promise<LighthouseArtifact[]>;
export declare function buildLighthousePlayback<Runtime>(
  options: BuildOptions & {runtime: Runtime},
): Promise<LighthousePlaybackManifest<Runtime>>;
