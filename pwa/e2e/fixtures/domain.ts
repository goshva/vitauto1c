import { readModel } from './model';

// Типизированная модель предметной области. Один разбор domain-model.json
// на процесс, вместо трёх (узлы, переходы, сценарии).
//
// domain-model.json ГЕНЕРИРУЕТСЯ из process.html (tools/migration/extract-domain.mjs:52),
// поэтому расхождение «модель ↔ UI» — это расхождение рукописного node-map.json
// и сгенерированного domain-model.json. Оба направления проверяет parity.spec.ts.

export interface DomainNode {
  id: string;
  role: string;
  title: string;
  full: string;
  cov: 'ok' | 'part' | 'no';
  statuses: string[];
  cols: string[];
  next: { to: string; label: string; dashed?: boolean }[];
  tz: string;
  code: string;
  conflict: string;
}

export interface DomainRole {
  id: string;
  title: string;
  onecEnum: string;
  inProcess: boolean;
  lanes: string[];
}

export interface ScenarioStep {
  nodes: string[];
  note: string;
  status?: string;
}

export interface Scenario {
  id: string;
  group: string;
  title: string;
  steps: ScenarioStep[];
}

/** Кнопка перехода в интерфейсе (LinesView.vue:528) — их 7. */
export interface UiTransition {
  to: string;
  title: string;
  node: string;
  icon?: string;
  roles: string[];
  views: string[];
  rules: { roles: string[]; from: string[] }[];
}

/** Строка таблицы FSM на сервере (domain.Transitions) — их 10. */
export interface ServerTransition {
  to: string;
  onecStatus: string;
  from: string[];
  roles: string[];
}

/** Статус: код API, русское название (как в чипе UI) и значения 1С. */
export interface DomainStatus {
  id: string;
  title: string;
  onecEnums: string[];
  early?: boolean;
}

export interface DomainModel {
  roles: DomainRole[];
  statuses: DomainStatus[];
  nodes: DomainNode[];
  scenarios: Scenario[];
  scenarioGroups: { id: string; title: string }[];
  uiTransitions: UiTransition[];
  transitions: ServerTransition[];
  zones: { id: string; title?: string; cov?: string }[];
}

export const domain: DomainModel = readModel<DomainModel>('docs/migration/ddd/domain-model.json');
