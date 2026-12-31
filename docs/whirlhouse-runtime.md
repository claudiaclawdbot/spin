# Whirlhouse Mac runtime

Whirlhouse 6.2.1 carries its own Node process, Oh My Pi executable, project terminal and WebKit helper. The earlier SPIN app, Homebrew, Bun and an npm install are unnecessary for these components. A new user still needs an appropriate provider account. Direct Codex and Claude integrations use their own local clients. Project-specific tools and Git must be available to work on a repository.

## Build the private preview

On macOS 14 or newer with Command Line Tools, run from the project root.

```sh
bash scripts/whirlhouse-runtime.sh --check
bash scripts/build-daily.sh --whirlhouse --test
```

The first command compares the OMP pin to the latest stable upstream release. It exits with status 2 on a difference and leaves the app unchanged. The build uses the reviewed inputs in [the runtime manifest](../app/whirlhouse-runtime.json) and validates SHA-256 for each cache entry on every build. The first build downloads for the current Mac architecture. Later builds can use the verified files under `dist/whirlhouse-cache` offline. No model request, API key, provider login or package install script is part of packaging.

The build creates `dist/Whirlhouse.app`, a ZIP and its digest. Before archiving, it verifies nested signatures. With `--test` it checks bundled executable resolution with an empty home and a system-only PATH, then runs the application bridge smoke check. The application is signed ad hoc for private development. Keep the last working app until the replacement passes these checks.

## Update a component

1. Review the release and platform requirements. Read the [OMP release assets](https://github.com/can1357/oh-my-pi/releases), [cmux release assets](https://github.com/manaflow-ai/cmux/releases) or [Node distribution checksums](https://nodejs.org/dist/). For GitHub, use each tagged release's asset digest from the API. For Node, verify the matching platform archive against the release's signed checksum file.
2. Update the relevant version and both architecture digests in the manifest. For OMP and cmux, review the license at that tag and pin its SHA-256. Never accept an unexplained changed digest at an existing tag.
3. Run the focused integration tests and rebuild. For an OMP upgrade, check CLI flags, authentication, RPC events and cancellation. For a terminal upgrade, open a disposable project, verify both panes and confirm the right-hand pane reports the expected Git commit. A build for one architecture does not verify another.
4. Replace the app as a unit after closing active work. To roll back, restore the previous app and retain project state. Do not run an embedded self-updater against the signed app.

The cmux helper uses a separate application identifier and user-private socket. The packaging step disables automatic update checks and removes URL and document registrations from the helper. A trusted OMP workspace has a distinct identity to avoid reusing its session when opening an ordinary workspace. Changing the project's trust level does not terminate already-open interactive terminals.

The runtime manifest and third-party licenses ship in `Contents/Resources`. Source availability for cmux and any changes, appropriate signing, notarization and release review must be handled before public distribution.
