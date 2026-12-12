# jsdocs

Effect's JSDoc checker, copied from
[`packages/tools/jsdocs`](https://github.com/Effect-TS/effect/tree/main/packages/tools/jsdocs)
in Effect-TS/effect at `fc8c54436e`. Effect doesn't publish it to npm, so
`@jpowersdev/effect-library-kit` ships it as the `effect-jsdocs` binary. `pnpm jsdocs --check`
checks every public export against the guidance in `.agents/skills/jsdocs` and writes the API
model to `.data/jsdocs.json`.

The one change from Effect's copy is marked `effect-ui-qt:` in `Jsdocs.ts`: packages whose
`exports` point at the build in `dist/`, where Effect's point at `src/`, are accepted too. To
update, copy `src/Jsdocs.ts` and `src/bin.ts` from a newer Effect commit, put that change back,
and update the commit above.

Copyright (c) 2023 Effectful Technologies Inc. MIT License, as in
[Effect's LICENSE](https://github.com/Effect-TS/effect/blob/main/LICENSE):

> Permission is hereby granted, free of charge, to any person obtaining a copy of this software
> and associated documentation files (the "Software"), to deal in the Software without
> restriction, including without limitation the rights to use, copy, modify, merge, publish,
> distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
> Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or
> substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
> BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
> NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
> DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
