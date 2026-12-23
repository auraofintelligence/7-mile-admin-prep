// Grant and investment pathways that fit 7 Mile, picked from the Stradbroke Grants Lab
// (https://auraofintelligence.github.io/stradbroke-grants-lab/) and checked against each funder's page.
// Dates are ISO (YYYY-MM-DD). Leave closes empty for rolling programs. Update `checked` whenever a line is re-checked.
// cofund: none (no matched funding required), required (cash or in-kind contribution required), finance (loan, investment or contract), check (not stated).
// body: community (the not-for-profit corporation), commercial (the company), either, or pbc (only through the native title body).
export const COFUND = { none: 'No matched funding required', required: 'Contribution required', finance: 'Loan, investment or contract', check: 'Contribution not stated' };
export const GRANTS_LAB = 'https://auraofintelligence.github.io/stradbroke-grants-lab/';

export const GRANT_PATHS = [
  { key: 'ilsc-ocof', cofund: 'check', cofundNote: 'Not stated on the program page. Ask the ILSC office.', name: 'Our Country Our Future (Plan stream)', funder: 'Indigenous Land and Sea Corporation', amount: 'Plan: up to $100,000, or $100,000 to $300,000',
    body: 'community', rolling: true, opens: '', closes: '', url: 'https://www.ilsc.gov.au/get-support/plan-acquire-or-manage-country-ocof', checked: '2026-12-24',
    fit: 'Planning and capability for Country. The Plan stream is for groups not yet ready to manage or acquire, which fits 7 Mile now.',
    needs: 'An Indigenous-controlled group with authority to speak for the land, and an ABN. Talk to the ILSC office before the expression of interest.' },
  { key: 'pbc-strategic', cofund: 'check', cofundNote: 'Not stated on the program page. Check the GrantConnect guidelines.', name: 'PBC Strategic Projects', funder: 'National Indigenous Australians Agency', amount: 'Usually $50,000 to $750,000, over up to three years',
    body: 'pbc', rolling: true, opens: '', closes: '2029-06-30', url: 'https://www.niaa.gov.au/our-work/environment-and-land/capacity-building-native-title-corporations', checked: '2026-12-24',
    fit: 'Native title agreement-making and economic projects.',
    needs: 'Only the native title body corporate can apply, or another group with its written authorisation.' },
  { key: 'niaa-cip', cofund: 'check', cofundNote: 'Set case by case with NIAA.', name: 'Community Initiated Proposals', funder: 'National Indigenous Australians Agency', amount: 'Varies; full applications by invitation',
    body: 'either', rolling: true, opens: '', closes: '', url: 'https://www.niaa.gov.au/our-work/grants-and-funding/community-initiated-proposals', checked: '2026-11-17',
    fit: 'A proposal developed with the community it affects. Starts as a conversation with the NIAA regional office.',
    needs: 'Clear community backing for the proposal.' },
  { key: 'redland-build-thrive', cofund: 'none', cofundNote: 'No contribution required. Other support such as volunteers helps the assessment.', name: 'Build and Thrive Grant, Round 2', funder: 'Redland City Council', amount: 'Up to $85,500, in one year or across three',
    body: 'community', rolling: false, opens: '2027-01-11', closes: '2027-02-07', url: 'https://www.redland.qld.gov.au/Grants-and-sponsorship/Build-and-Thrive-Grant', checked: '2026-12-24',
    fit: 'Larger or multi-year community infrastructure projects. Rounds run twice a year.',
    needs: 'An incorporated not-for-profit, or an auspice arrangement with one. Council asks applicants to talk to its grants team first.' },
  { key: 'redland-community-support', cofund: 'none', cofundNote: 'No contribution required.', name: 'Community Support Grant, Rounds 3 and 4', funder: 'Redland City Council', amount: 'Up to $20,000',
    body: 'community', rolling: false, opens: '2027-02-08', closes: '2027-02-28', url: 'https://www.redland.qld.gov.au/Grants-and-sponsorship/Community-Support-Grant', checked: '2026-12-24',
    fit: 'Small community projects and equipment. Round 4 runs 5 to 25 April 2027.',
    needs: 'An incorporated not-for-profit, or an unincorporated group through an eligible auspice.' },
  { key: 'redland-celebration', cofund: 'none', cofundNote: 'No contribution required. Volunteers or other funding help the assessment.', name: 'Community Celebration Grant, Rounds 3 and 4', funder: 'Redland City Council', amount: 'Up to $15,000',
    body: 'community', rolling: false, opens: '2027-02-22', closes: '2027-03-14', url: 'https://www.redland.qld.gov.au/Grants-and-sponsorship/Community-Celebration-Grant', checked: '2026-12-24',
    fit: 'Gatherings and community celebrations. Round 4 runs 19 April to 9 May 2027.',
    needs: 'An incorporated not-for-profit or auspiced group, with public liability insurance.' },
  { key: 'redland-radf', cofund: 'required', cofundNote: 'A significant contribution is required, and it can be in-kind (volunteer time, venues, materials).', name: 'Regional Arts Development Fund, Round 2', funder: 'Redland City Council and Arts Queensland', amount: 'Up to $10,000',
    body: 'either', rolling: false, opens: '2027-03-16', closes: '2027-04-12', url: 'https://www.redland.qld.gov.au/Grants-and-sponsorship/Regional-Arts-Development-Fund', checked: '2026-12-24',
    fit: 'Making, residencies and cultural arts projects with a Redland benefit.',
    needs: 'An ABN or an incorporated auspice, and two letters of support.' },
  { key: 'redland-rapid-response', cofund: 'none', cofundNote: 'No contribution required.', name: 'Rapid Response Grant', funder: 'Redland City Council', amount: '$500 to $3,000',
    body: 'community', rolling: true, opens: '', closes: '2027-04-30', url: 'https://www.redland.qld.gov.au/Grants-and-sponsorship/Rapid-Response-Grant', checked: '2026-12-24',
    fit: 'Small, quick costs. Open until 30 April 2027 or until the money runs out.',
    needs: 'An incorporated not-for-profit with an ABN, bank account and public liability insurance.' },
  { key: 'creative-australia-apo', cofund: 'check', cofundNote: 'No minimum stated. The budget shows other income and in-kind support.', name: 'Arts Projects for Organisations', funder: 'Creative Australia', amount: '$20,000 to $100,000',
    body: 'community', rolling: false, opens: '', closes: '2027-03-02', url: 'https://creative.gov.au/investment-and-development/arts-projects-organisations', checked: '2026-12-24',
    fit: 'Arts and cultural programs, such as residencies or a making program.',
    needs: 'An organisation. Individuals and groups apply through other categories.' },
  { key: 'iba-startup', cofund: 'finance', cofundNote: 'Mostly a loan to repay; up to 30% can be a grant for assets.', name: 'Start-Up Finance Package', funder: 'Indigenous Business Australia', amount: 'Up to $150,000; up to 30% of the loan as a grant for assets',
    body: 'commercial', rolling: true, opens: '', closes: '', url: 'https://iba.gov.au/business/finance/business-loan/', checked: '2026-12-24',
    fit: 'Start-up capital for the company: short-stay fit-out, equipment, vehicles. IBA business loans run from $10,000 to $5 million later on.',
    needs: 'A 50% or more Indigenous-owned business trading less than two years, with a commercially viable plan.' },
  { key: 'fn-innovation-qld', cofund: 'finance', cofundNote: 'Advisory support and impact investment.', name: 'First Nations Innovation Acceleration Program', funder: 'Advance Queensland and First Australians Capital', amount: 'Advisory support; impact investment up to $100,000',
    body: 'commercial', rolling: false, opens: '', closes: '2027-02-04', url: 'https://business.gov.au/grants-and-programs/first-nations-innovation-acceleration-program-qld', checked: '2026-12-24',
    fit: 'Scaling an innovative First Nations business. One for later rounds.',
    needs: 'An established First Nations-owned Queensland business operating for at least two years.' },
  { key: 'sedi', cofund: 'check', cofundNote: 'No match stated. The grant cannot be more than annual turnover.', name: 'Social Enterprise Development Initiative grants', funder: 'Department of Social Services', amount: 'Up to $120,000 for capability services',
    body: 'either', rolling: true, opens: '', closes: '2027-06-30', url: 'https://www.dss.gov.au/social-impact-investing/social-enterprise-development-initiative', checked: '2026-12-24',
    fit: 'Business planning, legal and financial advice for a trading social enterprise, with a First Nations pathway. The program runs to June 2027.',
    needs: 'An existing social enterprise with trading income. The grant cannot exceed annual turnover.' },
  { key: 'qld-chip', cofund: 'finance', cofundNote: 'Negotiated project support with a housing provider, not a grant.', name: 'Community Housing Investment Pipeline', funder: 'Queensland Department of Housing', amount: 'Negotiated project support, not a set grant',
    body: 'either', rolling: true, opens: '', closes: '', url: 'https://www.housing.qld.gov.au/initiatives/qld-community-housing-investment-pipeline', checked: '2026-09-24',
    fit: 'Permanent homes, delivered with a registered community housing provider.',
    needs: 'A registered community housing provider as partner, a real site and landowner agreement.' },
  { key: 'thriving-suburbs', cofund: 'required', cofundNote: 'Past rounds required the applicant to co-fund, usually with up to 50% from the Commonwealth.', name: 'Thriving Suburbs and Growing Regions', funder: 'Australian Government, Department of Infrastructure', amount: '$250,000 to $15 million for capital works',
    body: 'community', rolling: false, opens: '', closes: '', url: 'https://www.infrastructure.gov.au/territories-regions/regional-australia/regional-and-community-programs/community-infrastructure-thriving-suburbs-growing-regions', checked: '2026-09-26',
    fit: 'Shared facilities once a site and design exist. Rounds were forecast but not yet open when last checked.',
    needs: 'An incorporated not-for-profit, site control and co-funding.' },
  { key: 'ipp', cofund: 'finance', cofundNote: 'Paid contracts, not grants.', name: 'Indigenous Procurement Policy', funder: 'National Indigenous Australians Agency', amount: 'Contracts, not grants',
    body: 'commercial', rolling: true, opens: '', closes: '', url: 'https://www.niaa.gov.au/our-work/employment-and-economic-development/indigenous-procurement-policy-ipp', checked: '2026-09-01',
    fit: 'Government work for the company, such as visitor, land care or event services.',
    needs: 'Verified Indigenous ownership and control.' }
];

// Which window a pathway is in on a given day (YYYY-MM-DD).
export function pathWindow(p, today) {
  if (p.closes && p.closes < today) return 'closed';
  if (p.opens && p.opens > today) return 'soon';
  if (p.rolling || (p.opens && p.opens <= today) || (!p.opens && p.closes)) return 'open';
  return 'later';
}
