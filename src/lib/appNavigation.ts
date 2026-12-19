export type AppTab = 'radar' | 'alertas' | 'protocolos' | 'notificaciones';

export const DEFAULT_APP_TAB: AppTab = 'radar';
export const DEFAULT_DEPT_ID = 'asuncion';
export const VALID_APP_TABS: readonly AppTab[] = [
  'radar',
  'alertas',
  'protocolos',
  'notificaciones',
];

export interface AppNavUrlState {
  tab: AppTab;
  deptId: string;
}

export function isValidAppTab(value: string | null): value is AppTab {
  return value !== null && (VALID_APP_TABS as readonly string[]).includes(value);
}

export function parseAppNavUrlState(
  search: string,
  validDeptIds: readonly string[]
): AppNavUrlState {
  const params = new URLSearchParams(search);
  const tabRaw = params.get('tab');
  const deptRaw = params.get('dept');

  const tab: AppTab = isValidAppTab(tabRaw) ? tabRaw : DEFAULT_APP_TAB;
  const deptId =
    deptRaw && validDeptIds.includes(deptRaw) ? deptRaw : DEFAULT_DEPT_ID;

  return { tab, deptId };
}

export function serializeAppNavUrlState(
  baseSearch: string,
  state: AppNavUrlState
): string {
  const params = new URLSearchParams(baseSearch);
  params.set('tab', state.tab);
  params.set('dept', state.deptId);
  return `?${params.toString()}`;
}
