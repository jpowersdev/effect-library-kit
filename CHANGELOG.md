# @jpowersdev/effect-library-kit

## 0.1.2

### Patch Changes

- [`6eb0b26`](https://github.com/jpowersdev/effect-library-kit/commit/6eb0b264f6e6600f46c41639e30196f57b1bee3b) Thanks [@jpowersdev](https://github.com/jpowersdev)! - Update `dprint.json` to `typescript-0.104.2.wasm` and `"semicolons": "asi"` for compatibility with `@dprint/typescript@0.104+`.

- [`6c07fdd`](https://github.com/jpowersdev/effect-library-kit/commit/6c07fddb9320955c75181b8574b5c59544452aab) Thanks [@jpowersdev](https://github.com/jpowersdev)! - Bundle `typescript@^5.9.3` as a direct dependency (instead of a peerDependency) so `elk jsdocs` and `elk circular` work in TypeScript 7 repositories, report unexpected CLI errors/defects to stderr instead of exiting silently, and default `elk new` to `typescript@^7.0.2`.

## 0.1.1

### Patch Changes

- [`8970054`](https://github.com/jpowersdev/effect-library-kit/commit/8970054753c08732928b1b0c2b642711ad0adaa6) Thanks [@jpowersdev](https://github.com/jpowersdev)! - Read the `elk --version` output from `package.json` instead of hardcoding `0.1.0`.
