import crypto from 'crypto';
import { getDb } from '../db/database.js';
import { runIntakeAgent } from './intakeAgent.js';
import { runMatchingAgent } from './matchingAgent.js';
import { notifyMatchesFound, notifyVerificationOutcome } from './recoveryAgent.js';
import { runVerificationEvaluate, runVerificationInitiate } from './verificationAgent.js';
import type { AgentName, WorkflowState } from './types.js';

function startAgentRun(
  agentName: AgentName,
  taskId: string,
  triggerEvent: string,
  inputReference: string
): string {
  const db = getDb();
  const id = crypto.randomUUID();
  db.prepare(
    `INSERT INTO agent_runs (id, agent_name, task_id, trigger_event, status, input_reference)
     VALUES (?, ?, ?, ?, 'running', ?)`
  ).run(id, agentName, taskId, triggerEvent, inputReference);
  return id;
}

function completeAgentRun(id: string, outputReference: string): void {
  const db = getDb();
  db.prepare(
    `UPDATE agent_runs
     SET status = 'completed', output_reference = ?, completed_at = datetime('now')
     WHERE id = ?`
  ).run(outputReference, id);
}

function failAgentRun(id: string, err: unknown): void {
  const db = getDb();
  const msg = err instanceof Error ? err.message : String(err);
  db.prepare(
    `UPDATE agent_runs
     SET status = 'failed', error = ?, completed_at = datetime('now')
     WHERE id = ?`
  ).run(msg, id);
}

