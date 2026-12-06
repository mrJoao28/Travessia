import { z } from 'zod';
import { materialRoutes } from './material-contracts.js';
import { strategyCatalog } from './strategy-catalog.js';

export const id = z.string().min(1).max(100);
const text = z.string().trim().min(1).max(6000);
const short = z.string().trim().min(1).max(200);
const date = z.iso.datetime();
const activityInteraction = z.strictObject({
  type: z.enum(['written', 'short_text', 'single_choice', 'multiple_choice', 'true_false', 'fill_blank', 'confidence', 'code']),
  question: z.string().trim().max(1000).optional(),
  options: z.array(z.string().trim().min(1).max(200)).max(8).optional(),
  answerKey: z.array(z.string().trim().min(1).max(200)).max(8).optional(),
  languageMode: z.enum(['any', 'specific']).optional(),
  languages: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  allowCustomLanguage: z.boolean().optional(),
}).superRefine((value, ctx) => {
  if (value.type !== 'written' && !value.question?.trim())
    ctx.addIssue({ code: 'custom', path: ['question'], message: 'Escreva a pergunta ou orientação.' });
  if (['single_choice', 'multiple_choice'].includes(value.type)) {
    if (!value.options || value.options.length < 2)
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'Inclua pelo menos duas opções.' });
    if (value.options && new Set(value.options.map(item => item.toLocaleLowerCase('pt-BR'))).size !== value.options.length)
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'Remova opções repetidas.' });
    if (value.answerKey?.some(answer => !value.options?.includes(answer)))
      ctx.addIssue({ code: 'custom', path: ['answerKey'], message: 'A resposta esperada precisa corresponder a uma opção.' });
  }
  if (value.type === 'true_false' && value.answerKey?.some(answer => !['true', 'false'].includes(answer)))
    ctx.addIssue({ code: 'custom', path: ['answerKey'], message: 'Escolha verdadeiro ou falso como resposta esperada.' });
  if (value.type === 'fill_blank') {
    const blanks = [...(value.question ?? '').matchAll(/\[\[(\d+)\]\]/g)].map(match => Number(match[1]));
    if (!blanks.length || blanks.length > 5 || blanks.some((number, index) => number !== index + 1))
      ctx.addIssue({ code: 'custom', path: ['question'], message: 'Use os espaços [[1]], [[2]]… em sequência (até cinco).' });
    if ((value.answerKey?.length ?? 0) !== blanks.length)
      ctx.addIssue({ code: 'custom', path: ['answerKey'], message: 'Informe uma resposta esperada para cada espaço, na mesma ordem.' });
  }
  if (value.type === 'single_choice' && (value.answerKey?.length ?? 0) > 1)
    ctx.addIssue({ code: 'custom', path: ['answerKey'], message: 'Marque no máximo uma resposta esperada.' });
  if (value.type === 'code') {
    if (!value.languageMode)
      ctx.addIssue({ code: 'custom', path: ['languageMode'], message: 'Escolha quais linguagens serão aceitas.' });
    if (value.languageMode === 'specific' && (!value.languages?.length || new Set(value.languages).size !== value.languages.length))
      ctx.addIssue({ code: 'custom', path: ['languages'], message: 'Selecione linguagens diferentes para esta etapa.' });
    if (value.languageMode === 'any' && value.languages?.length)
      ctx.addIssue({ code: 'custom', path: ['languages'], message: 'Remova a lista quando qualquer linguagem estiver liberada.' });
  }
});
const list = <T extends z.ZodType>(item: T) => z.strictObject({ items: z.array(item), nextCursor: z.string().nullable() });
export const page = z.strictObject({ limit: z.coerce.number().int().min(1).max(50).default(20), cursor: id.optional() });
const empty = z.strictObject({});
const error = z.strictObject({ code: z.string(), message: z.string(), requestId: z.string() });
export const preferences = z.strictObject({ fontSize: z.enum(['default', 'large', 'larger']).optional(),
  spacing: z.enum(['default', 'wide']).optional(), contrast: z.enum(['default', 'high']).optional(), reducedDistractions: z.boolean().optional() });
