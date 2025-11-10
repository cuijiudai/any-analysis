import { FilterCondition, SortCondition } from "../components/data-analysis/DataTable";

export interface DataView {
  id: string;
  sessionId: string;
  name: string;
  filters?: FilterCondition[];
  sorts?: SortCondition[];
  visibleColumns?: string[];
  columnOrder?: string[];
  columnWidths?: Record<string, number>;
  pageSize?: number;
  createdAt: string;
  updatedAt: string;
}
