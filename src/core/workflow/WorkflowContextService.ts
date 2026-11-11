import { createHash } from 'node:crypto';

import { sameQualifiedRecordVersionRef } from '../relationships/references.js';
import type { CompileWorkflowContextReceipt, CompileWorkflowContextRequest, WorkflowContextBundleRepository, WorkflowContextCompilation, WorkflowContextOmission, WorkflowContextRedaction, WorkflowTargetRecordReader } from './contracts.js';
import { WorkflowContextCompilationError } from './errors.js';
import type { WorkflowContextProviderRegistry } from './WorkflowContextProviderRegistry.js';

/** Generic deterministic final-handoff compiler. It never invokes a model or persists its render. */
export class WorkflowContextService {
  constructor(private readonly providers: WorkflowContextProviderRegistry, private readonly records: WorkflowTargetRecordReader, private readonly bundles: WorkflowContextBundleRepository, private readonly maxRenderedCharacters = 32_000) {}

  async compile(request: CompileWorkflowContextRequest): Promise<CompileWorkflowContextReceipt> {
    validateCapability(request);
    const attempt = await this.bundles.getActiveAttempt(request.capability);
    const target = attempt.queueEntry.projection.target;
    const compilation = await this.providers.resolve(target.providerId, target.providerVersion).compileContext(target, this.records);
    if (!sameTarget(compilation.target, target)) {
      throw new WorkflowContextCompilationError('WORKFLOW_CONTEXT_TARGET_IDENTITY_MISMATCH', 'Workflow context provider changed the leased exact target identity.');
    }
    if (compilation.status !== 'compiled') return Object.freeze({ status: compilation.status, omissions: freeze(compilation.omissions), redactions: Object.freeze([]) });
    const prepared = render(compilation, this.maxRenderedCharacters);
    const current = await this.bundles.getActiveAttempt(request.capability);
    if (current.attemptId !== attempt.attemptId || !sameTarget(current.queueEntry.projection.target, target)) throw new WorkflowContextCompilationError('WORKFLOW_CONTEXT_LEASE_INVALID', 'Workflow lease changed while context compilation was running.');
    const bundle = await this.bundles.store(Object.freeze({ attemptId: request.capability.attemptId, leaseId: request.capability.leaseId, target: compilation.target, packageRef: compilation.packageRef, policyRef: compilation.policyRef, inputRefs: freeze(compilation.inputRefs), inputDigest: compilation.inputDigest, selectionWatermark: compilation.selectionWatermark, compiler: compilation.compiler, omissions: prepared.omissions, redactions: prepared.redactions, inference: freeze(compilation.inference), renderedPromptDigest: digest(prepared.rendered) }), request.capability);
    return Object.freeze({ status: 'compiled', bundle, rendered: prepared.rendered, omissions: prepared.omissions, redactions: prepared.redactions });
  }
}

function render(compilation: WorkflowContextCompilation, max: number): { readonly rendered: string; readonly omissions: readonly WorkflowContextOmission[]; readonly redactions: readonly WorkflowContextRedaction[] } {
  if (!Number.isInteger(max) || max <= 0) throw new WorkflowContextCompilationError('WORKFLOW_CONTEXT_COMPILATION_INVALID', 'Workflow context compiler requires a positive character budget.');
  const sections = [...compilation.sections].sort((left, right) => left.order - right.order || left.sectionId.localeCompare(right.sectionId));
  if (sections.some((section, index) => !section.sectionId.trim() || !Number.isInteger(section.order) || !section.content || (index > 0 && section.sectionId === sections[index - 1].sectionId))) throw new WorkflowContextCompilationError('WORKFLOW_CONTEXT_COMPILATION_INVALID', 'Workflow context sections must be complete and uniquely named.');
  const omissions: WorkflowContextOmission[] = [...compilation.omissions]; const redactions: WorkflowContextRedaction[] = [];
  const rendered: string[] = [];
  for (const section of sections) {
    const safe = redact(section.content);
    if (safe.redacted) redactions.push(Object.freeze({ sectionId: section.sectionId, reasonCode: 'SECRET_REDACTED' }));
    const value = `## ${section.sectionId}\n${safe.value}`;
    if (rendered.join('\n\n').length + value.length > max) {
      if (section.required) throw new WorkflowContextCompilationError('WORKFLOW_CONTEXT_REQUIRED_BUDGET_EXCEEDED', 'A required finalized context section exceeds the configured budget.');
      omissions.push(Object.freeze({ sectionId: section.sectionId, reasonCode: 'BUDGET_EXCEEDED' })); continue;
    }
    rendered.push(value);
  }
  return Object.freeze({ rendered: rendered.join('\n\n'), omissions: freeze(omissions), redactions: freeze(redactions) });
}
function redact(value: string): { readonly value: string; readonly redacted: boolean } { const redacted = value.replace(/(?:api[_-]?key|password|secret|token)\s*[:=]\s*[^\s]+/gi, '[REDACTED]'); return Object.freeze({ value: redacted, redacted: redacted !== value }); }
function digest(value: string): `sha256:${string}` { return `sha256:${createHash('sha256').update(value).digest('hex')}`; }
function freeze<T>(values: readonly T[]): readonly T[] { return Object.freeze([...values]); }
function validateCapability(request: CompileWorkflowContextRequest): void { const capability = request.capability; if (!capability?.attemptId?.trim() || !capability.leaseId?.trim() || !capability.claimToken?.trim() || !capability.workerInstance?.trim()) throw new WorkflowContextCompilationError('WORKFLOW_CONTEXT_LEASE_INVALID', 'Workflow context compilation requires a complete active lease capability.'); }
function sameTarget(left: WorkflowContextCompilation['target'], right: WorkflowContextCompilation['target']): boolean { return left.providerId === right.providerId && left.providerVersion === right.providerVersion && left.versionDigest === right.versionDigest && left.repositoryScope.branch === right.repositoryScope.branch && sameQualifiedRecordVersionRef(left.target, right.target) && sameQualifiedRecordVersionRef(left.repositoryScope.repository, right.repositoryScope.repository); }