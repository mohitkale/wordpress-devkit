# Contributing to WordPress DevKit

Thank you for helping. Bug reports, small fixes and clearer texts are all welcome.

- **Found a problem?** Open an [issue](https://github.com/mohitkale/wordpress-devkit/issues) with what you did, what you expected and what happened.
- **A larger change?** Open an issue first, so that nobody does work that does not fit.
- **A security problem?** Read [SECURITY.md](SECURITY.md) first.

## Run the tests

You need Node.js 22 or later.

```bash
node tests/run.js         # the hooks and examples
node tests/skills.js      # the skill format
sh tests/docker/smoke.sh  # a real WordPress page, needs Docker
```

GitHub runs the checks again on every pull request.

## Rules

- Never post a real `wp-config.php`, database dump or site password.
- Generated PHP escapes its output, and checks a nonce and the user's permission before a change.
- Say in the pull request what you tested, and what you did not test.

By contributing, you agree that your work is published under the [MIT license](LICENSE).
