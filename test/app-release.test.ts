import { parse } from "yaml";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "vitest";
import { appBasePath, readAppRelease } from "../scripts/app-dependency.ts";
import {
  appReleaseCheckSummary,
  checkAppReleaseDrift,
  defaultAppReleasePolicy,
  publishedAppReleaseDiffers,
  readAppReleasePolicy,
  resolveAppRelease,
  selectAppRelease,
  syncAppRelease,
} from "../scripts/app-release.ts";

const repo = "kubohiroya/turbowarp-kamishibai-app";
const api = `https://api.github.com/repos/${repo}`;
const makeRelease = (tag: string) => ({
  tag_name: tag,
  draft: false,
  prerelease: tag.includes("-"),
  published_at: "2026-10-20T00:00:00Z",
  assets: [] as { name: string; size: number; digest?: string }[],
});
function upstream(corrupt = false) {
  const version = "4.0.0-rc.30";
  const tag = `v${version}`;
  const commit = "a".repeat(40);
  const bytes = Buffer.from("verified-base");
  const artifact = {
    filename: `kamishibai-${version}.sb3`,
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    url: `https://github.com/${repo}/releases/download/${tag}/kamishibai-${version}.sb3`,
  };
  const release = makeRelease(tag);
  release.assets = [
    {
      name: artifact.filename,
      size: bytes.length,
      digest: `sha256:${artifact.sha256}`,
    },
  ];
  const raw = `https://raw.githubusercontent.com/${repo}/${commit}`;
  const routes = new Map<string, unknown>([
    [`${api}/releases?per_page=100&page=1`, [release]],
    [`${api}/commits/${tag}`, { sha: commit }],
    [
      `${raw}/release-metadata/${version}.json`,
      {
        version,
        sourceIdentity: `sha256:${"b".repeat(64)}`,
        artifact,
        publication: { github: { tag } },
      },
    ],
    [`${raw}/package.json`, { version }],
    [artifact.url, corrupt ? Buffer.from("x".repeat(bytes.length)) : bytes],
  ]);
  const fetchImplementation = async (url: string, options?: RequestInit) => {
    assert(routes.has(url), `Unexpected URL: ${url}`);
    const headers = options!.headers as Record<string, string>;
    if (!url.startsWith("https://api.github.com/"))
      assert.equal(headers.Authorization, undefined);
    const value = routes.get(url);
    return new Response(
      Buffer.isBuffer(value) ? new Uint8Array(value) : JSON.stringify(value),
    );
  };
  return { fetchImplementation, routes, release, artifact, bytes, commit };
}

test("selects published numeric RCs and stable releases while excluding drafts", () => {
  const releases = ["v3.2.3", "v4.0.0-rc.9", "v4.0.0-rc.30", "v4.1.0"].map(
    makeRelease,
  );
  releases.push({ ...makeRelease("v4.0.0-rc.99"), draft: true });
  assert.equal(selectAppRelease(releases).tag_name, "v4.0.0-rc.30");
  assert.equal(
    selectAppRelease([...releases, makeRelease("v4.0.0")]).tag_name,
    "v4.0.0",
  );
  assert.throws(() => selectAppRelease([makeRelease("v3.2.3")]));
});

test("keeps the published stable series ahead of later RCs", () => {
  const releases = ["v4.0.0", "v4.0.1-rc.99", "v4.0.10-rc.1"].map(makeRelease);
  releases.push({ ...makeRelease("v4.0.20"), draft: true });
  assert.equal(selectAppRelease(releases).tag_name, "v4.0.0");
  assert.equal(
    selectAppRelease([
      ...releases,
      makeRelease("v4.0.9"),
      makeRelease("v4.0.10"),
    ]).tag_name,
    "v4.0.10",
  );
});

test("verifies the downloaded artifact against tagged metadata and GitHub digest", async () => {
  const fixture = upstream();
  const { lock, bytes } = await resolveAppRelease({
    ...fixture,
    token: "test-token",
  });
  assert.equal(lock.commit, fixture.commit);
  assert.equal(lock.artifact.sha256, fixture.artifact.sha256);
  assert.deepEqual(bytes, fixture.bytes);
});

