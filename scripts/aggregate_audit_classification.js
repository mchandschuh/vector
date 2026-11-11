export function classifyAggregateAuditOutcome(audit, result) {
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  const output = `${stdout}\n${stderr}`;
  const exitCode = typeof result.status === 'number' ? result.status : 'unknown';
  const failure = audit.aggregateFailureClassification;
  if (!result.error && result.status === 0) return { status: 'passed' };
  const markerGroups = Array.isArray(failure?.markerGroups) ? failure.markerGroups : [failure?.markers ?? []];
  if (failure?.status === 'blocked' && markerGroups.length > 0 && markerGroups.every((group) => Array.isArray(group) && group.length > 0 && group.some((marker) => output.includes(marker)))) {
    return {
      status: 'blocked',
      reasonCode: failure.reasonCode,
      detail: failure.reason,
      firstFailingStep: firstFailingStep(stdout, stderr),
    };
  }
  return {
    status: 'failed',
    detail: result.error?.message ?? `exit ${exitCode}`,
    firstFailingStep: firstFailingStep(stdout, stderr),
  };
}

function firstFailingStep(stdout, stderr) {
  const match = `${stdout}\n${stderr}`.match(/^(?:FAIL|NOT PROVEN)\s+([^:\n|]+)/m);
  return match?.[1]?.trim() ?? 'not reported by audit';
}