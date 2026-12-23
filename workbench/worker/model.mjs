import { GRANT_PATHS, GRANTS_LAB, COFUND } from './grant-paths.mjs';
// The 7 Mile working model: stages, desks, the two planned entities and roles.
// Task and document definitions come from plan-data.mjs (generated from plan.json).
import PLAN from './plan-data.mjs';

export const ENTITIES = [
  { key: 'founding', title: 'Founding group', short: 'Founding', text: 'Shared work before either body exists: purpose, cultural process, land evidence and the agreements between the two.' },
  { key: 'community', title: 'Community body', short: 'Community', text: 'Working option: an ORIC (CATSI) not-for-profit corporation with Indigenous member control and cultural governance.' },
  { key: 'commercial', title: 'Commercial company', short: 'Commercial', text: 'Working option: a Pty Ltd company with Indigenous-majority shares and votes (41/39/20 working split).' }
];

export const STAGES = [
  { n: 1, title: 'Agree the purpose', streams: ['Foundations'] },
  { n: 2, title: 'Learn the land', streams: ['Land & approvals', 'Site planning', 'Site preparation'] },
  { n: 3, title: 'Set up the bodies', streams: ['Entities', 'Relationships', 'Governance'] },
  { n: 4, title: 'Shape a first stage', streams: ['Community living', 'Buildings & places', 'Shared facilities', 'Growing & commons', 'Culture & gatherings', 'Making & learning', 'Connected projects'] },
  { n: 5, title: 'Open and operate', streams: ['Business & operations'] }
];

export const DESKS = [
  { key: 'meetings', group: 'Governance', title: 'Meetings and decisions', office: 'Secretary', streams: ['Foundations'], text: 'Agendas, minutes, the decision register and what is approved for public release.' },
  { key: 'culture', group: 'Governance', title: 'Cultural direction', office: 'Cultural authority', streams: ['Culture & gatherings'], text: 'Cultural decisions, held by the claim holder as cultural authority. Nothing leaves the committee without his approval.' },
  { key: 'entities', group: 'Two bodies', title: 'Entities and agreements', office: 'Chair', streams: ['Entities', 'Relationships'], text: 'Rule book, constitution, shareholder terms, review pack and the agreements between the two bodies.' },
  { key: 'money', group: 'Two bodies', title: 'Money, records and policy', office: 'Treasurer', streams: ['Governance'], text: 'Separate accounts for each body, bookkeeping, compliance calendar, conflicts policy and assets.' },
  { key: 'grants', group: 'Two bodies', title: 'Grants and investment', office: 'Treasurer', streams: [], text: 'Grant rounds as they open and close, which body could apply, and investment conversations for the company.' },
  { key: 'land', group: 'The land', title: 'Land and approvals', office: 'Committee member', streams: ['Land & approvals', 'Site planning', 'Site preparation'], text: 'Claim and tenure records, survey, clean-up, zoning, referrals and applications.' },
  { key: 'living', group: 'The land', title: 'Homes, places and shared facilities', office: 'Committee member', streams: ['Community living', 'Buildings & places', 'Shared facilities'], text: 'Resident needs, buildings, visitor places, the shared kitchen and amenities.' },
  { key: 'growing', group: 'The land', title: 'Growing and commons', office: 'Committee member', streams: ['Growing & commons'], text: 'Food forest, bush orchard, nursery, Tower Farm, commons and water harvesting.' },
  { key: 'making', group: 'The land', title: 'Making, learning and connected labs', office: 'Committee member', streams: ['Making & learning', 'Connected projects'], text: 'Tools, repair and skill sharing, plus the Maker-Space, Tip Loop and Capsule Surge interfaces.' },
  { key: 'operations', group: 'Operating', title: 'Visitors and operations', office: 'Committee member', streams: ['Business & operations'], text: 'Cultural activities, stays, cash scenarios, safety, paid roles and opening decisions.' },
  { key: 'notices', group: 'Operating', title: 'Notices and communications', office: 'Webmaster', streams: [], text: 'Public updates and noticeboard drafts. Nothing leaves the committee without cultural consent.' }
];

export const DESK_STATUS = ['Webmaster holding', 'Invitation prepared', 'Committee holding'];
export const TASK_STATUS = ['To do', 'In progress', 'For review', 'Blocked', 'Done'];
export const FORMATION_STATUS = ['Not started', 'In progress', 'Ready for review', 'Done', 'Not needed'];
export const RECORD_KINDS = ['decision', 'meeting', 'grant', 'note'];

