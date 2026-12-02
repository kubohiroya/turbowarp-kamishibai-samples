# TurboWarp Kamishibai Samples catalog

[日本語](README.ja.md) · [Published catalog](https://kubohiroya.github.io/turbowarp-kamishibai-samples/)

This repository maintains the Samples catalog, its listings, and compatibility for its historic Pages URLs. Each work maintains its source, build, and publication in its own repository. See [the published work destinations](site/independent-work-pages.json).

## Develop and verify

Use the Node.js and pnpm versions in `.nvmrc` and `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm check
```

The check runs the catalog tests and type checker and builds the site in `dist/`. The initial build checks out the pinned Samples snapshot specified in [site/legacy-publication.json](site/legacy-publication.json). The build verifies size and SHA-256 before placing the files at their historic paths.

Update catalog entries in [site/works.json](site/works.json) and distribution metadata in [site/work-delivery.json](site/work-delivery.json). [WORKS_POLICY.md](WORKS_POLICY.md) describes listing and rights requirements.

The site's code and files without a separate notice are licensed under [MPL-2.0](LICENSE).
