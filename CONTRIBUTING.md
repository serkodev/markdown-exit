## Development

- Use Node.js 22 or 24, the versions tested in CI. The version in `.nvmrc`
  is the recommended local default.
- Use the pnpm version declared in the root `package.json` (`packageManager`).

- Install dependencies:

```bash
pnpm install
```

- Run the unit tests:

```bash
pnpm run test --run
```

- Build the library:

```bash
pnpm run build
```