export const missionInput = z.strictObject({ title: short, description: text, objectives: z.array(short).min(1).max(10),
  criteria: z.array(short).min(1).max(10), dueAt: date.nullable().optional(), workMode: z.enum(['individual', 'group', 'mixed']).optional(),
  studentsCanFormTeams: z.boolean().optional(),
  steps: z.array(z.strictObject({ title: short, instructions: text, example: text, interaction: activityInteraction.optional(),
    dueAt: date.nullable().optional(), maxPoints: z.number().int().min(1).max(100) })).min(1).max(10),
  materials: z.array(z.strictObject({ title: short, text })).max(10) });
export type MissionInput = z.infer<typeof missionInput>;
const version = missionInput.extend({ id, missionId: id, source: z.enum(['manual', 'ai', 'demo_fixture']),
  createdAt: date, dueAt: date.nullable(), workMode: z.enum(['individual', 'group', 'mixed']), studentsCanFormTeams: z.boolean(),
  steps: z.array(z.strictObject({ id, position: z.number().int(), title: short, instructions: text, example: text, interaction: activityInteraction.optional(),
    dueAt: date.nullable(), deadlineExtended: z.boolean(), maxPoints: z.number().int().min(0).max(100).nullable() })),
  materials: z.array(z.strictObject({ id, title: short, text, hasFile: z.boolean() })) });
const mission = z.strictObject({ id, classroomId: id, status: z.enum(['draft', 'published', 'archived']),
  draftVersion: version.nullable(), publishedVersion: version.nullable() });
const classroom = z.strictObject({ id, name: short, shift: z.string().nullable().optional(), role: z.enum(['student', 'teacher', 'monitor']), archivedAt: date.nullable().optional(), ownerId: id.optional(), isOwner: z.boolean().optional() });
const gradePeriod = z.strictObject({ id, classroomId: id, name: short, formula: z.enum(['weighted_average', 'simple_average', 'sum']), startsAt: date.nullable(), endsAt: date.nullable(), assessments: z.array(z.strictObject({ id, missionId: id, title: short, weight: z.number().int().positive() })) });
const gradebook = z.strictObject({ period: gradePeriod, students: z.array(z.strictObject({ studentId: id, name: z.string(), assessments: z.array(z.strictObject({ assessmentId: id, missionId: id, title: short, value: z.number().nullable(), weight: z.number().int().positive() })), average: z.number().nullable() })) });
const stepScore = z.strictObject({ stepId: id, points: z.number().int().min(0).max(100), comment: z.string().trim().max(1000) });
const stepScoreInput = z.strictObject({ stepId: id, points: z.number().int().min(1).max(100), comment: z.string().trim().max(1000) });
const feedbackDraft = z.strictObject({ content: z.string().trim().min(1).max(6000), scores: z.array(stepScoreInput).max(10) });
const feedback = z.strictObject({ id, content: text, createdAt: date,
  scores: z.array(stepScore).nullable(), totalPoints: z.number().int().min(0).nullable() });
const submission = z.strictObject({ id, versionId: id, userId: id, aiContentConsent: z.boolean().optional(), updatedById: id.nullable().optional(), updatedByName: z.string().nullable().optional(), groupId: id.nullable(), attempt: z.number().int().positive().optional(), revisionRequested: z.boolean().optional(), status: z.enum(['draft', 'partial', 'submitted', 'reviewed']),
  content: z.string().max(12000), stepResponses: z.record(z.string(), z.string().max(12000)).optional(), stepRevisions: z.record(id, z.number().int().min(0)).optional(),
  validations: z.array(z.strictObject({ stepId: id, userId: id, userName: z.string().optional(), validatedAt: date, current: z.boolean() })).optional(), submittedStepIds: z.array(id).optional(), submittedStepAt: z.record(id, date).optional(), hasAudio: z.boolean().optional(), hasTextFile: z.boolean().optional(), completedStepIds: z.array(id), currentStepId: id, revision: z.number().int(),
  submittedAt: date.nullable(), updatedAt: date, gradingSteps: z.array(z.strictObject({ id, title: short, dueAt: date.nullable(), baseDueAt: date.nullable(), deadlineExtended: z.boolean(), completedAt: date.nullable(), late: z.boolean(), maxPoints: z.number().int().min(0).max(100).nullable() })), feedback: z.array(feedback) });
