// The console page kit: the layout every admin page follows (Design System /
// Navigation v2.0) — KPI row, three analytic panels, tabbed register with a
// detail drawer, controls footer. The page header is PageHeader in ../shared.
export { KpiCard, KpiGrid, type KpiTone } from "./KpiCard";
export {
  BarList,
  ConsolePanel,
  OrderedModel,
  PanelCallout,
  PanelGrid,
  PanelNote,
  Pipeline,
  type Bar,
  type ModelStep,
  type PipelineStage,
} from "./Panels";
export {
  ButtonLink,
  ControlsFooter,
  DetailDrawer,
  DrawerFacts,
  DrawerNote,
  RegisterBody,
  RegisterCard,
  RegisterPager,
  RegisterTable,
  RegisterToolbar,
  RowLink,
  TwoLine,
  type DrawerPane,
  type RegisterColumn,
  type RegisterFilter,
  type RegisterRowView,
  type RegisterTab,
} from "./Register";
export { LifecycleStrip, ControlCards, type ControlCard } from "./Strips";
export { Donut, type DonutSlice } from "./Donut";
