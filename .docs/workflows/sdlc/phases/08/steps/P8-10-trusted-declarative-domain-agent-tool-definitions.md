# Step P8-10 — Add trusted declarative domain agent-tool definitions

## Ledger row and prerequisites

Owning row: [`../todo.md`](../todo.md) → `P8-10`. Workflow mapping: §§13, 21–22, 46–47, and 53–54.

Prerequisites: P8-03 is proven for generic profile identity and P8-07 is proven for SDLC role binding.
P8-10 declares and validates tools but does not assemble an attempt manifest/pull worker (P8-11), adapt
tools to Cline (P8-12), or persist a live agent question (P8-13).

## Required reading

1. [`../todo.md`](../todo.md) P8-10, agent-tool/tool-manifest/profile coverage entries, dependency chain,
   audit invariants, and deferred arbitrary MCP/transport scope; P8-01, P8-03, and P8-07 final artifacts.
2. [`../../../../workflow/workflow_module_detailed_design.md`](../../../../workflow/workflow_module_detailed_design.md)
   §§13, 21–22, 27–28, 46–47, and 53–55.
3. `src/core/modules/{domainModule,NodeModuleLoader,TrustedModuleRuntimeLoader,moduleRegistry,moduleIdentity,moduleErrors}.ts`,
   `src/core/cli/runtimeStartup.ts`, command registry/context types, and module runtime tests.
4. `modules/sdlc/index.mjs`, SDLC module manifest test, focused role/clarification/inbox providers, and
   P8-03/P8-07 profile/role contracts.
5. Cline local tool/MCP type declarations: `node_modules/@cline/core/dist/types/config.d.ts` (`extraTools`),
   `extensions/mcp/types.d.ts` (`McpToolDescriptor`, `McpToolProvider`), and `extensions/mcp/tools.d.ts`.
6. P6/P7 module runtime, portability, command-introspection, and audit-manifest conventions; process skill.

## Objective

Extend the trusted domain-module manifest with declarative `agentToolDefinitions` that describe the small
role-specific tool surface an agent may later receive. Core validates module ownership, source/version
integrity, stable operation identity, profile/capability reference, JSON schemas, declared mutability,
response bounds/redaction policy, and executor-factory shape at module admission/startup. The agent does
not choose/import tool code, and the descriptor is not a grant to invoke it.

P8-11 later selects only descriptors allowed by one claimed profile and builds an attempt/context/lease/
session-bound manifest. P8-12 can adapt that provider to Cline `extraTools` or later MCP. This row creates
no agent runtime, no MCP server registration, and no path from a tool call to raw CLI/storage authority.

## Required descriptor and executor contract

Define core domain-neutral types, using a manifest API-version evolution if the existing module manifest
cannot remain compatible. Each descriptor must include:

- stable globally unique operation ID and descriptor API/schema version;
- declaring module ID/version and verified source-integrity provenance (derived/validated, never trusted
  from caller payload); exact P8-03 profile identity and required capability ID(s);
- human-readable bounded description plus closed request and result JSON schemas; canonical descriptor
  digest; declared read-only/mutating classification and safe response size/redaction policy;
- a narrow executor factory identifier/contract that core may resolve only from the already imported,
  verified module release; and
- explicit scope requirements to be fulfilled only by P8-11 (attempt/target/context/lease/session expiry).

Define the executor input as a minimal Agent Tool Invocation Context: selected descriptor/profile,
exact target/attempt/context bundle safe refs, correlation/session ID, expiry, validated request DTO, and
narrow domain-specific façade(s). It must exclude `VdbCommandContext`, `StorageProvider`, transactions,
repositories, CLI registry, raw config, database credentials, lease token exposure to the agent, and
arbitrary path/shell/network capability. The executor returns only schema-valid bounded DTO/error result.

For the future SDLC first slice, declare but do not execute only operations compatible with P8-07 roles:
clarification-author bounded context read/question proposal; implementor bounded context/progress/blocker
request; independent reviewer bounded packet/recommendation. All descriptors explicitly deny answer,
approval, acceptance, direct queue/lease/candidate mutation, arbitrary record lookup, and evidence claims.

