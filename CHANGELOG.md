# Changelog

All notable changes to node-version-call-local are documented here.

## [1.1.9] - 2026-12-29

### Fixed

- Importing the ES module build from node -e, node -p or a script piped to Node no longer resolves files and dependencies from the current directory (or crashes); it now behaves as it does from a script file.

## [1.1.8] - 2026-12-28

### Fixed

- Depends on semver 5.7.3, which fixes a ReDoS in range parsing (GHSA-rfgr-cjwv-66j6).
