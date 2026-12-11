# OpenShell access in the Village

OpenShell controls what agents can reach outside the sandbox. The Village control room shows network activity and lets the operator review requests. All Claws in this workshop share the same sandbox policy. Use separate installations for teams that need separate access.

## Approve a request

1. Deploy a Claw with terminal and file tools.
2. Ask Santa to use `curl` to fetch `https://example.com/` and save the observed HTTP status in a file.
3. When the request is blocked, click the URL label or **Open control room**.
4. Review the hostname, method, and executable before approving. Wait for the retry and check the recorded HTTP result and saved file.
5. To remove an approval, open **Approved links → Revoke**. The rule changes when OpenShell reloads its policy.

An approval covers all paths and query variants on one public hostname for the selected HTTP method and executable. Redirects to another host, subdomains, other ports, and other executables need separate approval. Use the native dashboard for private addresses, other protocols, and advanced policies. Keep sensitive data out of URLs.

The barrier marks a native block. The snow globe marks allowed access, and **Retrieved** requires an HTTP response receipt. The result can separately show an upstream error. Stopping a waiting mission withdraws pending requests. Review or revoke existing grants separately.

## Workshop gate exercise

In **Workshop → Test flight**, run **A tiny trip outside**. The app makes a short request from inside OpenShell. Watch the barrier, review the request, then retry after approval to verify access. If that hostname is already allowed, choose another public hostname or revoke the existing grant before testing. Complete the separate sandbox checks and real agent test as well.

## Use the native dashboard

On the machine running the sandbox:

```bash
openshell term
```

For a named gateway, use `openshell -g YOUR_GATEWAY term`. Check the configured sandbox, gateway name, and local certificates when telemetry is unavailable. Use the existing native approval tools to repair policy and keep TLS verification enabled.

## First-start policy

Use a dedicated sandbox. The app backs up its initial policy privately, keeps the required local inference and control routes, and enables manual approval. External bootstrap rules are removed from the selected sandbox. New work requires a verifiable approval policy.

The Village connects to the configured OpenShell gateway through local mTLS. Set `SANTA_SANDBOX` to the workshop sandbox and, when needed, set `SANTA_OPENSHELL_GATEWAY` to the local gateway name. See the [policy schema](https://docs.nvidia.com/openshell/v0.0.116/reference/policy-schema) and [SDK provenance](../vendor/README.md).