export class AgentOrchestrator {
  async handleReportPipeline(reportId: string, triggerEvent = 'REPORT_CREATED'): Promise<{
    state: WorkflowState;
    taskId: string;
    matchesFound: number;
    warnings: string[];
  }> {
    const db = getDb();
    const taskId = `task_${reportId}_${Date.now()}`;

    const report = db
      .prepare('SELECT id, item_name, category, public_description FROM reports WHERE id = ?')
      .get(reportId) as
      | { id: string; item_name: string; category: string; public_description: string }
      | undefined;

    if (!report) {
      throw new Error(`Report ${reportId} not found for orchestration`);
    }

    const images = db
      .prepare('SELECT storage_path, mime_type FROM report_images WHERE report_id = ?')
      .all(reportId) as { storage_path: string; mime_type: string }[];

    // 1. INTAKE_AGENT
    const intakeRunId = startAgentRun('INTAKE_AGENT', taskId, triggerEvent, reportId);
    let warnings: string[] = [];
    try {
      const intake = await runIntakeAgent({
        reportId,
        description: report.public_description,
        category: report.category,
        itemName: report.item_name,
        imagePaths: images.map((img) => ({ storagePath: img.storage_path, mimeType: img.mime_type }))
      });
      warnings = intake.missingWarnings;

      const existingAttr = db
        .prepare('SELECT id FROM item_attributes WHERE report_id = ?')
        .get(reportId) as { id: string } | undefined;

      const aiMeta = JSON.stringify({
        imageAnalysis: intake.imageAnalysis,
        normalizedDescription: intake.normalizedDescription,
        warnings: intake.missingWarnings
      });

      if (existingAttr) {
        db.prepare(
          `UPDATE item_attributes
           SET item_type = COALESCE(item_type, ?),
               primary_colour = COALESCE(primary_colour, ?),
               secondary_colour = COALESCE(secondary_colour, ?),
               brand = COALESCE(brand, ?),
               uncertain_attributes = COALESCE(?, uncertain_attributes),
               analysis_confidence = COALESCE(?, analysis_confidence),
               ai_analysis_metadata = ?,
               embedding_vector = COALESCE(?, embedding_vector),
               updated_at = datetime('now')
           WHERE report_id = ?`
        ).run(
          intake.imageAnalysis?.itemType ?? null,
          intake.imageAnalysis?.primaryColor ?? null,
          intake.imageAnalysis?.secondaryColor ?? null,
          intake.imageAnalysis?.brand ?? null,
          intake.imageAnalysis ? JSON.stringify(intake.imageAnalysis.uncertainAttributes) : null,
          intake.imageAnalysis?.analysisConfidence ?? null,
          aiMeta,
          intake.embeddingVector ? JSON.stringify(intake.embeddingVector) : null,
          reportId
        );
      } else {
        db.prepare(
          `INSERT INTO item_attributes (
             id, report_id, item_type, primary_colour, secondary_colour, brand,
             visible_features, distinctive_features, uncertain_attributes, analysis_confidence,
             ai_analysis_metadata, embedding_vector
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          reportId,
          intake.imageAnalysis?.itemType ?? null,
          intake.imageAnalysis?.primaryColor ?? null,
          intake.imageAnalysis?.secondaryColor ?? null,
          intake.imageAnalysis?.brand ?? null,
          JSON.stringify(intake.imageAnalysis?.visibleCharacteristics ?? []),
          JSON.stringify(intake.imageAnalysis?.distinctiveVisibleFeatures ?? []),
          JSON.stringify(intake.imageAnalysis?.uncertainAttributes ?? []),
          intake.imageAnalysis?.analysisConfidence ?? null,
          aiMeta,
          intake.embeddingVector ? JSON.stringify(intake.embeddingVector) : null
        );
      }

      completeAgentRun(
        intakeRunId,
        JSON.stringify({ aiAvailable: intake.imageAnalysis?.aiAvailable ?? false, warningsCount: warnings.length })
      );
    } catch (err) {
      failAgentRun(intakeRunId, err);
    }

    // 2. MATCHING_AGENT
    const matchingRunId = startAgentRun('MATCHING_AGENT', taskId, 'INTAKE_COMPLETE', reportId);
    let matchesFound = 0;
    try {
      const matchOutput = await runMatchingAgent(reportId);
      matchesFound = matchOutput.matches.length;
      completeAgentRun(
        matchingRunId,
        JSON.stringify({
          matchesFound,
          highCompatibilityCount: matchOutput.highCompatibilityCount,
          pairwiseComparisonsRun: matchOutput.pairwiseComparisonsRun
        })
      );
    } catch (err) {
      failAgentRun(matchingRunId, err);
      return { state: 'WAIT_FOR_NEW_REPORT', taskId, matchesFound: 0, warnings };
    }

    if (matchesFound === 0) {
      return { state: 'WAIT_FOR_NEW_REPORT', taskId, matchesFound: 0, warnings };
    }

    // 3. RECOVERY_AGENT (Notifications)
    const recoveryRunId = startAgentRun('RECOVERY_AGENT', taskId, 'POTENTIAL_MATCH_FOUND', reportId);
    try {
      const notifiedCount = await notifyMatchesFound(reportId);
      completeAgentRun(recoveryRunId, JSON.stringify({ notificationsSent: notifiedCount }));
    } catch (err) {
      failAgentRun(recoveryRunId, err);
    }

    return { state: 'MATCHES_EVALUATED', taskId, matchesFound, warnings };
  }

  async handleClaimInitiation(matchId: string, requesterReportId: string) {
    const taskId = `claim_init_${matchId}_${Date.now()}`;
    const runId = startAgentRun('VERIFICATION_AGENT', taskId, 'CLAIM_REQUEST', matchId);
    try {
      const claim = await runVerificationInitiate(matchId, requesterReportId);
      completeAgentRun(runId, JSON.stringify({ claimId: (claim as unknown as { id: string }).id }));
      return claim;
    } catch (err) {
      failAgentRun(runId, err);
      throw err;
    }
  }

  async handleVerificationSubmission(
    claimId: string,
    requesterReportId: string,
    answers: { question_id: string; answer: string }[]
  ) {
    const taskId = `verify_${claimId}_${Date.now()}`;
    const verifRunId = startAgentRun('VERIFICATION_AGENT', taskId, 'VERIFICATION_SUBMITTED', claimId);
    let outcome;
    try {
      outcome = runVerificationEvaluate(claimId, requesterReportId, answers);
      completeAgentRun(verifRunId, JSON.stringify({ status: outcome.status }));
    } catch (err) {
      failAgentRun(verifRunId, err);
      throw err;
    }

    const recRunId = startAgentRun(
      'RECOVERY_AGENT',
      taskId,
      `VERIFICATION_${outcome.status.toUpperCase()}`,
      claimId
    );
    try {
      notifyVerificationOutcome({
        claimId: outcome.claim_id,
        matchId: outcome.match_id,
        status: outcome.status,
        lostReportId: outcome.lost_report_id,
        foundReportId: outcome.found_report_id
      });
      completeAgentRun(recRunId, JSON.stringify({ notified: true, nextState: outcome.status }));
    } catch (err) {
      failAgentRun(recRunId, err);
    }

    return outcome;
  }
}

export const agentOrchestrator = new AgentOrchestrator();
