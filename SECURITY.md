# Security Policy

Please do not open a public issue for a vulnerability. Use [private vulnerability reporting](https://github.com/wized2/Hatch/security/advisories/new).

Only the latest `main` is supported.

## What the MCP token grants

Anyone with `MCP_TOKEN` can use every enabled tool, including arbitrary web requests and, if `GITHUB_TOKEN` is set, whatever that GitHub token allows. Switch off built-in tools you do not need in `/admin`, limit the GitHub token's scope, and rotate `MCP_TOKEN` if the connector URL leaks.