const barrier = z.strictObject({ id, stepId: id, description: text, sharedWithTeacher: z.boolean(), response: text.nullable(), createdAt: date });
const generation = z.strictObject({ id, missionId: id, status: z.enum(['running', 'succeeded', 'failed', 'cancelled']),
  outputVersionId: id.nullable(), createdAt: date });

const optionalText = (max: number) => z.string().trim().min(1).max(max).nullable().optional();
const studentInput = z.strictObject({ registration: optionalText(50), institution: optionalText(80),
  unit: optionalText(150), course: optionalText(150), period: optionalText(50), preferredWorkMode: z.enum(['individual', 'group', 'mixed']).optional() });
const teaching = z.strictObject({ subject: z.string().trim().min(1).max(150), course: z.string().trim().min(1).max(150) });
const teacherInput = z.strictObject({ teachings: z.array(teaching).max(20).superRefine((rows, ctx) => {
  const seen = new Set<string>();
  rows.forEach((row, index) => {
    const key = JSON.stringify([row.subject.toLocaleLowerCase('pt-BR'), row.course.toLocaleLowerCase('pt-BR')]);
    if (seen.has(key)) ctx.addIssue({ code: 'custom', path: [index], message: 'Disciplina e curso repetidos.' });
    seen.add(key);
  });
}) });
const academicProfile = z.strictObject({ id, name: z.string(), email: z.email(), emailVerified: z.boolean(),
  aiContentConsent: z.boolean(),
  phone: z.string().nullable(), alternateEmail: z.string().nullable(),
  student: z.strictObject({ registration: z.string().nullable(), institution: z.string().nullable(),
    unit: z.string().nullable(), course: z.string().nullable(), period: z.string().nullable(), preferredWorkMode: z.enum(['individual', 'group', 'mixed']) }).nullable(),
  teacher: z.strictObject({ teachings: z.array(teaching) }).nullable() });
export const profileInput = z.strictObject({ name: z.string().trim().min(1).max(150).optional(), phone: optionalText(30),
  alternateEmail: z.email().max(150).nullable().optional(), aiContentConsent: z.boolean().optional(), student: studentInput.optional(), teacher: teacherInput.optional() });

export const needCode = z.enum(['image-description', 'transcript', 'clear-instructions', 'short-steps', 'worked-example', 'glossary', 'audio-response', 'text-file']);
export const disabilityCode = z.enum(['visual', 'hearing', 'physical', 'intellectual', 'multiple', 'other', 'blindness', 'low-vision', 'color-vision', 'deafness', 'hard-of-hearing', 'autism', 'dyslexia', 'adhd']);
export const responseFormat = z.enum(['text', 'audio', 'text_file']);
const unique = <T extends z.ZodType>(item: T, max: number) => z.array(item).max(max).refine(items => new Set(items).size === items.length, 'Seleção repetida.');
const needsFields = { disabilities: unique(disabilityCode, 14), supports: unique(needCode, 8), preferredFormats: unique(responseFormat, 3) };
export const learningNeedsInput = z.strictObject({ ...needsFields, expectedRevision: z.number().int().min(0) });
const learningNeeds = z.strictObject({ ...needsFields, revision: z.number().int() });
const needsShare = z.strictObject({ classroomId: id, shared: z.boolean(), includeDisabilities: z.boolean(), revision: z.number().int() });
export const adaptationInput = z.strictObject({ versionId: id, stepId: id.nullable(), audience: z.literal('students'), studentIds: unique(id, 1).min(1),
  instructions: z.string().trim().min(1).max(6000), example: z.string().trim().max(3000), supportNeeds: unique(needCode, 8),
  allowedFormats: unique(responseFormat, 3).refine(f => f.includes('text'), 'Mantenha a entrega por texto disponível.'), reviewed: z.literal(true) }).superRefine((v, ctx) => {
  if (v.studentIds.length !== 1) ctx.addIssue({ code: 'custom', path: ['studentIds'], message: 'Escolha um único aluno destinatário.' });
});
const adaptation = z.strictObject({ id, versionId: id, stepId: id.nullable(), audience: z.enum(['classroom', 'students']), studentIds: z.array(id),
  instructions: z.string(), example: z.string(), supportNeeds: z.array(needCode), allowedFormats: z.array(responseFormat), revision: z.number().int() });
