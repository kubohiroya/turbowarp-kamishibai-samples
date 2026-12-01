import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFile,
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { parse, parseDocument, stringify } from "yaml";

import {
  appBasePath,
  appRuntimeIdentity,
  readAppRelease,
} from "./app-dependency.ts";
import { resolveBlockAuthoringBuilder } from "./block-authoring-builder.ts";
import { buildEditableBlockSource } from "./build-dsl4-block-source.ts";
import { buildPackagedWeb } from "./build-packaged-web.ts";
import {
  canonicalDsl4ProjectStory,
  readExportedDsl4Source,
} from "./simplify-published-dsl4-blocks.ts";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const storyRoot = path.join(projectRoot, "stories/lighthouse");
const capability = "// Kamishibai capabilities: localized-labels-v1";
const title = "灯台に火をともす | TurboWarp紙芝居";
const blockProjectFilename = "lighthouse-blocks-4.0.sb3";
export const lighthousePlaybackLanguages = [
  { locale: "ja", label: "日本語版", filename: "lighthouse-ja.sb3" },
  { locale: "en", label: "英語版", filename: "lighthouse-en.sb3" },
  { locale: "fr", label: "フランス語版", filename: "lighthouse-fr.sb3" },
] as const;

interface LighthouseArtifact {
  path: string;
  size: number;
  sha256: string;
}

export interface LighthousePlaybackManifest {
  runtime: ReturnType<typeof appRuntimeIdentity>;
  outputs: Array<LighthouseArtifact & {
    locale: (typeof lighthousePlaybackLanguages)[number]["locale"];
  }>;
  blocks: LighthouseArtifact;
  web: LighthouseArtifact;
}
const spriteSpecs = [
  {
    name: "StairsChoice",
    costume: "StairsButton",
    file: "button.svg",
    center: [153, 25],
  },
  {
    name: "ShoreChoice",
    costume: "ShoreButton",
    file: "button.svg",
    center: [153, 25],
  },
  {
    name: "StairsLabel",
    costume: "StairsText",
    file: "label.svg",
    center: [10, 10],
  },
  {
    name: "ShoreLabel",
    costume: "ShoreText",
    file: "label.svg",
    center: [10, 10],
  },
] as const;

const digest = (bytes: Uint8Array) =>
  createHash("sha256").update(bytes).digest("hex");

async function createActorBase(base: Uint8Array) {
  const archive = unzipSync(base);
  const project = JSON.parse(strFromU8(archive["project.json"]!));
  const url: unknown = project.extensionURLs?.kubohiroyakamishibai4;
  const prefix = "data:text/javascript;base64,";
  assert(
    typeof url === "string" &&
      url.startsWith(prefix) &&
      Buffer.from(url.slice(prefix.length), "base64")
        .toString("utf8")
        .includes(capability),
    "The App base does not support localized choice labels (localized-labels-v1).",
  );
  for (const { name, costume, file, center } of spriteSpecs) {
    assert(
      !project.targets.some((target: { name: string }) => target.name === name),
    );
    const bytes = await readFile(path.join(storyRoot, "assets", file));
    const assetId = createHash("md5").update(bytes).digest("hex");
    const md5ext = `${assetId}.svg`;
    archive[md5ext] = bytes;
    project.targets.push({
      isStage: false,
      name,
      variables: {},
      lists: {},
      broadcasts: {},
      blocks: {},
      comments: {},
      currentCostume: 0,
      costumes: [
        {
          name: costume,
          assetId,
          md5ext,
          dataFormat: "svg",
          rotationCenterX: center[0],
          rotationCenterY: center[1],
        },
      ],
      sounds: [],
      volume: 100,
      layerOrder: project.targets.length,
      visible: false,
      x: 0,
      y: 0,
      size: 100,
      direction: 90,
      draggable: false,
      rotationStyle: "don't rotate",
    });
  }
  archive["project.json"] = strToU8(JSON.stringify(project));
  return zipSync(archive, { mtime: new Date(1980, 0, 1) });
}

function lighthouseBuildArgs(basePath: string, sourceRoot: string) {
  return [
    "build-dsl4",
    "--base",
    basePath,
    "--project-root",
    sourceRoot,
    "--source",
    "main.k4.yml",
    "--control-profile",
    "production",
    "--channel",
    "bundled",
    "--replace-existing",
  ];
}

type BlockAuthoringBuilder = Awaited<ReturnType<typeof resolveBlockAuthoringBuilder>>;

