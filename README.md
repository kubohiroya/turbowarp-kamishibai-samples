# TurboWarp Kamishibai Samples catalog

[日本語](README.ja.md) · [Published catalog](https://kubohiroya.github.io/turbowarp-kamishibai-samples/)

This repository maintains the Samples catalog, its listings, and the site's own documents. Each work maintains its source, build, and publication in its own repository, and the catalog links to the versioned URLs recorded in [the published work destinations](site/independent-work-pages.json). The copies this site used to serve at `stories/<work>/` are gone.

## Develop and verify

Use the Node.js and pnpm versions in `.nvmrc` and `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm check
```

The check runs the catalog tests and type checker and builds the site in `dist/`. The build publishes the catalog together with the site's own documents in `site/`: the rights listing in `site/licenses/` and the material in `site/resources/`.

Each work's own repository pins the app release it was built from. The catalog pins no app version and publishes no `app-release.json`; read the `app-release.json` and the build lock in the work's repository instead.

Update catalog entries in [site/works.json](site/works.json) and distribution metadata in [site/work-delivery.json](site/work-delivery.json). [WORKS_POLICY.md](WORKS_POLICY.md) describes listing and rights requirements.

The site's code and files without a separate notice are licensed under [MPL-2.0](LICENSE).