const strategyId = z.enum(strategyCatalog.map(s => s.id));
export const supportDraft = z.strictObject({ items: z.array(z.strictObject({ strategyId: z.enum(['step-checklist', 'worked-example', 'context-glossary', 'written-instructions', 'planning-outline']), content: z.string().trim().min(1).max(3000) })).min(1).max(5) });
const audioInput = z.union([z.strictObject({ base64: z.string().min(60).max(1400000) }), z.strictObject({ itemId: id })]).nullable().optional();
const strategyItem = z.strictObject({ strategyId, content: z.string().trim().min(1).max(3000), audio: audioInput });
export const strategyPlanInput = z.strictObject({ versionId: id, stepId: id.nullable(), audience: z.enum(['classroom', 'students']),
  studentIds: z.array(id).max(50), items: z.array(strategyItem).min(1).max(8), reviewed: z.literal(true) }).superRefine((input, ctx) => {
  if ((input.audience === 'classroom' && input.studentIds.length !== 0) || (input.audience === 'students' && input.studentIds.length === 0))
    ctx.addIssue({ code: 'custom', path: ['studentIds'], message: 'Confira os destinatários.' });
  if (new Set(input.studentIds).size !== input.studentIds.length || new Set(input.items.map(item => item.strategyId)).size !== input.items.length)
    ctx.addIssue({ code: 'custom', message: 'Itens ou destinatários repetidos.' });
});
const strategyPlan = z.strictObject({ id, versionId: id, stepId: id.nullable(), audience: z.enum(['classroom', 'students']), revision: z.number().int(),
  items: z.array(z.strictObject({ id, strategyId, title: short, content: z.string(), hasAudio: z.boolean().optional() })),
  recipients: z.array(z.strictObject({ id, name: z.string() })) });

const classroomsQuery = page.extend({ view: z.enum(['active', 'archived']).optional() });