async function buildLighthouseBlocks(
  basePath: string,
  directory: string,
  builder: BlockAuthoringBuilder,
  run: (args: string[]) => void,
): Promise<void> {
  const sourceRoot = path.join(directory, "block-story");
  const sourcePath = path.join(sourceRoot, "main.k4.yml");
  const [source, japaneseLabels] = await Promise.all([
    readFile(path.join(storyRoot, "main.k4.yml"), "utf8"),
    readFile(path.join(storyRoot, "tracks/ja/labels.k4.yml"), "utf8"),
  ]);
  const story = parse(source) as {
    localization?: unknown;
    scenes: Record<string, Array<Record<string, unknown>>>;
  };
  const { labels } = parse(japaneseLabels) as { labels: Record<string, Record<string, string>> };
  // The pinned App's block authoring CLI accepts literal text in setText.
  delete story.localization;
  for (const [scene, actions] of Object.entries(story.scenes)) {
    for (const action of actions) {
      for (const [opcode, value] of Object.entries(action)) {
        if (!opcode.endsWith(".setText") || !value || typeof value !== "object" || !("labelId" in value)) continue;
        const { labelId, ...options } = value;
        assert(typeof labelId === "string");
        const text = labels[scene]?.[labelId];
        assert(typeof text === "string", `Missing Japanese lighthouse label ${scene}.${labelId}.`);
        action[opcode] = { ...options, text };
      }
    }
  }
  await cp(path.join(storyRoot, "assets"), path.join(sourceRoot, "assets"), { recursive: true });
  const blockSource = stringify(story);
  await writeFile(sourcePath, blockSource);
  const built = path.join(directory, "blocks-base.sb3");
  const authored = path.join(directory, "blocks-authored.sb3");
  run([...lighthouseBuildArgs(basePath, sourceRoot), "--embedded-source-documents", "--output", built]);
  run(["author-block-dsl", "--base", built, "--input", sourcePath, "--output", authored, ...builder.authorOptions]);
  const output = path.join(directory, blockProjectFilename);
  const baseArchive = await readFile(built);
  const blockArchive = await buildEditableBlockSource(
    authored,
    path.join(directory, "blocks-source"),
    baseArchive,
    builder.refreshRuntime,
    builder.root,
    "main.k4.yml",
  );
  await writeFile(output, blockArchive);
  const exportResult = execFileSync(process.execPath, [
    builder.cli, "export-block-dsl", "--input", output,
    "--output-dir", path.join(directory, "block-export"), "--name", "lighthouse", "--format", "json",
  ], { encoding: "utf8" });
  const original = unzipSync(baseArchive);
  const edited = unzipSync(blockArchive);
  const originalProject = JSON.parse(strFromU8(original["project.json"]!));
  const editedProject = JSON.parse(strFromU8(edited["project.json"]!));
  const exported = await readExportedDsl4Source(exportResult, builder.root, editedProject);
  const [expected, actual] = await Promise.all([
    canonicalDsl4ProjectStory(blockSource, originalProject, original, builder.root, sourceRoot),
    canonicalDsl4ProjectStory(exported, editedProject, edited, builder.root, sourceRoot),
  ]);
  assert.equal(actual, expected, "Lighthouse blocks must retain the Japanese source and assets.");
}

