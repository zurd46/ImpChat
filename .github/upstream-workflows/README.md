# Upstream workflows (disabled)

These are LibreChat's original GitHub Actions workflows. They publish to LibreChat's
registries, sync translations and gate LibreChat's own release process, and they need
secrets this repository does not have. GitHub only runs workflows from
`.github/workflows/`, so keeping them here disables them while preserving them for
reference.

When an upstream merge reports a modify/delete conflict for a file in
`.github/workflows/`, move the new upstream version here (`git mv`) or delete it.