test("reads further release pages before selecting a version", async () => {
  const fixture = upstream();
  fixture.routes.set(
    `${api}/releases?per_page=100&page=1`,
    Array.from({ length: 100 }, () => makeRelease("v3.2.3")),
  );
  fixture.routes.set(`${api}/releases?per_page=100&page=2`, [fixture.release]);
  assert.equal((await resolveAppRelease(fixture)).lock.version, "4.0.0-rc.30");
});

test("rejects a corrupt newest artifact and missing assets without fallback", async () => {
  await assert.rejects(resolveAppRelease(upstream(true)), /hash differs/u);
  const fixture = upstream();
  fixture.release.assets = [];
  await assert.rejects(
    resolveAppRelease(fixture),
    /newest release has no Standard SB3/u,
  );
});

test("rejects builder/version mismatch and transport failures", async () => {
  const fixture = upstream();
  fixture.routes.set(
    `https://raw.githubusercontent.com/${repo}/${fixture.commit}/package.json`,
    { version: "4.0.0-rc.25" },
  );
  await assert.rejects(resolveAppRelease(fixture), /Builder version differs/u);
  const waits: number[] = [];
  await assert.rejects(
    resolveAppRelease({
      fetchImplementation: async () => new Response("", { status: 503 }),
      wait: async (ms) => {
        waits.push(ms);
      },
    }),
    /HTTP 503/u,
  );
  assert.deepEqual(
    waits,
    [2_000, 5_000, 10_000],
    "A persistent outage fails after bounded retries.",
  );
});

test("retries transient release download failures but not missing files", async () => {
  const fixture = upstream();
  const failures = new Map<string, Array<number | Error>>([
    [fixture.artifact.url, [504, new TypeError("fetch failed")]],
    [
      `https://api.github.com/repos/${repo}/commits/${fixture.release.tag_name}`,
      [429],
    ],
  ]);
  const waits: number[] = [];
  const { lock } = await resolveAppRelease({
    fetchImplementation: async (url, options) => {
      const failure = failures.get(url)?.shift();
      if (failure instanceof Error) throw failure;
      if (failure !== undefined) return new Response("", { status: failure });
      return fixture.fetchImplementation(url, options);
    },
    wait: async (ms) => {
      waits.push(ms);
    },
  });
  assert.equal(lock.version, fixture.release.tag_name.slice(1));
  assert.deepEqual(waits, [2_000, 2_000, 5_000]);

  let calls = 0;
  await assert.rejects(
    resolveAppRelease({
      fetchImplementation: async () => {
        calls += 1;
        return new Response("", { status: 404 });
      },
      wait: async () => assert.fail("A 404 is not retried."),
    }),
    /HTTP 404/u,
  );
  assert.equal(calls, 1);
});

