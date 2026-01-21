export interface RipplingEmployee {
  id: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  workEmail?: string;
  personalEmail?: string;
  phoneNumber?: string;
  title?: string;
  department?: string;
  startDate?: string;
  endDate?: string;
  employmentType?: 'FULL_TIME' | 'PART_TIME' | 'CONTRACTOR' | 'INTERN';
  employmentStatus?: 'ACTIVE' | 'TERMINATED' | 'ON_LEAVE';
  manager?: {
    id: string;
    fullName: string;
  };
  location?: {
    city?: string;
    state?: string;
    country?: string;
  };
  compensation?: {
    salary?: number;
    currency?: string;
    payFrequency?: 'ANNUAL' | 'MONTHLY' | 'BI_WEEKLY' | 'WEEKLY';
  };
  teams?: string[];
  customFields?: Record<string, unknown>;
}

export interface RipplingCompany {
  id: string;
  name: string;
  ein?: string;
  address?: {
    street?: string;
    city?: string;
    state?: string;
    postalCode?: string;
    country?: string;
  };
  employeeCount?: number;
}

export interface RipplingDepartment {
  id: string;
  name: string;
  parentId?: string;
  employeeCount?: number;
}

export interface RipplingTeam {
  id: string;
  name: string;
  description?: string;
  members?: string[];
}

export interface RipplingTimeOff {
  id: string;
  employeeId: string;
  type: string;
  startDate: string;
  endDate: string;
  status: 'PENDING' | 'APPROVED' | 'DENIED' | 'CANCELLED';
  hoursRequested?: number;
}

export interface RipplingApiResponse<T> {
  data: T;
  pagination?: {
    hasMore: boolean;
    nextCursor?: string;
  };
}

export interface RipplingApiError {
  error: {
    code: string;
    message: string;
  };
}

export type QueryIntent =
  | 'get_employee_info'
  | 'get_employee_salary'
  | 'get_employee_start_date'
  | 'get_department_info'
  | 'list_employees'
  | 'get_time_off'
  | 'get_company_info'
  | 'search_employees'
  | 'unknown';

export interface ParsedQuery {
  intent: QueryIntent;
  employeeName?: string;
  employeeEmail?: string;
  departmentName?: string;
  dateRange?: {
    start?: string;
    end?: string;
  };
  filters?: Record<string, string>;
  rawQuery: string;
}