// Formation steps per entity. "tasks" links each step to the planning register.
export const FORMATION = {
  founding: [
    { key: 'purpose', title: 'Purposes and two-entity structure agreed', tasks: ['T01'] },
    { key: 'cultural-process', title: 'Cultural decision and permission process set by the relevant people', tasks: ['T02'] },
    { key: 'land-evidence', title: 'Claim, tenure and access evidence indexed', tasks: ['T03'] },
    { key: 'inter-entity', title: 'Responsibilities and benefit terms between the two bodies drafted', tasks: ['T19'] },
    { key: 'review', title: 'Review pack assembled and reviewer agreed', tasks: ['T11', 'T12'] },
    { key: 'conflicts', title: 'Conflict, related-party and delegation policy adopted', tasks: ['T22'] }
  ],
  community: [
    { key: 'membership-rules', title: 'Membership, director rules and cultural governance chosen', tasks: ['T04'] },
    { key: 'rule-book', title: 'ORIC rule book drafted', tasks: ['T05'] },
    { key: 'member-consents', title: 'Membership consents collected (held privately, not here)', tasks: ['T06'] },
    { key: 'director-consents', title: 'Director consents and eligibility (held privately, not here)', tasks: ['T07'] },
    { key: 'founding-meeting', title: 'Founding meeting or circulating consent held', tasks: ['T13'] },
    { key: 'lodge', title: 'Lodged with ORIC and registration recorded', tasks: ['T14'] },
    { key: 'charity', title: 'Charity and DGR eligibility assessed separately', tasks: ['T17'] },
    { key: 'registrations', title: 'ABN, TFN and tax registrations', tasks: ['T18'] },
    { key: 'bank', title: 'Bank account and signatories', tasks: ['T23'] }
  ],
  commercial: [
    { key: 'control', title: 'Shares, votes and durable Indigenous-majority control chosen', tasks: ['T08'] },
    { key: 'constitution', title: 'Company constitution drafted', tasks: ['T09'] },
    { key: 'shareholders', title: 'Shareholders agreement drafted', tasks: ['T10'] },
    { key: 'asic-inputs', title: 'Registered office, shares and ASIC inputs ready', tasks: ['T15'] },
    { key: 'register', title: 'Company registered and initial shares issued', tasks: ['T16'] },
    { key: 'registrations', title: 'ABN, TFN, GST and tax registrations', tasks: ['T18'] },
    { key: 'bank', title: 'Bank account and signatories', tasks: ['T23'] }
  ]
};

// Which body a task belongs to. Unlisted tasks are founding/shared work.
const COMMUNITY_TASKS = new Set(['T04', 'T05', 'T06', 'T07', 'T13', 'T14', 'T17']);
const COMMERCIAL_TASKS = new Set(['T08', 'T09', 'T10', 'T15', 'T16']);

export const ROLES = [
  { key: 'webmaster', title: 'Webmaster', edit: true },
  { key: 'chair', title: 'Chair', edit: true },
  { key: 'deputy_chair', title: 'Deputy Chair', edit: true },
  { key: 'secretary', title: 'Secretary', edit: true },
  { key: 'treasurer', title: 'Treasurer', edit: true },
  { key: 'cultural_authority', title: 'Cultural authority (claim holder, director)', edit: true },
  { key: 'committee', title: 'Committee member', edit: true },
  { key: 'observer', title: 'Observer (read only)', edit: false }
];
export const ROLE_KEYS = ROLES.map(r => r.key);
export const EDIT_ROLES = ROLES.filter(r => r.edit).map(r => r.key);
export const EXPORT_ROLES = ['webmaster', 'chair', 'secretary'];
export const CULTURAL_ROLE = 'cultural_authority';
export const SHARE_SCOPES = ['committee', 'public', 'island'];

export const stageOf = t => STAGES.find(s => s.streams.includes(t.stream));
export const deskOf = t => DESKS.find(d => d.streams.includes(t.stream));
export const entityOf = t => COMMUNITY_TASKS.has(t.id) ? 'community' : COMMERCIAL_TASKS.has(t.id) ? 'commercial' : 'founding';

export const TASKS = PLAN.tasks.map(t => ({ ...t, stage: stageOf(t).n, desk: deskOf(t).key, entity: entityOf(t) }));
export const DOCS = PLAN.docs;
export const taskById = id => TASKS.find(t => t.id === id);

export function publicModel() {
  return { entities: ENTITIES, stages: STAGES.map(({ n, title }) => ({ n, title })), desks: DESKS, deskStatus: DESK_STATUS,
    grantPaths: GRANT_PATHS, grantsLab: GRANTS_LAB, cofund: COFUND, taskStatus: TASK_STATUS, formationStatus: FORMATION_STATUS, formation: FORMATION, roles: ROLES, recordKinds: RECORD_KINDS,
    tasks: TASKS, docs: DOCS, refs: PLAN.refs || [], planVersion: PLAN.version, planUpdated: PLAN.updated };
}