test("updates only the shared manifest and base, preserving story settings deterministically", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "samples-app-release-test-"));
  try {
    const settings = JSON.stringify({
      dsl4: { blockAuthoring: { sourceSections: true } },
    });
    await mkdir(path.join(root, "stories/urashima"), { recursive: true });
    const configPath = path.join(root, "stories/urashima/sample.config.json");
    await writeFile(configPath, settings);
    const fixture = upstream();
    const first = await syncAppRelease({ root, ...fixture });
    assert.equal(first.changed, true);
    assert.equal((await readAppRelease(root)).commit, fixture.commit);
    assert.equal(await readFile(configPath, "utf8"), settings);
    assert.deepEqual(await readFile(appBasePath('4.0.0-rc.30', root)), fixture.bytes);
    assert.equal((await syncAppRelease({ root, ...fixture })).changed, false);
    await assert.rejects(syncAppRelease({ root, ...upstream(true) }));
    assert.deepEqual(await readFile(appBasePath('4.0.0-rc.30', root)), fixture.bytes);
    assert.equal(await readFile(configPath, "utf8"), settings);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("compares with the deployed release and fails on unavailable public status", async () => {
  const { lock } = await resolveAppRelease(upstream());
  assert.equal(
    await publishedAppReleaseDiffers(lock, async () => Response.json(lock)),
    false,
  );
  assert.equal(
    await publishedAppReleaseDiffers(
      lock,
      async () => new Response("", { status: 404 }),
    ),
    true,
  );
  await assert.rejects(
    publishedAppReleaseDiffers(
      lock,
      async () => new Response("", { status: 503 }),
    ),
    /HTTP 503/u,
  );
});

test("dependency check summary distinguishes no change, update and checkout comparison", async () => {
  const { lock } = await resolveAppRelease(upstream());
  const options = {
    changed: false,
    comparedWithPublished: true,
    checkedAt: "2026-10-23T12:00:00Z",
  };
  const unchanged = appReleaseCheckSummary(lock, options);
  assert.match(unchanged, /公開済みmanifest/u);
  assert.match(unchanged, /差分なし/u);
  assert.ok(unchanged.includes(lock.commit));
  assert.ok(unchanged.includes(lock.artifact.sha256));
  assert.ok(unchanged.includes(options.checkedAt));
  assert.match(unchanged, /公開完了はdeploy jobと公開URL/u);
  assert.match(
    appReleaseCheckSummary(lock, { ...options, changed: true }),
    /差分あり/u,
  );
  assert.match(
    appReleaseCheckSummary(lock, { ...options, comparedWithPublished: false }),
    /checkoutのsnapshot/u,
  );
});

test("release publication uses explicit events without a polling gate", () => {
  const workflow = parse(
    readFileSync(
      new URL("../.github/workflows/deploy.yml", import.meta.url),
      "utf8",
    ),
  );
  assert.equal(workflow.on.schedule, undefined);
  assert.deepEqual(workflow.on.push.branches, ["main"]);
  assert.ok("workflow_dispatch" in workflow.on);
  assert.ok("repository_dispatch" in workflow.on);
  assert.equal(workflow.jobs.resolve, undefined);
  assert.equal(workflow.jobs["build-and-deploy"].if, undefined);
  assert.ok(
    workflow.jobs["build-and-deploy"].steps.some(
      (step: { uses?: string }) => step.uses === "./.github/actions/verify",
    ),
  );
});

test("the declared range reproduces what the selection always did", async () => {
  // The range was implicit in the comparison before it could be declared. Whatever
  // repo-policy.json says now, it has to pick the same release as the unchanged default, or the
  // declaration changed behaviour while claiming not to.
  const declared = await readAppReleasePolicy(
    path.resolve(import.meta.dirname, ".."),
  );
  const releases = [
    "v3.2.5",
    "v4.0.0-rc.9",
    "v4.0.0-rc.30",
    "v4.0.12",
    "v4.0.13",
    "v4.1.0",
  ].map(makeRelease);
  assert.equal(
    selectAppRelease(releases, declared).tag_name,
    selectAppRelease(releases, defaultAppReleasePolicy).tag_name,
  );
  assert.equal(selectAppRelease(releases, declared).tag_name, "v4.0.13");
});

test("a declared range bounds the selection", () => {
  const releases = ["v4.0.9", "v4.0.12", "v4.0.13", "v4.0.20"].map(makeRelease);
  const series = "4.0";
  assert.equal(
    selectAppRelease(releases, { series, allowPrerelease: true, maximumVersion: "4.0.13" })
      .tag_name,
    "v4.0.12",
    "the upper bound is exclusive",
  );
  assert.equal(
    selectAppRelease(releases, {
      series,
      allowPrerelease: true,
      minimumVersion: "4.0.12",
      maximumVersion: "4.0.20",
    }).tag_name,
    "v4.0.13",
  );
  assert.throws(
    () =>
      selectAppRelease(releases, {
        series,
        allowPrerelease: true,
        minimumVersion: "4.0.21",
      }),
    /No published DSL 4\.0 release satisfies/u,
    "a range nothing satisfies must fail rather than fall back",
  );
});

test("prereleases can be refused, and another series can be followed", () => {
  const rcOnly = ["v4.0.0-rc.9", "v4.0.0-rc.30"].map(makeRelease);
  assert.equal(
    selectAppRelease(rcOnly, { series: "4.0", allowPrerelease: true }).tag_name,
    "v4.0.0-rc.30",
  );
  assert.throws(
    () => selectAppRelease(rcOnly, { series: "4.0", allowPrerelease: false }),
    /No published DSL 4\.0 release satisfies/u,
  );
  const mixed = ["v3.2.4", "v3.2.5", "v4.0.13"].map(makeRelease);
  assert.equal(
    selectAppRelease(mixed, { series: "3.2", allowPrerelease: false }).tag_name,
    "v3.2.5",
  );
});

test("a malformed declaration is refused, and a missing file means the default", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "samples-app-policy-"));
  try {
    assert.deepEqual(await readAppReleasePolicy(root), defaultAppReleasePolicy);
    const write = (app: unknown) =>
      writeFile(
        path.join(root, "repo-policy.json"),
        JSON.stringify({ dependencies: { app } }),
      );
    await write({ series: "4.0", allowPrerelease: true });
    assert.deepEqual(await readAppReleasePolicy(root), {
      series: "4.0",
      allowPrerelease: true,
    });
    for (const app of [
      { series: "4" },
      { series: "4.0.1" },
      { series: "4.0", allowPrerelease: "yes" },
      { series: "4.0", minimumVersion: "4.1.0" },
      { series: "4.0", maximumVersion: "4.0" },
      { series: "4.0", minimumVersion: "4.0.13", maximumVersion: "4.0.12" },
      { series: "4.0", minimumVersion: "4.0.13", maximumVersion: "4.0.13" },
    ]) {
      await write(app);
      await assert.rejects(readAppReleasePolicy(root), JSON.stringify(app));
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("the drift check reports a newer release and writes nothing", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "samples-app-drift-"));
  try {
    const fixture = upstream();
    await syncAppRelease({ root, ...fixture });
    const manifestPath = path.join(root, "app-release.json");
    const pinned = await readFile(manifestPath, "utf8");

    // The pin already is what upstream offers.
    const same = await checkAppReleaseDrift({ root, ...fixture });
    assert.equal(same.changed, false);
    assert.equal(same.committed.commit, fixture.commit);
    assert.equal(same.available.commit, fixture.commit);

    // An older pin: the check must say so without moving the workspace to the newer release, which
    // is the whole point of building the deploy from the committed pin.
    const older = {
      ...(JSON.parse(pinned) as Record<string, unknown>),
      commit: "c".repeat(40),
    };
    await writeFile(manifestPath, `${JSON.stringify(older, null, 2)}\n`);
    const drifted = await checkAppReleaseDrift({ root, ...fixture });
    assert.equal(drifted.changed, true);
    assert.equal(drifted.committed.commit, "c".repeat(40));
    assert.equal(drifted.available.commit, fixture.commit);
    assert.equal(
      await readFile(manifestPath, "utf8"),
      `${JSON.stringify(older, null, 2)}\n`,
      "the check must not rewrite app-release.json",
    );
    assert.deepEqual(
      await readFile(appBasePath('4.0.0-rc.30', root)),
      fixture.bytes,
      "the check must not replace the base SB3",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("no workflow follows a published app release as a side effect", async () => {
  // Following is a reviewed `pnpm update:app-release`. A workflow that runs the module without
  // --check rewrites app-release.json and the base SB3 in its workspace, which is how the Pages
  // deploy came to build against a release the repository had not followed.
  const repoRoot = path.resolve(import.meta.dirname, "..");
  for (const file of [
    ".github/actions/verify/action.yml",
    ".github/workflows/ci.yml",
    ".github/workflows/deploy.yml",
    ".github/workflows/publish-sb3.yml",
    ".github/workflows/scheduled-verify.yml",
  ]) {
    for (const line of (await readFile(path.join(repoRoot, file), "utf8")).split("\n")) {
      // Only what the workflow runs, not what its comments mention.
      if (line.trimStart().startsWith("#")) continue;
      if (!line.includes("scripts/app-release.ts")) continue;
      assert(
        line.includes("--check"),
        `${file}: ${line.trim()} must pass --check so the workspace pin is left alone.`,
      );
    }
  }
});
