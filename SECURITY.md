# Security Policy

## Supported versions

We release security patches for the current minor version line. Please upgrade to the latest patch to receive fixes.

| Version | Supported |
| :------ | :-------- |
| 3.1.x (latest: 3.1.7) | ✅ |
| 3.0.x | ❌ |
| < 3.0 | ❌ |

## Reporting a vulnerability

If you discover a security vulnerability in Attic, please **do not open a public issue**.

Instead, report it privately via:

- [GitHub Security Advisories](https://github.com/FabienCouprie/attic/security/advisories/new)
- Email: [atticofsound@free.fr](mailto:atticofsound@free.fr)

Please include:

- A clear description of the vulnerability.
- Steps to reproduce it.
- Affected version(s) and platform(s).
- Potential impact.
- Suggested fix or mitigation (optional).

## Disclosure policy

We follow a coordinated disclosure process:

1. We acknowledge receipt of your report within 5 business days.
2. We investigate the issue and work on a fix.
3. We release a security patch and publish a GitHub Security Advisory.
4. We credit you in the advisory and in the acknowledgments section below, unless you prefer to remain anonymous.

## Security updates

Security fixes are released as patch versions (for example, `3.1.7` → `3.1.8`). They are announced through:

- GitHub Releases
- A GitHub Security Advisory
- A pinned issue in the repository when the issue is critical

Always keep your installation updated to the latest supported version.

## Accepted risks

Advisories that cannot be fixed by any change we can make, and why we accept
them. Each entry records the analysis so it does not have to be redone at every
review.

### `adm-zip` — GHSA-vwc7-r8mq-g2x9 (moderate, dismissed as *not used*)

> adm-zip extraction follows destination symlinks, allowing arbitrary file overwrite

**No patched version exists.** 0.6.0 is the latest release and the advisory
covers `>= 0.5.9, <= 0.6.0`. The only version outside that range is 0.5.8 — ten
patch releases back, and npm itself classifies the downgrade as breaking.

**The advisory targets `extractAllTo` and `extractEntryTo`. Attic never calls
either.** Verified across `electron/`, `scripts/` and `src/`: no occurrence. The
only place the app reads a `.zip` is the node importer, which iterates entries
itself and writes each one with `fs.writeFileSync`, after resolving and
validating the destination against the installation directory (see
`electron/extraire-node-zip.cjs`, and its Zip Slip tests).

**We cannot remove the dependency.** `onnxruntime-node` declares `adm-zip`
itself, so it stays in the tree even if our own code stops using it — and
dropping `onnxruntime-node` would remove Demucs, Stable Audio 3 and SDXS-512.
Forcing 0.5.8 through `overrides` would likely break that package's install
script, which *does* call `extractEntryTo`: we would trade a vulnerability we
never exercise for ONNX binaries that no longer install.

**The one place the vulnerable API does run** is `onnxruntime-node`'s install
script, extracting an archive it downloaded from Microsoft's CDN during
`npm install` — on a developer machine, not in the shipped application.

*Re-examine this entry if `adm-zip` publishes a patched release, or if the app
ever starts calling an adm-zip extraction API.*

### `sprintf-js` — GHSA-hp3w-g68c-fv3c / CVE-2026-97058 (moderate, dismissed as *tolerable risk*)

> sprintf-js vulnerable to denial of service through unbounded precision
> specifiers

**No patched version exists.** The advisory covers `<= 1.1.3`, and 1.1.3 is the
latest published release: there is no version to move to, so an `overrides`
entry would have nothing to point at.

**It is not in the shipped application.** Verified with `npm ls sprintf-js
--omit=dev`, which returns an empty tree. It reaches the repository only through
development dependencies, by two paths: `@huggingface/transformers` →
`onnxruntime-node` → `global-agent` → `roarr`, and `@tensorflow/tfjs` →
`argparse`. Dependabot classifies the alert as `development` scope for the same
reason.

**What the advisory needs is an attacker-controlled format string.** `roarr` is
a logger and `argparse` formats usage messages; both build their format strings
from literals in their own source. Nothing in Attic passes user input, file
content or network data to either as a format.

**We cannot remove the dependency.** Both paths are transitive and start at
packages we need at build time. `argparse` 2.x did drop `sprintf-js` and
declares no dependencies at all, but it is a rewrite with a different API, and
`@tensorflow/tfjs` declares `argparse@1.0.10`: forcing 2.x on it through
`overrides` would be an untested substitution on a package we do not control.
The tree already carries both, 1.0.10 under `@tensorflow/tfjs` and 2.0.1 under
`electron-updater`.

**The alert is dismissed, not ignored.** It is recorded on GitHub as a tolerable
risk, pointing back to this section, so that the analysis above is what a future
reviewer finds rather than a silence.

*Re-examine this entry if `sprintf-js` publishes a patched release, if either
path reaches the production tree, or if any of our own code starts formatting
with a string it did not write itself.*

### `glob` 7.2.3 — GHSA-c6wh-w8c3-cv3g / CVE-2026-144291 (moderate, dismissed as *inaccurate*)

> Glob: Absolute `ignore` pattern silently bypassed when `root`/`cwd` path
> contains braces

**The flaw is not in the version we carry.** GitHub lists every release up to
14.0.5, but the defect lives in the `Ignore` class that glob 9 introduced. That
class pastes the resolved `root`/`cwd` path into a pattern string, escapes it
without `magicalBraces`, and parses it again, so braces in the path get
expanded and the ignore rule stops matching. The advisory was tested on 14.0.4
only and says that earlier versions were not checked. Our only copy is glob
7.2.3, which has no such class: `common.js` compiles each ignore pattern
exactly as the caller wrote it and matches it against the paths it returns.
`root` and `cwd` are never pasted into a pattern.

**Reproduced against both sides.** We made the same calls on a directory named
`racine-simple` and on one named `racine{7,8}`, in the five forms the advisory
describes, using copies installed outside the repository. The braces changed
the result in:

- 0 of 5 forms with 7.2.3 as published, with its own `minimatch` 3.1.5;
- 2 of 5 with 14.0.5, the two ignore rules anchored at `root`;
- 0 of 5 with 14.0.6.

A sixth form, where the caller pastes the path into its own pattern, differs
in all three versions, the fix included. That is how glob syntax works, not
this defect.

**Attic never runs it, and does not ship it.**

- Our own code imports neither `glob` nor `rimraf`.
- `@csound/browser` 6.17.3 declares `rimraf` 3, hence the alert's runtime
  scope, but never loads it. The only mention of it in the package is its
  `package.json`.
- `app-builder-lib` 26.15.3 calls only `createPackageFromStreams` and
  `statFile` from `@electron/asar` 3.4.1. Inside asar, glob is reached only
  through `createPackageWithOptions`, and the release build sets `asar: false`
  anyway.
- The Windows target is `nsis` only. `electron-winstaller`, Squirrel's
  builder, never runs, and neither does the `temp` → `rimraf` 2 chain under
  it.
- The release workflow cuts the dependencies down to four packages before
  packaging. Their production closure, 34 packages read from the lockfile,
  contains no glob. The same walk over all our dependencies does find 7.2.3,
  through `@csound/browser`.
- Since the `minimatch` override of alerts 127 and 128, glob 7.2.3 runs with
  `minimatch` 11 and throws on any wildcard pattern (see `CHANGELOG.md`). Any
  caller that did exercise it would fail loudly.

**Forcing glob 14 would break the packages that ask for 7.** An override to
14.0.6 would close the alert through the lockfile. But glob 14 cannot be
called as a function, and its `glob()` takes no callback:

- `rimraf` 2 and 3 would throw on a wildcard path;
- the `promisify(glob.glob)` in `@electron/asar` 3.4.1 would never resolve.

Upgrading those packages does not help either:

- `@csound/browser` 7 ships a different Csound engine;
- `app-builder-lib` pins `@electron/asar` 3.4.1;
- `temp` 0.9.4 is its latest release, and it still requires `rimraf` ~2.6.2.

**The alert is dismissed as inaccurate on GitHub**, with a pointer to this
section.

*Re-examine this entry if an advisory names glob 7 itself, if glob reaches the
production tree, or if any of our own code starts calling glob.*

## Acknowledgments

We thank the following people who have responsibly reported security vulnerabilities in Attic:

*(No vulnerabilities reported yet.)*
