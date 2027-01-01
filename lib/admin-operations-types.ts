export type OperationRecord = {
  id: string;
  title: string;
  subtitle?: string | null;
  status: string;
  amount?: number | null;
  currency?: string | null;
  notes?: string | null;
  createdAt: string;
  meta: string[];
  href?: string | null;
  hrefLabel?: string | null;
  values?: Record<string, string>;
  /** Version of the record: a change made on an older one is refused. */
  updatedAt?: string;
  /** Columns of the table, for the server only. Never handed to the browser. */
  row?: Record<string, unknown>;
};

export type OperationField = {
  name: string;
  label: string;
  type: "text" | "email" | "number" | "date" | "textarea" | "select" | "select-multiple" | "hidden" | "preview" | "file" | "checkbox";
  required?: boolean;
  placeholder?: string;
  options?: Array<{ value: string; label: string; email?: string }>;
  helperText?: string;
  readOnly?: boolean;
  previewFor?: string;
};

export type OperationDataset = {
  id: string;
  label: string;
  description: string;
  endpoint: string;
  fields: OperationField[];
  statusOptions: Array<{ value: string; label: string }>;
  records: OperationRecord[];
};
