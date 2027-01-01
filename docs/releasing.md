# Releasing

1. Create `release/vX.Y.Z` from `dev` and merge `main` into it.
2. On that branch, set the version in every `package.json` (root, `apps/desktop`, `apps/extension`, `packages/core`, `docs`), date the CHANGELOG section and update the README roadmap.
3. Open a pull request into `main` and merge it with a merge commit.
4. Tag `vX.Y.Z` on `main` and publish a GitHub Release. The [release workflow](https://github.com/sudeatesoglu/mocha/blob/dev/.github/workflows/release.yml) checks that the tag is on `main` and matches the version of the app and the extension, then attaches the installers and the extension and publishes the docs site.
5. Open a pull request that merges `main` into `dev`; it is squash-merged like every pull request into `dev`. Check that the CHANGELOG's released section matches `main` and that newer entries stay under `[Unreleased]`.
