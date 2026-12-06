import { api } from '../../services/api';
import { draftOf, draftSchema, id, type Draft, type Resume, type Snapshot } from '../../models/resume';

export async function createResume(draft: Draft, resumeId = id()) {
  return api<Resume>('/resumes', 'POST', { ...draftSchema.parse(draft), id: resumeId });
}
export async function editableCopy(resume: Resume, snapshot: Snapshot, name: string, variant: boolean) {
  return createResume({
    ...draftOf(resume), snapshot, name, archived: false, masterId: variant ? resume.masterId ?? resume.id : null,
  });
}
