"use client";

import { setEnquiryStage } from "@/actions/enquiries";
import { StagePath } from "@/components/ui/stage-path";

/** The enquiry path, wired to its server action. */
export function EnquiryPath({ id, stages, current, closed, disabled }: { id: string; stages: { value: string; label: string }[]; current: string; closed: boolean; disabled: boolean }) {
  return <StagePath stages={stages} current={current} closed={closed} disabled={disabled} onSelect={(stage) => setEnquiryStage(id, stage)} />;
}
