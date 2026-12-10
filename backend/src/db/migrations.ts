import type { DbClient } from './database.js';

export function runMigrations(db: DbClient): void {
  // Drop legacy user-account tables if migrating from an older local DB
  db.exec(`
    PRAGMA foreign_keys = OFF;
    DROP TABLE IF EXISTS users;
    PRAGMA foreign_keys = ON;
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      case_reference TEXT NOT NULL UNIQUE,
      report_type TEXT NOT NULL CHECK(report_type IN ('lost', 'found')),
      item_name TEXT NOT NULL,
      category TEXT NOT NULL,
      public_description TEXT NOT NULL,
      location_label TEXT NOT NULL,
      approximate_latitude REAL,
      approximate_longitude REAL,
      event_timestamp TEXT NOT NULL,
      custody_status TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('draft', 'active', 'matched', 'claim_in_progress', 'recovered', 'closed')),
      is_demo INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_reports_type_status ON reports(report_type, status);
    CREATE INDEX IF NOT EXISTS idx_reports_category ON reports(category);
    CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at DESC);

    CREATE TABLE IF NOT EXISTS case_access_tokens (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      revoked_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_case_tokens_report ON case_access_tokens(report_id, revoked_at);
    CREATE INDEX IF NOT EXISTS idx_case_tokens_hash ON case_access_tokens(token_hash);

    CREATE TABLE IF NOT EXISTS report_images (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL,
      storage_path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      is_public INTEGER NOT NULL DEFAULT 1,
      image_metadata TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_report_images_report_id ON report_images(report_id);

    CREATE TABLE IF NOT EXISTS item_attributes (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL UNIQUE,
      item_type TEXT,
      primary_colour TEXT,
      secondary_colour TEXT,
      brand TEXT,
      model TEXT,
      size TEXT,
      visible_features TEXT NOT NULL DEFAULT '[]',
      distinctive_features TEXT NOT NULL DEFAULT '[]',
      uncertain_attributes TEXT NOT NULL DEFAULT '[]',
      analysis_confidence REAL,
      ai_analysis_metadata TEXT,
      embedding_vector TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS private_verification_evidence (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL,
      evidence_type TEXT NOT NULL,
      question_prompt TEXT NOT NULL,
      protected_value TEXT NOT NULL,
      normalized_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_private_evidence_report_id ON private_verification_evidence(report_id);

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      lost_report_id TEXT NOT NULL,
      found_report_id TEXT NOT NULL,
      overall_score REAL NOT NULL,
      confidence_label TEXT NOT NULL,
      component_scores TEXT NOT NULL,
      available_signals TEXT NOT NULL,
      explanation TEXT NOT NULL,
      pairwise_visual_analysis TEXT,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'claim_requested', 'verified', 'disputed', 'dismissed', 'recovered')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(lost_report_id, found_report_id),
      FOREIGN KEY (lost_report_id) REFERENCES reports(id) ON DELETE CASCADE,
      FOREIGN KEY (found_report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_matches_lost_report ON matches(lost_report_id);
    CREATE INDEX IF NOT EXISTS idx_matches_found_report ON matches(found_report_id);
    CREATE INDEX IF NOT EXISTS idx_matches_score ON matches(overall_score DESC);

    CREATE TABLE IF NOT EXISTS claims (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL UNIQUE,
      claimant_report_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'verification_pending' CHECK(status IN ('verification_pending', 'verification_passed', 'requires_review', 'verification_failed', 'disputed', 'approved', 'rejected')),
      verification_result TEXT,
      attempts_count INTEGER NOT NULL DEFAULT 0,
      last_attempt_at TEXT,
      review_notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (claimant_report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS verification_questions (
      id TEXT PRIMARY KEY,
      claim_id TEXT NOT NULL,
      question TEXT NOT NULL,
      question_type TEXT NOT NULL DEFAULT 'text',
      expected_answer_reference TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (claim_id) REFERENCES claims(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_verif_questions_claim_id ON verification_questions(claim_id);

    CREATE TABLE IF NOT EXISTS verification_attempts (
      id TEXT PRIMARY KEY,
      claim_id TEXT NOT NULL,
      submitted_summary TEXT NOT NULL,
      score REAL NOT NULL,
      result TEXT NOT NULL,
      attempted_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (claim_id) REFERENCES claims(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      type TEXT NOT NULL,
      related_entity_type TEXT,
      related_entity_id TEXT,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (report_id) REFERENCES reports(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_report_read ON notifications(report_id, read_at);

    CREATE TABLE IF NOT EXISTS recovery_cases (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL UNIQUE,
      claim_id TEXT,
      status TEXT NOT NULL DEFAULT 'potential_match_identified' CHECK(status IN (
        'potential_match_identified',
        'claim_requested',
        'verification_in_progress',
        'verification_passed',
        'human_review',
        'handover_coordination',
        'item_recovered',
        'case_closed'
      )),
      handover_location TEXT,
      handover_latitude REAL,
      handover_longitude REAL,
      handover_notes TEXT,
      recovered_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (match_id) REFERENCES matches(id) ON DELETE CASCADE,
      FOREIGN KEY (claim_id) REFERENCES claims(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS recovery_events (
      id TEXT PRIMARY KEY,
      recovery_case_id TEXT NOT NULL,
      actor_role TEXT NOT NULL CHECK(actor_role IN ('owner', 'finder', 'system')),
      event_type TEXT NOT NULL,
      notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (recovery_case_id) REFERENCES recovery_cases(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_recovery_events_case ON recovery_events(recovery_case_id, created_at);

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      agent_name TEXT NOT NULL,
      task_id TEXT NOT NULL,
      trigger_event TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('running', 'completed', 'failed', 'skipped')),
      input_reference TEXT,
      output_reference TEXT,
      error TEXT,
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      completed_at TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_agent_runs_task ON agent_runs(task_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_type TEXT NOT NULL,
      actor_reference TEXT,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
  `);
}
