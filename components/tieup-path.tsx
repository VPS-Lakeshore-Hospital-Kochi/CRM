"use client";

import { setOpportunityStage } from "@/actions/tieups";
import { StagePath } from "@/components/ui/stage-path";

/** The tie-up path, wired to its server action. */
export function TieupPath({ id, stages, current, closed, disabled }: { id: string; stages: { value: string; label: string }[]; current: string; closed: boolean; disabled: boolean }) {
  return <StagePath stages={stages} current={current} closed={closed} disabled={disabled} onSelect={(stage) => setOpportunityStage(id, stage)} />;
}
