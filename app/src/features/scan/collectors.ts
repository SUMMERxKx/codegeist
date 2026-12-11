import { findApprovals } from '../item-types/approval/find'
import { findBlockedProjects } from '../item-types/blocked-project/find'
import { findBlockedSpaces } from '../item-types/blocked-space/find'
import type { Collector } from '../item-types/collector'
import { findComponentLeads } from '../item-types/component-lead/find'
import { findConfluenceContent } from '../item-types/confluence-content/find'
import { findDashboards } from '../item-types/dashboard/find'
import { findFilters } from '../item-types/filter/find'
import { findProjectLeads } from '../item-types/project-lead/find'
import { findReleaseDrivers } from '../item-types/release-driver/find'
import { findRequests } from '../item-types/request/find'
import { findSpaceOwners } from '../item-types/space-owner/find'
import { findWorkItems } from '../item-types/work-item/find'

export type CollectorName =
  | 'project_leads'
  | 'component_leads'
  | 'release_drivers'
  | 'work_items'
  | 'filters'
  | 'dashboards'
  | 'confluence_content'
  | 'space_owners'
  | 'approvals'
  | 'requests'
  | 'blocked_projects'
  | 'blocked_spaces'

export const collectors: Record<CollectorName, Collector<unknown>> = {
  project_leads: findProjectLeads,
  component_leads: findComponentLeads,
  release_drivers: findReleaseDrivers,
  work_items: findWorkItems,
  filters: findFilters,
  dashboards: findDashboards,
  confluence_content: findConfluenceContent,
  space_owners: findSpaceOwners,
  approvals: findApprovals,
  requests: findRequests,
  blocked_projects: findBlockedProjects,
  blocked_spaces: findBlockedSpaces,
}

export const collectorNames = Object.keys(collectors) as CollectorName[]
