'use strict';

const SHA = /^[0-9a-f]{40}$/;
const WEEK = 7 * 24 * 60 * 60 * 1000;

function timestamp(value) {
  if (typeof value !== 'string') return NaN;
  const match = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?Z$/.exec(value);
  if (!match) return NaN;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return NaN;
  const normalized = `${match[1]}.${(match[2] || '').padEnd(3, '0')}Z`;
  return new Date(time).toISOString() === normalized ? time : NaN;
}

function classify(input) {
  const data = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const candidate = typeof data.candidate === 'string' && SHA.test(data.candidate) ? data.candidate : '';
  const result = (stage, detail, next) => ({ stage, detail, revision: candidate, next });

  if (data.held !== false) return result('Held', 'Release is held or hold status is unclear.', 'Resolve the hold before proceeding.');
  if (!candidate || data.reviewed !== true) return result('Review', 'A valid independently reviewed candidate is required.', 'Obtain independent review.');
  if (data.ci !== candidate) return result('CI', 'CI does not match the candidate.', 'Obtain matching CI evidence.');
  if (data.approval !== candidate || data.rollback !== true) return result('Authorization', 'Approval or rollback readiness is missing.', 'Obtain matching authorization and rollback readiness.');
  if (!Number.isFinite(data.now) || !Number.isInteger(data.now)) return result('Check', 'Observation time is invalid.', 'Provide a valid observation time.');
  if (data.live == null) return result('Ready', 'Candidate awaits supervised deployment.', 'Refer to a supervised controller; do not deploy automatically.');

  const live = data.live;
  if (typeof live !== 'object' || Array.isArray(live) || typeof live.commit !== 'string' || !SHA.test(live.commit) ||
      typeof live.fullTraffic !== 'boolean' || typeof live.healthy !== 'boolean' || typeof live.outputMatches !== 'boolean') {
    return result('Check', 'Live observation is invalid.', 'Verify the live observation.');
  }
  const deployed = timestamp(live.deployed);
  if (!Number.isFinite(deployed) || deployed > data.now || !live.fullTraffic || !live.healthy) {
    return result('Check', 'Live deployment evidence needs attention.', 'Verify deployment time, traffic and health.');
  }
  if (live.commit !== candidate) return result('Ready', 'A healthy predecessor is live.', 'Refer to a supervised controller; do not deploy automatically.');
  if (!live.outputMatches) return result('Check', 'Live output does not match the candidate.', 'Verify the live output.');
  if (data.now - deployed < WEEK) return result('Measure', 'The candidate is in its measurement window.', 'Continue measuring.');
  return result('Evaluate', 'The measurement window has elapsed.', 'Evaluate the measurement evidence.');
}

module.exports = { classify };