export const routes = {
  ...materialRoutes,
  health: { method: 'get', path: '/v1/health', body: empty, query: empty, response: z.strictObject({ status: z.literal('ok'), service: z.literal('travessia-api'), stage: z.literal('mvp') }), public: true },
  me: { method: 'get', path: '/v1/me', body: empty, query: empty, response: z.strictObject({ id, name: z.string(), email: z.email(), course: z.string().nullable(), demo: z.boolean(), preferences: preferences }) },
  profile: { method: 'get', path: '/v1/me/profile', body: empty, query: empty, response: academicProfile },
  updateProfile: { method: 'patch', path: '/v1/me/profile', body: profileInput, query: empty, response: academicProfile },
  learningOptions: { method: 'get', path: '/v1/learning-options', body: empty, query: empty, response: z.strictObject({ supports: z.array(z.strictObject({ id: needCode, label: short })), disabilities: z.array(z.strictObject({ id: disabilityCode, label: short })), formats: z.array(z.strictObject({ id: responseFormat, label: short })) }) },
  learningNeeds: { method: 'get', path: '/v1/me/learning-needs', body: empty, query: empty, response: learningNeeds },
  updateLearningNeeds: { method: 'patch', path: '/v1/me/learning-needs', body: learningNeedsInput, query: empty, response: learningNeeds },
  needsSharing: { method: 'get', path: '/v1/classrooms/{id}/needs-sharing', body: empty, query: empty, response: needsShare },
  updateNeedsSharing: { method: 'patch', path: '/v1/classrooms/{id}/needs-sharing', body: z.strictObject({ shared: z.boolean(), includeDisabilities: z.boolean(), expectedRevision: z.number().int().min(0) }), query: empty, response: needsShare },
  sharedLearningNeeds: { method: 'get', path: '/v1/classrooms/{id}/learning-needs', body: empty, query: page, response: list(z.strictObject({ userId: id, name: z.string(), supports: z.array(needCode), preferredFormats: z.array(responseFormat), disabilities: z.array(disabilityCode).nullable() })) },
  adaptationPlans: { method: 'get', path: '/v1/activities/{id}/adaptations', body: empty, query: z.strictObject({ versionId: id }), response: z.strictObject({ items: z.array(adaptation) }) },
  createAdaptation: { method: 'post', path: '/v1/activities/{id}/adaptations', body: adaptationInput.safeExtend({ requestKey: z.uuid() }), query: empty, response: adaptation },
  updateAdaptation: { method: 'patch', path: '/v1/activities/{id}/adaptations/{planId}', body: adaptationInput.safeExtend({ expectedRevision: z.number().int().min(1) }), query: empty, response: adaptation },
  removeAdaptation: { method: 'post', path: '/v1/activities/{id}/adaptations/{planId}/remove', body: z.strictObject({ expectedRevision: z.number().int().min(1) }), query: empty, response: z.strictObject({ removed: z.literal(true) }) },
  learnerAdaptations: { method: 'get', path: '/v1/activities/{id}/my-adaptations', body: empty, query: z.strictObject({ versionId: id }), response: z.strictObject({ versionId: id, allowedFormats: z.array(responseFormat), items: z.array(z.strictObject({ id, stepId: id.nullable(), instructions: z.string(), example: z.string() })) }) },
  submissionAudio: { method: 'get', path: '/v1/submissions/{id}/audio', body: empty, query: empty, response: z.strictObject({ base64: z.string(), mimeType: z.literal('audio/wav') }) },
  submissionTextFile: { method: 'get', path: '/v1/submissions/{id}/text-file', body: empty, query: empty, response: z.strictObject({ name: z.literal('atividade.txt'), text: z.string() }) },
  strategyCatalog: { method: 'get', path: '/v1/strategies', body: empty, query: empty, response: z.strictObject({ items: z.array(z.strictObject({
    id: strategyId, title: short, category: short, description: z.string(), guidance: z.string(), example: z.string(),
  })) }) },
  strategyRecipients: { method: 'get', path: '/v1/activities/{id}/strategy-recipients', body: empty, query: page, response: list(z.strictObject({ id, name: z.string() })) },
  strategyPlans: { method: 'get', path: '/v1/activities/{id}/strategy-plans', body: empty, query: z.strictObject({ versionId: id }), response: z.strictObject({ items: z.array(strategyPlan) }) },
  createStrategyPlan: { method: 'post', path: '/v1/activities/{id}/strategy-plans', body: strategyPlanInput.safeExtend({ requestKey: z.uuid() }), query: empty, response: strategyPlan },
  updateStrategyPlan: { method: 'patch', path: '/v1/activities/{id}/strategy-plans/{planId}', body: strategyPlanInput.safeExtend({ expectedRevision: z.number().int().min(1) }), query: empty, response: strategyPlan },
  removeStrategyPlan: { method: 'post', path: '/v1/activities/{id}/strategy-plans/{planId}/remove', body: z.strictObject({ expectedRevision: z.number().int().min(1) }), query: empty, response: z.strictObject({ removed: z.literal(true) }) },
  missionSupports: { method: 'get', path: '/v1/activities/{id}/supports', body: empty, query: z.strictObject({ versionId: id }), response: z.strictObject({ versionId: id,
    items: z.array(z.strictObject({ id, stepId: id.nullable(), title: short, content: z.string(), hasAudio: z.boolean().optional() })) }) },
  supportAudio: { method: 'get', path: '/v1/activities/{id}/support-audio/{itemId}', body: empty, query: empty, response: z.strictObject({ base64: z.string(), mimeType: z.literal('audio/wav') }) },
  generateSupports: { method: 'post', path: '/v1/activities/{id}/ai-supports', body: z.strictObject({ versionId: id, stepId: id.nullable(), materialIds: z.array(id).min(1).max(3), strategyIds: z.array(z.enum(['step-checklist', 'worked-example', 'context-glossary', 'written-instructions', 'planning-outline'])).min(1).max(5), activityAdaptation: z.literal(true).optional(), supportNeeds: unique(needCode, 8).optional(), approvedForProvider: z.literal(true), idempotencyKey: z.uuid() }), query: empty, response: z.strictObject({ id, status: z.enum(['running', 'succeeded', 'failed']), draft: supportDraft.nullable() }) },
  preferences: { method: 'patch', path: '/v1/me/preferences', body: preferences, query: empty, response: preferences },
  classrooms: { method: 'get', path: '/v1/classrooms', body: empty, query: classroomsQuery, response: list(classroom) },
  createClassroom: { method: 'post', path: '/v1/classrooms', body: z.strictObject({ name: short, shift: optionalText(50) }), query: empty, response: classroom },
  archiveClassroom: { method: 'delete', path: '/v1/classrooms/{id}', body: empty, query: empty, response: z.strictObject({ archived: z.literal(true), archivedAt: date }) },
  gradePeriods: { method: 'get', path: '/v1/classrooms/{id}/grade-periods', body: empty, query: empty, response: z.strictObject({ items: z.array(gradePeriod) }) },
  createGradePeriod: { method: 'post', path: '/v1/classrooms/{id}/grade-periods', body: z.strictObject({ name: short, startsAt: date.nullable().optional(), endsAt: date.nullable().optional() }), query: empty, response: gradePeriod },
  addGradeAssessment: { method: 'post', path: '/v1/grade-periods/{id}/assessments', body: z.strictObject({ missionId: id, weight: z.number().int().positive().max(100) }), query: empty, response: z.strictObject({ id, missionId: id, title: short, weight: z.number().int().positive() }) },
  gradebook: { method: 'get', path: '/v1/grade-periods/{id}/gradebook', body: empty, query: empty, response: gradebook },
  members: { method: 'get', path: '/v1/classrooms/{id}/members', body: empty, query: page,
    response: list(z.strictObject({ id, name: z.string(), role: z.enum(['student', 'teacher', 'monitor']), active: z.boolean() })) },
  leaveClassroom: { method: 'post', path: '/v1/classrooms/{id}/leave', body: empty, query: empty, response: z.strictObject({ left: z.literal(true) }) },
  revokeMember: { method: 'delete', path: '/v1/classrooms/{id}/members/{memberId}', body: empty, query: empty, response: z.strictObject({ revoked: z.literal(true) }) },
  invitations: { method: 'get', path: '/v1/classrooms/{id}/invitations', body: empty, query: page, response: list(z.strictObject({ id, role: z.enum(['student', 'monitor']), reusable: z.boolean(), createdAt: date, expiresAt: date })) },
  invite: { method: 'post', path: '/v1/classrooms/{id}/invitations', body: z.strictObject({ reusable: z.boolean().optional(), role: z.enum(['student', 'monitor']).optional() }), query: empty,
    response: z.strictObject({ id, token: z.string(), code: z.string().regex(/^[A-HJ-NP-Z2-9]{8}$/), role: z.enum(['student', 'monitor']), reusable: z.boolean(), createdAt: date, expiresAt: date }) },
  revokeInvite: { method: 'delete', path: '/v1/classrooms/{id}/invitations/{invitationId}', body: empty, query: empty, response: z.strictObject({ revoked: z.literal(true) }) },
  acceptInvite: { method: 'post', path: '/v1/invitations/accept', body: z.strictObject({ token: z.string().regex(/^(?:[a-f0-9]{64}|[A-HJ-NP-Z2-9]{8})$/) }), query: empty, response: classroom },
  missions: { method: 'get', path: '/v1/classrooms/{id}/activities', body: empty, query: page, response: list(mission) },
  createMission: { method: 'post', path: '/v1/classrooms/{id}/activities', body: missionInput, query: empty, response: mission },
  mission: { method: 'get', path: '/v1/activities/{id}', body: empty, query: empty, response: mission },
  copyMission: { method: 'post', path: '/v1/activities/{id}/copy', body: z.strictObject({ targetClassroomId: id }), query: empty, response: mission },
  editMission: { method: 'patch', path: '/v1/activities/{id}', body: missionInput.extend({ expectedDraftVersionId: id.nullable(), carryForwardMaterialIds: z.array(id).max(30).optional() }), query: empty, response: mission },
  publish: { method: 'post', path: '/v1/activities/{id}/publish', body: z.strictObject({ versionId: id, reviewed: z.literal(true) }), query: empty, response: mission },
  archive: { method: 'post', path: '/v1/activities/{id}/archive', body: empty, query: empty, response: mission },
  deleteMission: { method: 'delete', path: '/v1/activities/{id}', body: empty, query: empty, response: z.strictObject({ deleted: z.literal(true) }) },
  groups: { method: 'get', path: '/v1/activities/{id}/groups', body: empty, query: empty, response: z.strictObject({ items: z.array(z.strictObject({ id, name: short, leaderId: id.nullable(), studentIds: z.array(id), hasSubmissions: z.boolean().optional(), canAddMembers: z.boolean() })), participationMode: z.enum(['group', 'individual']).nullable() }) },
  createGroup: { method: 'post', path: '/v1/activities/{id}/groups', body: z.strictObject({ name: z.string().trim().min(1).max(150), leaderId: id.nullable().optional(), studentIds: unique(id, 50).min(1) }), query: empty, response: z.strictObject({ id, name: short, leaderId: id.nullable(), studentIds: z.array(id), hasSubmissions: z.boolean().optional(), canAddMembers: z.boolean() }) },
  updateGroup: { method: 'patch', path: '/v1/activities/{id}/groups/{groupId}', body: z.strictObject({ name: z.string().trim().min(1).max(150).optional(), leaderId: id.nullable().optional(), studentIds: unique(id, 50).min(1) }), query: empty, response: z.strictObject({ id, name: short, leaderId: id.nullable(), studentIds: z.array(id), hasSubmissions: z.boolean().optional(), canAddMembers: z.boolean() }) },
  removeGroup: { method: 'delete', path: '/v1/activities/{id}/groups/{groupId}', body: empty, query: empty, response: z.strictObject({ removed: z.literal(true) }) },
  setParticipationMode: { method: 'patch', path: '/v1/activities/{id}/participants/{studentId}', body: z.strictObject({ mode: z.enum(['group', 'individual']), reason: z.string().trim().max(500).nullable().optional() }), query: empty, response: z.strictObject({ studentId: id, mode: z.enum(['group', 'individual']), groupId: id.nullable(), reason: z.string().nullable() }) },
  saveSubmission: { method: 'post', path: '/v1/activities/{id}/submissions',
    body: z.strictObject({ versionId: id, content: z.string().max(12000), stepId: id.optional(), stepResponses: z.record(id, z.string().max(12000)).optional(), audio: z.string().min(60).max(1400000).nullable().optional(), textFile: z.strictObject({ text: z.string().max(20000) }).nullable().optional(), completedStepIds: z.array(id).max(10), currentStepId: id,
      status: z.enum(['draft', 'submitted']), submitStepIds: unique(id, 10).optional(), expectedRevision: z.number().int().min(0) }), query: empty, response: submission },
  validateSubmissionStep: { method: 'post', path: '/v1/submissions/{id}/steps/{stepId}/validate', body: z.strictObject({ expectedStepRevision: z.number().int().min(0) }), query: empty, response: submission },
  submissions: { method: 'get', path: '/v1/activities/{id}/submissions', body: empty, query: page, response: list(submission) },
  submission: { method: 'get', path: '/v1/submissions/{id}', body: empty, query: empty, response: submission },
  feedback: { method: 'post', path: '/v1/submissions/{id}/feedback', body: z.strictObject({ content: text, requestRevision: z.boolean().optional(), scores: z.array(stepScoreInput).max(10).optional() }), query: empty, response: submission },
  generateFeedbackDraft: { method: 'post', path: '/v1/submissions/{id}/ai-feedback-draft', body: z.strictObject({ approvedForProvider: z.literal(true), idempotencyKey: z.uuid() }), query: empty,
    response: z.strictObject({ id, status: z.enum(['running', 'succeeded', 'failed']), draft: feedbackDraft.nullable() }) },
  setStepDeadlineExtension: { method: 'patch', path: '/v1/activities/{id}/steps/{stepId}/deadline-extension', body: z.strictObject({ studentId: id, dueAt: date.nullable() }), query: empty,
    response: z.strictObject({ stepId: id, studentId: id, dueAt: date.nullable() }) },
  createBarrier: { method: 'post', path: '/v1/steps/{id}/barriers', body: z.strictObject({ description: text, sharedWithTeacher: z.boolean() }), query: empty, response: barrier },
  barriers: { method: 'get', path: '/v1/classrooms/{id}/barriers', body: empty, query: page, response: list(barrier) },
  barrier: { method: 'get', path: '/v1/barriers/{id}', body: empty, query: empty, response: barrier },
  respondBarrier: { method: 'post', path: '/v1/barriers/{id}/response', body: z.strictObject({ response: text }), query: empty, response: barrier },
  download: { method: 'get', path: '/v1/materials/{id}/download', body: empty, query: empty, response: z.strictObject({ url: z.url(), expiresIn: z.literal(60) }) },
  upload: { method: 'post', path: '/v1/classrooms/{id}/uploads', body: empty, query: empty, response: empty },
  generate: { method: 'post', path: '/v1/activities/{id}/ai-drafts', body: z.strictObject({ materialIds: z.array(id).min(1).max(3), objectives: z.array(short).min(1).max(5),
    approvedForProvider: z.literal(true), idempotencyKey: z.string().uuid() }), query: empty, response: generation },
  generation: { method: 'get', path: '/v1/ai-generations/{id}', body: empty, query: empty, response: generation },
} as const;
export type Operation = keyof typeof routes;
export type Body<K extends Operation> = z.infer<(typeof routes)[K]['body']>;
export type Paging = z.infer<typeof page>;

