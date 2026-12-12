## Documentation

Public API JSDoc follows Effect's guidance in `.agents/skills/jsdocs` (adapted from `Effect-TS/effect`, MIT, copyright
Effectful Technologies Inc). Load that skill before writing or reviewing JSDoc. `pnpm jsdocs --check` enforces it.

### Stability tags

Roots, export specifiers, and root namespaces require `@stability stable`, `@stability unstable`, or
`@stability experimental` (`unstable` may break in minor releases; `experimental` may break in patch releases; `stable`
follows semver). Tag any API that exposes a third-party dependency's types or instances `@stability unstable` (or
`experimental` when the module is already `experimental`); runtime built-ins and inherent framework bindings are
exempt.{{stabilityNote}}

## Changesets

Changes to the package come with a changeset (`pnpm changeset`). In `0.x`, anything that can break an existing caller (a
removed export path, a narrowed signature, or input that is newly rejected) gets a `minor` changeset, not `patch`.

## Validation

| Change type                    | Validation                                                               |
| ------------------------------ | ------------------------------------------------------------------------ |
| Runtime source or test changes | `pnpm check`, `pnpm lint`, `pnpm test <files>`                           |
| JSDoc text, category, link     | `pnpm jsdocs --check`                                                    |
| JSDoc examples                 | `pnpm jsdocs --check`, `pnpm check`, `pnpm lint`, `pnpm test <src file>` |

- `pnpm check` typechecks with `tsrs`.
- `pnpm lint` runs `effect-tsgo oxlint`, `dprint check`, and `effect-library-kit sync --check`.
- `pnpm jsdocs --check` checks public JSDoc and writes the API model.
- `pnpm test` runs the test suite. Report any commands that could not be run.
