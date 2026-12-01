export declare const storyRoot: string;
export declare const lighthousePlaybackLanguages: readonly [
  {
    readonly locale: 'ja';
    readonly label: '日本語版';
    readonly filename: 'lighthouse-ja.sb3';
  },
  {
    readonly locale: 'en';
    readonly label: '英語版';
    readonly filename: 'lighthouse-en.sb3';
  },
  {
    readonly locale: 'fr';
    readonly label: 'フランス語版';
    readonly filename: 'lighthouse-fr.sb3';
  },
];
interface LighthouseArtifact {
  path: string;
  size: number;
  sha256: string;
}
export interface LighthousePlaybackManifest {
  runtime: unknown;
  outputs: Array<
    LighthouseArtifact & {
      locale: (typeof lighthousePlaybackLanguages)[number]['locale'];
    }
  >;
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
/** Build the Web player and the editable block project from the same Standard base. */
export declare function buildLighthouseFromBase({
  base,
  builder,
  services,
  outputDirectory,
  siteOnly,
}: BuildOptions & {
  siteOnly?: boolean;
}): Promise<
  {
    path: string;
    size: number;
    sha256: string;
  }[]
>;
export declare function buildLighthousePlayback<Runtime>({
  base,
  builder,
  services,
  outputDirectory,
  runtime,
}: BuildOptions & {
  runtime: Runtime;
}): Promise<{
  runtime: Runtime;
  outputs: (LighthouseArtifact & {
    locale: (typeof lighthousePlaybackLanguages)[number]['locale'];
  })[];
  blocks: {
    path: string;
    size: number;
    sha256: string;
  };
  web: {
    path: string;
    size: number;
    sha256: string;
  };
}>;
export {};