export function openapi() {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const [operationId, route] of Object.entries(routes)) {
    const parameters: {name: string; in: string; required: boolean; schema: unknown}[] = Array.from(route.path.matchAll(/\{(\w+)\}/g), ([, name]) => ({ name, in: 'path', required: true, schema: z.toJSONSchema(id) }));
    const query = z.toJSONSchema(route.query, { io: 'input' }) as { properties?: Record<string, unknown>; required?: string[] };
    for (const [name, schema] of Object.entries(query.properties ?? {})) parameters.push({ name, in: 'query', required: query.required?.includes(name) ?? false, schema });
    (paths[route.path] ??= {})[route.method] = { operationId, security: 'public' in route && route.public === true ? [] : [{ session: [] }], parameters,
      ...(route.method === 'get' || route.method === 'delete' ? {} : { requestBody: { required: true, content: { 'application/json': { schema: z.toJSONSchema(route.body) } } } }),
      responses: { '200': { description: 'Sucesso', content: 'binary' in route ? { 'application/octet-stream': { schema: { type: 'string', format: 'binary' } } } : { 'application/json': { schema: z.toJSONSchema(route.response) } } },
        default: { description: 'Erro', content: { 'application/json': { schema: z.toJSONSchema(error) } } } } };
  }
  return { openapi: '3.1.0', info: { title: 'Travessia API', version: '1.0.0', description: 'Produto implementado; auth Better Auth em /api/auth, documentado em BACKEND-INTEGRATION.md.' },
    servers: [{ url: 'http://localhost:3001' }], paths,
    components: { securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'better-auth.session_token', description: 'Em HTTPS: __Secure-better-auth.session_token' } } } };
}
