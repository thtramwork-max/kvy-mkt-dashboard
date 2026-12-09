// Conservative daily request budgets. Tighter settings may lower each budget.
export const REQUEST_LIMITS = {
  google_auth: 40, sheets: 120, gsc_search: 1200, gsc_inspection: 2000,
  ga4: 100, trello: 100, website: 360, slack: 20,
}

export const USAGE_ZONES = { ga4: 'America/Los_Angeles', gsc_inspection: 'America/Los_Angeles' }