/** Build the Web player and the editable block project from the same Standard base. */
export async function buildLighthouseFromBase({
  base,
  builder,
  outputDirectory,
  siteOnly = false,
}: {
  base: Uint8Array;
  builder: BlockAuthoringBuilder;
  outputDirectory: string;
  siteOnly?: boolean;
}) {
  const actorBase = await createActorBase(base);
  const temporary = await mkdtemp(
    path.join(tmpdir(), "kamishibai-lighthouse-"),
  );
  const run = (args: string[]) =>
    execFileSync(process.execPath, [builder.cli, ...args], { stdio: "inherit" });
  try {
    const basePath = path.join(temporary, "actor-base.sb3");
    await writeFile(basePath, actorBase);
    const buildArgs = [...lighthouseBuildArgs(basePath, storyRoot), "--localized-story"];
    const editable = "lighthouse-editor.sb3";
    const player = "lighthouse.sb3";
    run([
      "validate-dsl4",
      "--localized-story",
      "--input",
      path.join(storyRoot, "main.k4.yml"),
    ]);
    if (!siteOnly) {
      run([...buildArgs, "--embedded-source-documents", "--output", path.join(temporary, editable)]);
    }
    run([
      ...buildArgs,
      "--distribution-profile",
      "compiled",
      "--output",
      path.join(temporary, player),
    ]);
    const web = await buildPackagedWeb({
      inputSb3Path: path.join(temporary, player),
      outputSampleDirectory: temporary,
      rawWebConfig: {
        enabled: true,
        inputProfile: "dsl4-offline",
        outputDirectory: "web",
        outputFilename: "index.html",
        maxOutputBytes: 64 * 1024 * 1024,
        scriptMode: "embedded",
        assets: "embedded-project",
        audioUnlock: { enabled: false },
        packager: {
          package: "@turbowarp/packager",
          version: "3.13.0",
          options: {
            target: "html",
            autoplay: true,
            app: { windowTitle: title },
            cloudVariables: { mode: "disabled" },
          },
        },
        allowedOnlineDependencies: [],
        runtimeCapabilities: [],
      },
    });
    assert(web.enabled);
    await buildLighthouseBlocks(basePath, temporary, builder, run);
    const results = siteOnly ? [blockProjectFilename, web.output.path] : [editable, player, blockProjectFilename, web.output.path];
    await mkdir(path.join(outputDirectory, "web"), { recursive: true });
    return await Promise.all(
      results.map(async (filename) => {
        const input = path.join(temporary, filename);
        const bytes = await readFile(input);
        await copyFile(input, path.join(outputDirectory, filename));
        return { path: filename, size: bytes.length, sha256: digest(bytes) };
      }),
    );
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function readLighthouseBuildInputs() {
  const release = await readAppRelease();
  assert.equal(
    /-rc\./u.test(release.version),
    false,
    "Use a published stable App release.",
  );
  const base = await readFile(appBasePath(release.version));
  assert.equal(base.length, release.artifact.size);
  assert.equal(digest(base), release.artifact.sha256);
  const builder = await resolveBlockAuthoringBuilder();
  assert.equal(builder.identity.commit, release.commit);
  return { release, base, builder };
}

export async function buildLighthousePlayback(
  outputDirectory: string,
): Promise<LighthousePlaybackManifest> {
  const { release, base, builder } = await readLighthouseBuildInputs();
  const actorBase = await createActorBase(base);
  const temporary = await mkdtemp(
    path.join(tmpdir(), "kamishibai-lighthouse-playback-"),
  );
  try {
    const basePath = path.join(temporary, "actor-base.sb3");
    const source = await readFile(path.join(storyRoot, "main.k4.yml"), "utf8");
    await Promise.all([
      writeFile(basePath, actorBase),
      cp(path.join(storyRoot, "assets"), path.join(temporary, "assets"), { recursive: true }),
      cp(path.join(storyRoot, "tracks"), path.join(temporary, "tracks"), { recursive: true }),
    ]);
    const outputs: LighthousePlaybackManifest["outputs"] = [];
    const buildArgs = [...lighthouseBuildArgs(basePath, temporary), "--localized-story"];
    for (const { locale, filename } of lighthousePlaybackLanguages) {
      const document = parseDocument(source);
      assert.equal(document.errors.length, 0);
      const track = document.getIn(["localization", "tracks", locale]);
      assert(typeof track === "string");
      // The runtime picks a browser-preferred track when that track is available.
      document.setIn(["localization", "tracks"], document.createNode({ [locale]: track }));
      document.setIn(["localization", "default"], locale);
      await writeFile(path.join(temporary, "main.k4.yml"), document.toString());
      const output = path.join(temporary, filename);
      execFileSync(process.execPath, [
        builder.cli, ...buildArgs, "--distribution-profile", "compiled", "--output", output,
      ], { stdio: "inherit" });
      const bytes = await readFile(output);
      outputs.push({ locale, path: filename, size: bytes.length, sha256: digest(bytes) });
    }
    const [blocks, web] = await buildLighthouseFromBase({ base, builder, outputDirectory, siteOnly: true });
    assert(blocks && web);
    const manifest = { runtime: appRuntimeIdentity(release), outputs, blocks, web };
    await mkdir(outputDirectory, { recursive: true });
    await Promise.all(outputs.map(({ path: filename }) =>
      copyFile(path.join(temporary, filename), path.join(outputDirectory, filename)),
    ));
    await writeFile(
      path.join(outputDirectory, "playback-manifest.json"),
      `${JSON.stringify(manifest, null, 2)}\n`,
    );
    return manifest;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

async function buildPublishedLighthouse() {
  const { release, base, builder } = await readLighthouseBuildInputs();
  const outputDirectory = path.join(projectRoot, ".tmp/lighthouse");
  const outputs = await buildLighthouseFromBase({
    base,
    builder,
    outputDirectory,
  });
  await writeFile(
    path.join(outputDirectory, "manifest.json"),
    `${JSON.stringify({ runtime: appRuntimeIdentity(release), outputs }, null, 2)}\n`,
  );
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  await buildPublishedLighthouse();
}
