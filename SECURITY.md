# Security

## Reporting

Please report vulnerabilities privately via GitHub Security Advisories on this
repository (Security tab → "Report a vulnerability"), or open an issue without
exploit details and ask for a private channel. Do not post real secrets in
issues, ever.

## Threat model, in one page

- **At rest:** the vault file is AES-256-GCM encrypted with a key derived from
  your master passphrase via scrypt. Anyone who copies the file still needs
  the passphrase. A weak passphrase is a weak vault — there is no recovery.
- **In use:** while the server runs, the vault is unlocked in memory. Any
  process or agent that can call the tools can ask for secrets; `secret_get`
  masks by default, but `reveal:true` returns the real value to the caller.
  That is the point of the tool — and its main risk. Only connect agents you
  trust, and review the audit log.
- **Remote mode:** the bearer token (`MCPHOLD_TOKEN`) grants full vault
  access, including reveals. Treat it like the passphrase. Bind to localhost
  (the default) and put HTTPS / a reverse proxy / a VPN in front; never
  expose the raw HTTP port to the internet.
- **Not this:** MCPHold is a personal vault for one person and their agents.
  It is not a team secrets manager, not an HSM, has no per-user ACLs, no
  key escrow, and no protection against a compromised machine or agent.
