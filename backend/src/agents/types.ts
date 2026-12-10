export type AgentName =
  | 'INTAKE_AGENT'
  | 'MATCHING_AGENT'
  | 'VERIFICATION_AGENT'
  | 'RECOVERY_AGENT';

export type WorkflowState =
  | 'REPORT_CREATED'
  | 'INTAKE_COMPLETE'
  | 'MATCHES_EVALUATED'
  | 'WAIT_FOR_NEW_REPORT'
  | 'CLAIM_REQUESTED'
  | 'VERIFICATION_PASSED'
  | 'ADMIN_REVIEW'
  | 'VERIFICATION_FAILED'
  | 'HANDOVER_COORDINATION'
  | 'RECOVERED';

export interface AgentRunRecord {
  id: string;
  agent_name: AgentName;
  task_id: string;
  trigger_event: string;
  status: 'running' | 'completed' | 'failed' | 'skipped';
  input_reference?: string;
  output_reference?: string;
  error?: string;
}