## Numbered delivery steps

1. **Design manifest evolution and canonical identity.** Specify additive `VdbDomainModule` contribution
   shape, module API-version/backward compatibility, stable operation-ID grammar/namespace ownership,
   descriptor canonicalization/digest, schema requirements, mutability/response policy, profile/capability
   reference validation, executor resolution, and error families. Keep operation identity separate from
   CLI command names and Cline/MCP transport names.
2. **Implement core validation/registry.** Extend `domainModule.ts`, `NodeModuleLoader` validation,
   runtime composition, and module registry with descriptor collection/resolution. Validate all descriptors
   before registry publication; reject duplicate global IDs, ownership/source mismatch, malformed schema,
   unknown/disabled/ambiguous profile/capability, unsupported descriptor version, invalid executor factory,
   or duplicate descriptor digest conflict. Do not create database tables unless a generic durable registry
   is strictly required by P8-01 contract; startup validation may remain process runtime metadata.
3. **Implement narrow resolver interfaces.** Add generic descriptor registry and a factory-resolution
   boundary that returns metadata plus a host-only executor binding. It must never return executable module
   namespace/code to an agent request. Keep selected-profile/attempt authorization out of this row; P8-11
   owns manifest assembly and P8-12 owns runtime adaptation.
4. **Add SDLC declarations and tests.** Add the P8-07 role-specific descriptors to `modules/sdlc/index.mjs`
   or a module-local factory. Test manifest ownership/version integrity, stable ordering/digest, exact
   profile/capability reference validation, closed schemas, descriptor/result size/redaction policy, and
   denied authority metadata. Do not call a real model or persist question output.
5. **Add strict trusted-module audit.** Register a Phase 08 tool-definition audit using a synthetic
   non-SDLC trusted module and SDLC module fixtures. Prove valid descriptor admission, startup ordering,
   reload/source-integrity mismatch rejection, duplicate/unknown profile/malformed schema rejection,
   no arbitrary request-selected import, no CLI command automatically becoming a tool, no module DDL, and
   no agent/session/queue/lease state. Verify rejected module/tool definitions do not become discoverable.
6. **Validate and commit.** Run module loader/runtime/manifest tests, focused SDLC tests, typecheck/lint,
   schema/catalog checks, audit manifest/matrix checks, strict audit, and `git diff --check`; record
   evidence in the dossier and commit only P8-10 artifacts. **Proposed commit message:**
   `P8-10: Add trusted domain agent tools`

## Implementation notes

- Current `VdbDomainModule` validates commands/schemas/relationships and optional Workflow providers;
  `NodeModuleLoader` requires a sole verified manifest export and validates before registration. Preserve
  that all-or-nothing startup behavior for descriptors.
- Existing `createCommands` intentionally closes module-private dependencies around command modules, but
  command `run()` receives broad `VdbCommandContext`. Do not wrap/re-export commands as agent tools.
- Cline's `extraTools` and MCP `McpToolProvider.listTools/callTool` are compatible future adapters, not
  source of truth for authorization. Do not write MCP settings or register arbitrary external MCP servers.
- Declare response-size/redaction contracts now; P8-11/P8-12 enforce them at manifest/call boundaries.

## Explicit non-goals

Do not build an attempt-bound manifest, worker loop, Cline/MCP session adapter, persistent tool invocation
log, agent question persistence, tool invocation transport, arbitrary third-party tool registration, or
an SDLC-specific core storage table. Do not let a descriptor grant human/Workflow/Phase 02 authority.

## Definition of done

`P8-10` is `proven` only when strict module-runtime/portability evidence proves verified modules can
contribute validated, profile-bound, schema-closed, authority-limited agent tool descriptors with stable
identity, while untrusted/malformed/duplicate/CLI-derived descriptors fail closed and no tool is yet
agent-invocable outside a later pinned attempt manifest.
