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
import { parseDocument } from "yaml";

import {
  appBasePath,
  appRuntimeIdentity,
  readAppRelease,
} from "./app-dependency.ts";
import { resolveBlockAuthoringBuilder } from "./block-authoring-builder.ts";
import { buildPackagedWeb } from "./build-packaged-web.ts";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const storyRoot = path.join(projectRoot, "stories/lighthouse");
const capability = "// Kamishibai capabilities: localized-labels-v1";
const title = "灯台に火をともす | TurboWarp紙芝居";
export const lighthousePlaybackLanguages = [
  { locale: "ja", label: "日本語版", filename: "lighthouse-ja.sb3" },
  { locale: "en", label: "英語版", filename: "lighthouse-en.sb3" },
  { locale: "fr", label: "フランス語版", filename: "lighthouse-fr.sb3" },
] as const;

export interface LighthousePlaybackManifest {
  runtime: ReturnType<typeof appRuntimeIdentity>;
  outputs: Array<{
    locale: (typeof lighthousePlaybackLanguages)[number]["locale"];
    path: string;
    size: number;
    sha256: string;
  }>;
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
    "--localized-story",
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

/** Build both SB3 profiles from the same Standard base, then package the compiled SB3. */
export async function buildLighthouseFromBase({
  base,
  cli,
  outputDirectory,
}: {
  base: Uint8Array;
  cli: string;
  outputDirectory: string;
}) {
  const actorBase = await createActorBase(base);
  const temporary = await mkdtemp(
    path.join(tmpdir(), "kamishibai-lighthouse-"),
  );
  const run = (args: string[]) =>
    execFileSync(process.execPath, [cli, ...args], { stdio: "inherit" });
  try {
    const basePath = path.join(temporary, "actor-base.sb3");
    await writeFile(basePath, actorBase);
    const buildArgs = lighthouseBuildArgs(basePath, storyRoot);
    const editable = "lighthouse-editor.sb3";
    const player = "lighthouse.sb3";
    run([
      "validate-dsl4",
      "--localized-story",
      "--input",
      path.join(storyRoot, "main.k4.yml"),
    ]);
    run([
      ...buildArgs,
      "--embedded-source-documents",
      "--output",
      path.join(temporary, editable),
    ]);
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
    const results = [editable, player, web.output.path];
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
  return { release, base, cli: builder.cli };
}

export async function buildLighthousePlayback(
  outputDirectory: string,
): Promise<LighthousePlaybackManifest> {
  const { release, base, cli } = await readLighthouseBuildInputs();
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
    const buildArgs = lighthouseBuildArgs(basePath, temporary);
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
        cli, ...buildArgs, "--distribution-profile", "compiled", "--output", output,
      ], { stdio: "inherit" });
      const bytes = await readFile(output);
      outputs.push({ locale, path: filename, size: bytes.length, sha256: digest(bytes) });
    }
    const manifest = { runtime: appRuntimeIdentity(release), outputs };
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
  const { release, base, cli } = await readLighthouseBuildInputs();
  const outputDirectory = path.join(projectRoot, ".tmp/lighthouse");
  const outputs = await buildLighthouseFromBase({
    base,
    cli,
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
