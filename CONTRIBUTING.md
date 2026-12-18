# Contributing

Thanks for looking at MCPHold.

- Node.js >= 18, no runtime dependencies — please keep it that way.
- Run `npm test` and `npm run check` before opening a PR; add tests for new
  behavior, especially anything touching the vault or auth.
- Never commit real secrets or vault files. Test/demo values must be
  obviously fake (e.g. `sk-FAKE-...`).
- Security-sensitive changes (crypto, masking, auth, audit) need a clear
  explanation in the PR of what threat they address.
- Keep tools small and descriptions honest about what they expose.
