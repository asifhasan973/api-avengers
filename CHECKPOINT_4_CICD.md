## Checkpoint 4 – CI/CD Pipeline

This repository now includes a GitHub Actions workflow (`.github/workflows/ci.yml`) that satisfies the hackathon requirements for automated CI/CD.

### Triggering rules
- Runs on every push or pull request targeting `main`.
- Uses `dorny/paths-filter` to detect which microservice(s) changed. Shared infra files (e.g., `docker-compose.yml`, `nginx/**`, `.github/workflows/**`) automatically trigger every service.

### Per-service CI steps
For each affected service (`auth`, `campaign`, `donation`, `gateway`, `payment`, `notification`, `frontend`):
1. Install workspace dependencies plus the service-specific dependencies.
2. Enforce semantic versioning by reading `packages/<service>/package.json`. If the version is not in `x.y.z` format the run fails, ensuring teams bump versions when code changes.
3. Run `npm run test --if-present` in the service. (Add a `test` script to any service to extend coverage.)
4. Build a Docker image tagged as `careforall/<service>:v<version>` using the current workspace as context. This demonstrates the artifact that would be deployed.

### Release/tag automation
- On successful pushes to `main`, the workflow publishes a GitHub Release per changed service using the tag `<service>-v<version>`.
- Attempting to reuse an existing tag fails the workflow, preventing merges without a version bump and keeping releases aligned with Docker tags.

### How to use it locally
1. Bump the `version` field inside `packages/<service>/package.json` whenever you change that service.
2. Run `npm run test --if-present` in the service before pushing so CI mirrors your local state.
3. Open a PR; the workflow will run only for services you touched. The PR cannot be merged until the pipeline succeeds.

This setup gives the judges a reproducible CI story with selective testing, semantic version enforcement, and version-tagged Docker artifacts for every microservice.***

