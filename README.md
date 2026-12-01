# turbowarp-kamishibai-samples

English | [日本語](README.ja.md)

This repository holds the work catalogue, scripts, per-work assets, generation settings, verification and published artifacts for `TurboWarp-Kamishibai`. The published site presents them as the TurboWarp Kamishibai work library.

Work library: <https://kubohiroya.github.io/turbowarp-kamishibai-samples/>

Each work's listing category, rights information and distribution form are kept in [`site/works.json`](site/works.json), whose format is defined by [`site/works.schema.json`](site/works.schema.json). For how official samples, community works and external works are treated, see [`WORKS_POLICY.md`](WORKS_POLICY.md). External works are listed as links only; this site does not redistribute their data.

Urashima Tarō is maintained in two workspace packages: [DSL 3.2](packages/turbowarp-kamishibai-samples-urashima-3/) and [DSL 4.0](packages/turbowarp-kamishibai-samples-urashima-4/). The site assembles both under the unchanged [work URL](https://kubohiroya.github.io/turbowarp-kamishibai-samples/stories/urashima/).

- `source.txt`: the build-time script, which refers to source assets with `file:`
- `urashima.txt`: the converted public script shared by editor and player
- `urashima.k4.yml`: DSL 4.0 YAML converted from `urashima.txt` by the official CLI
- `assets/images/`: 24 source image files
- `assets/sounds/`: 22 source audio files, unified to MP3 for web playback compatibility
- `assets.lock.json`: names, targets, hashes and metadata for the 44 embedded assets
- `sample.config.json`: generation settings for `generic` / `editor` / `player` and the web build
- `artifacts.lock.json`: sizes and SHA-256 of the reproducible artifacts
- `base/kamishibai.sb3`: the DSL 3.2 `generic` base, generated from an app commit that already carries the pose-recognition cue sound

`stories/my-urashima/` is a dependent story for workshops. Besides the DSL 3.2 build, it also produces `my-urashima-4.0.sb3` — which embeds no script, carries a `Princess` sprite whose only costume is the Princess PNG, and includes the Urashima Tarō project assets — and its web build. Its generation rules and how to update it are described in [`stories/my-urashima/README.md`](stories/my-urashima/README.md).

`stories/tutorial/` holds the four-scene work for the DSL 4.0 tutorial, its starter, its addition kit, a self-contained SB3 and the pinned information for the web build. Taking the published TurboWarp-Kamishibai confirmed in `app-release.json` as its input, it publishes Pages and the work list with `publication.enabled` turned on. The docs repository uses that published URL and its integrity to perform its capture and tutorial publication. Its generation rules and how to roll back are described in [`stories/tutorial/README.md`](stories/tutorial/README.md).

“Light the Lighthouse” demonstrates Japanese, English and French choice labels in DSL 4.0. The story folder includes the source and the build steps for a compatible public App release. [Light the Lighthouse](stories/lighthouse/README.md)

The official Urashima Tarō runtime artifact uses DSL 3.2 SVG Text, and demonstrates named styles, relative font sizes and a multi-line Narration actor. The work library also distributes the DSL4.0 YAML script converted and verified by the official CLI, an SB3 project file and a single-file HTML web build. Compatibility with the deprecated older Text Asset is covered by a test fixture kept separate from the official script.

`pnpm build` uses the fully pinned TurboWarp-Kamishibai 3.2 npm builder, the 3.2 generic base published with app release v3.2.5 (commit `6107ce0`) and pinned by hash, a 4.0 generic base and 4.0 builder pinned by commit and hash, and `@turbowarp/packager` `3.13.0`, to produce:

- `_urashima.sb3` (`editor`): no embedded script, embedded assets; for story authors to edit
- `urashima.sb3` (`player`): script and assets embedded; for distribution and playback
- `my-urashima.sb3` (`dependent editor`): depends on `urashima`, embeds no script, carries the Princess-only sprite; for teaching
- `web/index.html`: a single HTML file with images, audio and script embedded, taking only `player` as its input
- `urashima-4.0.sb3` / `web-4.0/index.html`: offline builds with the DSL 4.0 script, every asset and the pose model embedded
- `my-urashima-4.0.sb3` / `my-urashima/web-4.0/index.html`: the workshop build, which opens an external DSL 4.0 script through a file picker or drag and drop
- `tutorial-4.0.sb3` / starter ZIP / addition kit ZIP / `web-4.0/index.html`: the DSL 4.0 tutorial artifacts, reproduced, verified and published from the same app release

A leading `_` marks a file for a story author's own use. `player` means "for playback", not "playback only" in the sense of forbidding edits. When Pages builds, every artifact is generated into an empty `dist/` from pinned inputs. The DSL 4.0 SB3 files (release assets recorded in `sb3-assets.json`) are both the distribution source and the subject of reproducibility checks; the web HTML builds are generated rather than committed.

## License

The source code in this repository, and any content without its own license notice, is provided under the [Mozilla Public License 2.0](LICENSE) (SPDX: `MPL-2.0`). What that covers for the Urashima Tarō sample is stated in [`LICENSES.md`](packages/turbowarp-kamishibai-samples-urashima-4/LICENSES.md).

The images and the Teachable Machine project under `resources/20260801/` are licensed CC BY-SA 4.0. The teaching PDF added to the workshop distribution at build time is All rights reserved, Hiroya Kubo. For the exact boundaries, see [`resources/20260801/LICENSES.md`](resources/20260801/LICENSES.md).

## Build and verification

### Where the SB3 files are

The SB3 files under `stories/` are not in git. Each is an asset of a GitHub Release of this repository (`sb3-<date>-<hash>`), and `sb3-assets.json` records where it is and its size and SHA-256. The app's DSL 4.0 base is kept outside `stories/`, at `app-base/kamishibai-<version>.sb3`, one file per release, and comes from the app release that `app-release.json` names. It is an input, not a work's artifact: it is not published to the site and not recorded in `sb3-assets.json`. The download URLs for the works are still the Pages URLs; the releases are only where the files are kept.

- `pnpm sb3:fetch` downloads the missing SB3 files and checks their size and SHA-256. `pnpm check` and CI run it first. A file regenerated locally that differs from the record is reported, not overwritten (`--force` restores the recorded one).
- `pnpm sb3:status` lists the SB3 files that differ from the record, the ones not recorded, and the recorded ones missing locally.
- `pnpm sb3:publish` uploads the changed and new SB3 files as a new release and rewrites `sb3-assets.json`. A release is never changed afterwards, so a recorded URL keeps its bytes. Creating a release is an external operation like a push: get approval first, and include the rewritten `sb3-assets.json` in the pull request. When a work is removed, `node scripts/sb3-assets.ts forget <path>` drops its record.

```bash
npm install --global corepack@latest
corepack enable
pnpm install --frozen-lockfile
pnpm sb3:fetch
pnpm exec playwright install chromium
pnpm typecheck
pnpm test
pnpm build
pnpm test:web
pnpm verify
pnpm run check
pnpm run release:check
```

The build and verification scripts and the tests are written in TypeScript 6. Node's native type stripping runs the `.ts` files as they are, so there is no build output and no transpilation step beforehand (`node scripts/build-site.ts`). `pnpm typecheck` only type-checks, through `tsc --noEmit`, and `pnpm test` runs the tests with Vitest. Vite is used in this repository — which has no browser bundle — as the host for the Vitest configuration (`vite.config.ts`). A build that includes the pinned CLI needs Node 24 or newer.

The site header, navigation contract and `site-shell.css` come from the shared package `@kubohiroya/turbowarp-kamishibai-site-navigation`, which TurboWarp-Kamishibai also uses. `pnpm build` copies the package's `site-shell.css` into the published site, and `pnpm verify` checks that the published copy is byte-identical to the package. To change how the navigation renders, change and release the package, then update the dependency here. `.github/workflows/navigation-contract.yml` checks that no local copy of the renderer, contract or shell has come back.

`pnpm build` generates the DSL 3.2 and 4.0 SB3 files, the Packager web builds and the published site from an empty `dist/`, and verifies scripts, SB3 files, HTML, every asset, licenses, links and SHA-256. It also generates each web build twice from the same input and confirms the hashes match. `pnpm test:web` opens each web build through an HTTP server equivalent to Pages. In headless Chromium it verifies that DSL 4.0 Urashima Tarō starts its embedded script from the title screen with outside network access blocked; that my-urashima moves from the title to the menu, opens a `.k4.yml` through a file picker and starts the story; and that the published tutorial build can be played through all four scenes with a fake camera.

`pnpm test:web` also includes a regression test that opens the block script in the real TurboWarp editor. It loads `dist/stories/urashima/urashima-blocks-4.0.sb3`, generated in CI, from the file menu, and allows the embedded extension with "run extension without sandbox". It confirms 10 scenes and 174 instructions and the absence of undefined blocks, and moves each scene's heading into view to photograph it. It then edits the opening wait from `2` to `2.75` in a number input and applies it to the project with the document dialog’s "Convert, validate and save the displayed format" action. It saves the SB3 from the file menu, converts it back to YAML with the official CLI, and verifies that nothing but the changed wait has changed in meaning. File operations use the standard file-input and download paths rather than an OS-specific picker.

This editor regression test connects to the published [TurboWarp-Plus-Editor](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=en&twPlusYamlEditor=1). It does not depend on a published work — it verifies the SB3 generated in that run — but it can also fail because of an editor outage or a UI change. It runs even on pull requests that skip the DSL 3.2 verification. On its own it is `pnpm test:block-editor`, and to check a recorded SB3 (after `pnpm sb3:fetch`) without building, `pnpm test:block-editor --input stories/urashima/urashima-blocks-4.0.sb3`. The YAML comparison uses the same pinned builder as the other DSL 4.0 checks.

The acceptance criteria are that loading, displaying 10 scenes, editing on screen and the semantic comparison of the saved script all succeed. The per-scene images, the post-edit image, the interaction trace, the saved SB3 and the YAML written back are stored under `.tmp/block-editor-browser/run-*/`. On failure the last screen, the failing phase and the error log are stored too, and the shared action used by CI, Pages and the scheduled verification keeps them as the `block-editor-regression` artifact for 7 days. To roll back, restore the editor-check registration in `run-web-checks.ts` and the artifact-storing step of the shared action to their state before this change.

CI and Pages build with the app release that `app-release.json` pins. They verify the commit, the release metadata and the SB3 size and SHA-256 of that tag, line the base SB3 itself up with the player and editor builders on that one release, and then generate and verify every DSL 4 distribution against the committed locks. Following upstream is `pnpm update:app-release` and a reviewed pull request, never a side effect of CI or Pages; those runs only report whether a newer published release is available. That update prefers the app's latest published stable DSL 4.0 release, and uses a release candidate only in historical snapshots from before a stable release existed. The whole base is updated, title and menu images included; there is no practice of swapping only the extension.

The provenance is recorded in `app-release.json` and in each artifact lock, and `app-release.json` is placed on the published site as well.

To update to upstream locally, run `pnpm update:app-release`, then point `TURBOWARP_KAMISHIBAI_APP_ROOT` at an app checkout of the recorded commit and run `pnpm update:dsl4-artifacts`. The block-authoring CLI uses that same commit. Node.js 24 or newer is required. An ordinary local build uses the recorded dependencies and does not need to resolve the latest version every time.

Pages runs on updates to main, on manual dispatch, and on an `app-release-published` repository dispatch. There is no scheduled poll of the app's published version. Every run fetches and verifies the pinned app release, and publishes only artifacts that passed. If fetching, verification or checking fails, publication stops and the previously verified published artifacts stay in place.

`app-release-published` is a receiving end. Releases in other repositories do not propagate automatically, and at the time this was investigated the app had no code to send that notification. After the app publishes a new version, Docs and Samples are updated by an approved manual dispatch or by an update to main, and the publication is confirmed as actually live.

Each run records in its job summary the time of the check, the verified release, the source commit, the SB3 hash, what it was compared against, and the difference verdict. The summary is the result of comparing dependencies; publication itself is confirmed from the deploy job and the published URL.

Compare the [Actions history](https://github.com/kubohiroya/turbowarp-kamishibai-samples/actions) with the [published `app-release.json`](https://kubohiroya.github.io/turbowarp-kamishibai-samples/app-release.json). A maintainer with write access who updates it by hand runs the following, then confirms that deploy succeeded and checks the version, commit and hash at the published URL:

```bash
gh workflow run deploy.yml --repo kubohiroya/turbowarp-kamishibai-samples --ref main
```

To roll back dependency information, distributions or the generation process, line them all up with the last verified set. Do not let the scheduled poll come back on its own.

A script-block SB3 uses the independent Stage hat `embedded YAML root [4.0] [filename]` to select its entry document. The script body belongs to the normal `embedded YAML [filename]` hat. An empty filename is not used to infer an entry document. The actual data behind each `file:` asset remains in its matching asset bundle.

Loading a block-script SB3 into the [TurboWarp-Plus-Editor](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?twPlusYamlEditor=1&blockEditorDialogs=1&lang=ja) and allowing the embedded extension without the sandbox lets you edit the JSON of a placed block as a form, from the block's icon. Besides the eight definitions, it covers `STEPS` of `recognize actor … pose steps` and `SPEC` of `actor … say spec` and `actor … think spec`. The 11 form registrations are verified by running the embedded extension, and both works are converted back to YAML to confirm they match their original scripts. To back the form UI out, drop `blockEditorDialogs=1` from the URL; the artifacts themselves are restored by reverting this change.

The canonical command for deliberately updating the DSL 4.0 SB3 files and web locks together is `pnpm update:dsl4-artifacts`. To update only the tutorial, use `pnpm update:tutorial-dsl4`.

The Stage scripts of each block-script SB3 are laid out by the editor's "Clean up Blocks". Because the editor's positions depend on the fonts of the machine running it, only these update commands open the TurboWarp-Plus-Editor (with Playwright and network access), run the clean-up, and record the result beside the SB3 as `<name>.stage-layout.json`. An ordinary build and CI apply that committed layout instead, so the rebuilt SB3 still matches the published bytes without a browser. When the App changes the Stage scripts, the recorded layout no longer applies; the build then reports the SB3 as stale until the update command records a new layout.

The DSL 4.0 web builds of Urashima Tarō and my-urashima use `dsl4.web.enabled` in their own `sample.config.json` as a feature flag fixed at startup. Left unset or `false`, Packager generation and the web lock update are skipped, the checked-in lock of the working version is kept, and the published route returns to a disabled "coming soon". To publish again, set it back to `true`; the match against the kept lock is then verified again.

The `# date:` line in a script is not updated by hand. `pnpm build` compares the SHA-256 of the script content excluding the date line against the artifact lock, and updates the date to the local date of the build environment only for scripts whose substance changed. If the content is the same, rebuilding the next day keeps the existing date and artifact hashes. The published script, SB3 and artifact lock that follow from a script change are all updated in the same build. A local run uses the OS time zone; CI and Pages releases on GitHub Actions state `Asia/Tokyo` explicitly.

When an artifact input other than a script — an asset, a generation setting — is changed deliberately, regenerate `packages/turbowarp-kamishibai-samples-urashima-3/artifacts.lock.json` with `pnpm update:artifacts-lock` before running `pnpm build`. The update command actually generates the SB3 and web builds, and replaces the lock file only after two generations of the web build match. An ordinary build continues to report unintended differences in the generation environment, other than the date, as errors.

On a pull request, `.github/workflows/ci.yml` only generates and verifies. After a merge to `main`, `.github/workflows/deploy.yml` runs the same verification again and publishes only a `dist/` that passed to GitHub Pages.

After a successful Pages deployment, the Urashima Tarō block-script SB3 is fetched fresh from the deployment's output URL, its size and SHA-256 are confirmed to match the SB3 in the `dist/` just published, and then the same real-screen regression test runs. Propagation delay and temporary fetch failures are waited out with a 15-second fetch timeout, a 10-second interval and at most 12 attempts. A persistent hash mismatch, or a failure in the screen interaction or the script comparison, fails the workflow. The screen test itself is not retried.

The acceptance criteria are that, with a matching SB3 fetched from the published URL, the 10 scenes and 174 instructions display, an instruction block can be edited and saved, and the saved script compares equal. The fetch URL, time, hash and retry history go to `.tmp/published-block-editor/run-*/download.json`, with the screen test's evidence underneath it, and both are kept as the `published-block-editor-regression` artifact for 7 days, failures included. By hand it is `node scripts/verify-published-block-editor.ts --base-url https://kubohiroya.github.io/turbowarp-kamishibai-samples/`, which needs the pinned builder and a `dist/` containing the SB3 just published. To roll back, restore the two steps at the end of the deploy workflow: the published-version verification and the artifact storage. The deployed site stays up even after a failed verification, so backing a work out means redeploying the earlier artifacts separately.

## Workshop distribution for 1 August 2026

The source material for the workshop is kept in `resources/20260801/`. The command below regenerates the published site, then collects the teaching PDF, the scripts and SB3 files of Urashima Tarō and my-urashima, and the license notices, into a directory and a ZIP:

```bash
pnpm run build-workshop-20260801
```

The output goes to `dist/workshop/20260801/` and `dist/workshop/20260801.zip`. The teaching PDF is taken by default from the neighbouring `turbowarp-kamishibai-app` repository, at `output/pdf/workshops/2026-08-01/tm-kamishibai-20260801.pdf`. To use another location, give an absolute path in `TURBOWARP_KAMISHIBAI_WORKSHOP_PDF`.

## Manual deployment

Install the GitHub CLI, authenticate with an account that may run Actions in this repository, then run:

```bash
gh auth status
pnpm deploy
```

`pnpm deploy` starts the existing `Deploy GitHub Pages` workflow against the remote `main`. The Actions run URL printed by the command shows its progress. Local uncommitted changes, and commits not pushed to `main`, are not published.

If something is wrong with a publication, stop the deploy workflow and revert the offending change. If only the web build is affected, set `web.enabled` to `false` in `sample.config.json`: that stops the web output and its route while the existing SB3 and script distribution carry on. If `player` is affected, stop the general route and fall back to the `editor`, which opens an external script. For a builder defect, return the dependency tags and the base SB3 to the last verified set, and verify and publish again from `workflow_dispatch` after the fix.

The implementation plan is tracked in these issues:

- [Sample generation and GitHub Pages publication](https://github.com/kubohiroya/turbowarp-kamishibai-samples/issues/1)
- [Generating, verifying and publishing Urashima Tarō](https://github.com/kubohiroya/turbowarp-kamishibai-samples/issues/2)
- [Generating and publishing the Packager web build](https://github.com/kubohiroya/turbowarp-kamishibai-samples/issues/7)
- [Generating DSL 4.0 SB3 and web builds automatically](https://github.com/kubohiroya/turbowarp-kamishibai-samples/issues/90)
- [The DSL 4.0 tutorial work, starter and addition kit](https://github.com/kubohiroya/turbowarp-kamishibai-samples/issues/94)

## Turning part of a script on and off

In a published block-script SB3, the purple "Kamishibai Block Script" palette offers "use this section [on/off]". Wrap a definition, or a run of instructions inside a scene; turning it off leaves the inside in place but takes it out of what runs. Save, then start the story again to see the effect. See the [illustrated instructions](https://kubohiroya.github.io/turbowarp-kamishibai-docs/4.0/block-author-guides/dsl-4.0-block-author-guide/#use-section).

The app's own default stays OFF; here, `dsl4.blockAuthoring.sourceSections: true` in `packages/turbowarp-kamishibai-samples-urashima-4/sample.config.json` passes `--block-sections true` at generation time. The 2-, 3- and 4-pose builds of my-urashima use the same setting. To back it out, revert that setting, the generation and verification changes, and the block SB3 files and locks together, then publish Pages again.

New distributed SB3 files do not emit the retired `kamishibai`, `kamishibaiConfig`, or `includeBlocks` declarations. Configuration and scenes share the named document, and the independent root names the entry document. The App retains compatibility when loading older SB3 files.

Generation materializes native media first, then runs the official `migrate-embedded-yaml` command from the same published App release and records the final SB3 in the artifact lock. Verification preserves every archived asset byte, target settings, variables, costumes and sounds, and checks scene and instruction order. To roll back, restore the previous verified App manifest, base SB3, generation code, SB3/Web artifacts, locks and labels together.

The branded edit button explicitly opts in to the document editor. Open a document icon to inspect its raw YAML, common YAML blocks and script blocks, then select the representation and choose "Convert, validate and save the displayed format". Saving the document updates the live Editor project; use the Editor file menu to download the SB3. Follow the local launch instructions for VSCode integration. The stable DSL3.2 distributions and playback links remain available.

### Block and Schema diagnostics in the published distribution

`pnpm test:block-diagnostics` fetches the Urashima Tarō block-script SB3 currently being served, checks its hash and size against the generated artifact, and loads it into TurboWarp-Plus-Editor. It injects an "if", a "repeat" and a "say" into a sprite's script in turn, and confirms the Japanese block and sprite names, switching to the code tab, expanding the parent, moving to and highlighting the target, and clean recovery once they are removed. The evidence is stored under `.tmp/published-block-diagnostics/`.

For read compatibility, the browser regression first checks the actual independent root and named document, then derives a separate local legacy fixture. That fixture combines `includeBlocks` on the Stage, an included script on one sprite, and `kamishibaiConfig` on another. The distributed SB3 is not rewritten. An asset definition is tested with an object whose `kind` is invalid, then an invalid string. Even when the diagnostic names the generated Stage YAML, the selected target and block IDs must match the original configuration sprite and asset block. Each edit must reach the VM before restarting, so both cases cannot accidentally inspect the previous value. It also checks parent expansion, scrolling, highlighting and normal startup after removing the temporary definition.

The test uses the published [TurboWarp-Plus-Editor](https://kubohiroya.github.io/turbowarp-plus-editor/editor.html?lang=ja). Failures retain the phase, diagnostics, expected and actual IDs, screenshots and trace. The shared verify action runs all five cases for PR CI and scheduled verification; the Pages workflow repeats them against the actually published SB3.

In CI on a pull request the same check is given the locally generated SB3; after Pages publishes, it uses the SB3 actually being served. The test blocks and values exist only inside that browser, and are never saved into a distributed SB3 or an original script.

### App dependency information and work settings

The only source of truth for the DSL 4.0 dependency version and commit, and for the source identity, size and SHA-256 of the Standard SB3, is `app-release.json` at the root. The playback CLI, the block-authoring CLI, the CI checkout and artifact verification all read that one manifest. Syncing a published release updates only the manifest and the base SB3; it does not rewrite work settings. The dependency information in a generated artifact lock is verification evidence, not a build input pin.

How far a sync may follow is declared separately, under `dependencies.app` in `repo-policy.json`: the `series` the works follow, whether an `-rc.N` release may be selected, and optional `minimumVersion` (inclusive) and `maximumVersion` (exclusive) bounds inside that series. It used to be written into the selection itself. The declaration is an input and the resolved pin is an output, which is why they live in different files: `repo-policy.json` is hand-edited policy, `app-release.json` is generated. Declaring nothing, or having no `repo-policy.json`, follows the 4.0 series as before.

Per-work output names, size limits and the flags for web and teaching publication are consolidated under `dsl4` in each `sample.config.json`. `runtime`, `version` or `releaseDependency` in a work setting, and a separate commit for authoring, are errors. Locally, the checked-in manifest is used, so the same published version builds without a network connection. To update the dependency version, run `pnpm update:app-release` and check the manifest and the base as one set.

Every build uses the committed pin, the Pages deploy and the scheduled run included. They report whether a newer published release is available (`node scripts/app-release.ts --check`, which writes nothing) and build the pin regardless. The deploy used to refresh the workspace to the newest published release first, which is how it came to build five works against App 4.0.13 while tekona's lock still recorded 4.0.12: the freshness check stopped the publish twice, and the site's bytes differed from the release assets. Following a release is a reviewed pull request, never a side effect of a workflow run.

Rolling this migration back means reverting, as a whole, the pull request that carries the settings, the shared reader and the CI changes. It does not change artifacts of the same published app version.

### Freshness checks while developing against another App

Every story builder compares its rebuild with the committed lock and fails with "… is stale; run pnpm update:…". That check is on for every ordinary build: `pnpm run check`, `pnpm run build`, `pnpm verify:*`, the pull request CI, the Pages deploy and `sb3:publish`.

It is also what stops a rebuild against an App the repository has not followed yet. Build with a newer release or a local build and every story fails there, so `pnpm run check` stops inside `build` before the browser checks or the site generation run. For that case only, the comparison can be turned into a report:

```bash
KAMISHIBAI_ALLOW_STALE_ARTIFACTS=1 pnpm run check
```

The difference is still printed, the lock is not rewritten, and nothing else changes. It is an environment variable rather than a setting in a file so that it cannot be committed: no workflow sets it, and `test/artifact-freshness.test.ts` checks that none does. The integrity verification of the base SB3 against `runtime.baseSha256` is a different check and stays on either way.

## Audio operations (Standard in 4.0)

The [audio playback sample](stories/audio-playback/README.md) exercises fadeIn, volume and fadeOut during playback, fadeOut on stop, and per-ID control. It uses the same published App, CLI and base SB3 as the other 4.0 works; the verified release is recorded in `app-release.json`.

## Repetition and branching in a story (Standard in 4.0)

[Three Visits](stories/three-visits/README.md) is a published sample for the Standard available from App 4.0.0-rc.44 onwards. The visit the three share is written once, and the endings are compared through each round's list and its conditions. No extra experimental flag is needed. The YAML build, the block build and both web builds are generated from the official base SB3 and a CLI at the same release commit, and the table can be edited in TurboWarp-Plus-Editor. Reproducible sample generation uses the CLI from the published release tag recorded in `app-release.json`. The samples for the stable 3.2 series are kept as they are.

## Published generation inputs and extension security

The current 4.0 samples use a CLI at the same verified published App commit recorded in `app-release.json`. Camera Source, Asset Cache and Bubble reach directly into the editor's internals, so they have to run outside the sandbox. TurboWarp-Plus-Editor does not support "with sandbox" for them, and shows "Required" above "without sandbox". Check where the extension came from and choose it deliberately. Granting camera access is a separate step in the browser.

See the [explanation of the dialogs and run modes, in English and Japanese](https://kubohiroya.github.io/turbowarp-kamishibai-docs/4.0/user-guides/user-guide-4.0/#extension-security). The works and published routes for the stable 3.2 series are kept.

rc.59 includes the builder preview teardown of App PR #1045 and the removal of sealed in #1042. The source and compiled distributions remain available. Older sealed works from rc.51 to rc.55 are not supported, so regenerate them as source or compiled from the original YAML and material. For reproducible generation, prepare the generating CLI from the commit of the published tag named in `app-release.json`, and line it up with the same version as the base SB3. The stable 3.2 works are not regenerated by this update.

## DSL4の宣言省略・簡易セリフの候補

[App #1083](https://github.com/kubohiroya/turbowarp-kamishibai-app/issues/1083)・[#1084](https://github.com/kubohiroya/turbowarp-kamishibai-app/issues/1084)に対応するCLI・ランタイムを使い、DSL4のブロック台本サンプル全8本を簡易方式で生成・検証できます。公開済み成果物とlockを保持し、別ディレクトリへ開発候補を出します。

```sh
node scripts/build-simplified-dsl4-candidates.ts \
  --app-root ../turbowarp-kamishibai-app \
  --output-dir .tmp/simple-native-dsl4
```

App側は対象実装を含むcheckoutで、先に`pnpm run build:lib`を実行します。出力先は新しいディレクトリを指定します。生成したSB3とYAMLは`*-simple-candidate`という別名になり、`verification.json`にAppのcommit・作業差分のハッシュ、runtimeのハッシュ、入力・出力のハッシュ、省略した宣言、保持した理由を記録します。候補を現在の公開版として扱いません。

SB3内に実在する背景・衣装・音は、実名への置換と宣言省略を試し、共通frontendで正規化した実行内容が等しい場合だけ適用します。同名spriteの最初の衣装と初期状態が一致するactor、既定値と一致するcover、初期値1のstartSceneIndexも同様です。動的・外部参照を確定できない宣言、file・remote素材、独自初期値、表紙の選択、必要な操作・認識設定を保持します。

textとsecondsだけのsay/thinkは簡易版になります。装飾・入力待ちなどを使うものはSPEC版を保持します。生成後は台本を読み戻して実行内容を比較し、埋込アセットの整合とランタイム読込も検証します。既存の公開版参照を更新する際は、対応Appの公開を確認してから従来の公開版追従経路で成果物とlockを揃えます。切戻しは既存の公開SB3・YAML・lockを使います。

## rc.68公開版と標準素材によるブロック台本

現在の対応Appと生成元commitは`app-release.json`を参照してください。rc.68以降の公開版に追従する生成では、ブロック台本の背景・衣装・音のfile素材をStage／スプライトの標準素材へ設定し、画像・音の実バイトと初期状態を照合してからasset・actor等の宣言を省略します。`Urashima`の`Urashima-walk-1`は元のPNGをそのコスチュームへ設定して実名参照します。YAML制作元のfile指定やposeモデル等の必要な宣言は保持します。

元のYAMLと生成ブロックの比較は、SB3実体を文脈として正規化した実行値と素材のSHA-256で行います。媒体の保持形式が変わっても画像・音・命令・初期状態が変わらないこと、text／secondsだけのsay/thinkは簡易版になり、高度なSPEC版は保持されることを検証します。Stageに音を追加した場合も、元の表紙が無音ならそれを保つcoverを明示します。旧file素材の配信用データは整合性を検証してから除き、保持するモデル等だけでbundleを作り直します。DSL4のWeb版は標準音のバイト列を音声命令から取得できるようPackagerのpackagedRuntimeをfalseにし、その設定をlockに記録します。公開前候補の生成コマンドは引き続き別出力用であり、公開済み成果物の上書きには使いません。

### Catalog configurations and action labels

The home page and the three story detail pages share `site/work-delivery.json` and one renderer. Each provided configuration has separate columns for **asset storage**, **script storage**, and **actions**. Asset storage distinguishes external URLs, internal paths to bundled files, and native costumes/backdrops/sounds. Mixed image/audio, model, and auxiliary-asset storage is stated explicitly. Script storage distinguishes externally loaded and embedded DSL4.0 YAML scripts from embedded DSL4.0 block scripts. DSL3.2 TXT scripts have a separate section.

Rows describe actual artifacts; they do not create nine combinations or reuse a YAML Web player for a block-script project. Web links inherit the declared action and its build-time flag. The my-urashima YAML row explains that the accompanying YAML must be downloaded and selected from the Kamishibai menu inside the Web player or SB3.

| Action | Japanese label | English label |
| --- | --- | --- |
| Play the matching published HTML player | Web版でプレイ | Play web version |
| Download this row's project | SB3をダウンロード | Download SB3 |
| Download the YAML source | DSL4.0 YAML台本をダウンロード | Download DSL4.0 YAML script |
| Download the TXT source | DSL3.2 TXT台本をダウンロード | Download DSL3.2 TXT script |
| Download the editable block-script SB3 | ブロック台本SB3をダウンロード | Download block-script SB3 |
| Edit that block project | TurboWarp-Plus-Editorで編集 | Edit in TurboWarp-Plus-Editor |

Downloads are ordinary links. Each block-script download link immediately precedes its large branded edit button. On narrow screens, each configuration stacks its asset, script, and action cells in that order. Unavailable artifacts do not become download links.

The home lists Urashima, my-urashima, and the earthquake-safety tutorial. Audio-playback and three-visits fixtures retain their existing URLs and build checks. Tutorial starter/addition-kit and two/three/four-pose workshop artifacts retain their existing download URLs.
