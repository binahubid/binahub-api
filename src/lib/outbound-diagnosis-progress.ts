import { v5 as uuidV5 } from "uuid";
import { z } from "zod";

export const teamProgressEvent = "outbound_team_diagnosis_progress";
export const teamProgressSchema = z.object({
  journeyId: z.string().uuid(),
  stage: z.enum(["questions", "context", "organization", "contact"]),
  answered: z.number().int().min(0).max(49),
}).strict().refine(value => value.stage === "questions" || value.answered === 49);

export function teamProgressEventId(progress: z.infer<typeof teamProgressSchema>) {
  return uuidV5(`team-diagnosis:${progress.stage}:${progress.answered}`, progress.journeyId);
}

const stageOrder = {
  no_click: 0, clicked: 1, opened: 2, questions: 3, context: 4,
  organization: 5, contact: 6, submitted: 7,
} as const;
export type TeamProgressStage = keyof typeof stageOrder;
export type TeamProgressActivity = { stage: TeamProgressStage; answered: number | null; at: string | null };

export function mergeTeamProgress(current: TeamProgressActivity | undefined, incoming: TeamProgressActivity): TeamProgressActivity {
  if (!current) return incoming;
  const stage = stageOrder[incoming.stage] > stageOrder[current.stage] ? incoming.stage : current.stage;
  const answered = current.answered === null ? incoming.answered
    : incoming.answered === null ? current.answered : Math.max(current.answered, incoming.answered);
  const at = incoming.at && (!current.at || Date.parse(incoming.at) > Date.parse(current.at)) ? incoming.at : current.at;
  return { stage, answered, at };
}

export const isTeamDiagnosisPath = (path: string) => path === "/insight" || path === "/en/insight";

export function teamDiagnosisFormUrl(path: string) {
  const destination = new URL(isTeamDiagnosisPath(path) ? path : "/insight", "https://app.binahub.id");
  destination.searchParams.set("flow", "email-blast");
  return destination;
}
