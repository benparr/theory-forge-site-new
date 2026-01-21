import axios, { AxiosInstance, AxiosError } from 'axios';
import {
  RipplingEmployee,
  RipplingCompany,
  RipplingDepartment,
  RipplingTeam,
  RipplingTimeOff,
  RipplingApiResponse,
  RipplingApiError,
} from './types';

export class RipplingClient {
  private client: AxiosInstance;

  constructor(apiKey: string, baseUrl: string = 'https://api.rippling.com') {
    this.client = axios.create({
      baseURL: baseUrl,
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    });
  }

  private handleError(error: AxiosError<RipplingApiError>): never {
    if (error.response?.data?.error) {
      throw new Error(`Rippling API Error: ${error.response.data.error.message}`);
    }
    throw new Error(`Rippling API Error: ${error.message}`);
  }

  async getEmployees(params?: {
    cursor?: string;
    limit?: number;
    status?: 'ACTIVE' | 'TERMINATED' | 'ALL';
  }): Promise<RipplingApiResponse<RipplingEmployee[]>> {
    try {
      const response = await this.client.get('/platform/api/employees', {
        params: {
          limit: params?.limit || 100,
          cursor: params?.cursor,
          employment_status: params?.status || 'ACTIVE',
        },
      });
      return this.transformEmployeesResponse(response.data);
    } catch (error) {
      this.handleError(error as AxiosError<RipplingApiError>);
    }
  }

  async getEmployeeById(id: string): Promise<RipplingEmployee | null> {
    try {
      const response = await this.client.get(`/platform/api/employees/${id}`);
      return this.transformEmployee(response.data);
    } catch (error) {
      if ((error as AxiosError).response?.status === 404) {
        return null;
      }
      this.handleError(error as AxiosError<RipplingApiError>);
    }
  }

  async searchEmployeeByName(name: string): Promise<RipplingEmployee[]> {
    const allEmployees = await this.getAllEmployees();
    const searchTerm = name.toLowerCase();

    return allEmployees.filter(emp =>
      emp.fullName.toLowerCase().includes(searchTerm) ||
      emp.firstName.toLowerCase().includes(searchTerm) ||
      emp.lastName.toLowerCase().includes(searchTerm)
    );
  }

  async searchEmployeeByEmail(email: string): Promise<RipplingEmployee | null> {
    const allEmployees = await this.getAllEmployees();
    const searchTerm = email.toLowerCase();

    return allEmployees.find(emp =>
      emp.email?.toLowerCase() === searchTerm ||
      emp.workEmail?.toLowerCase() === searchTerm
    ) || null;
  }

  async getAllEmployees(): Promise<RipplingEmployee[]> {
    const employees: RipplingEmployee[] = [];
    let cursor: string | undefined;

    do {
      const response = await this.getEmployees({ cursor, limit: 100 });
      employees.push(...response.data);
      cursor = response.pagination?.nextCursor;
    } while (cursor);

    return employees;
  }

  async getCompanyInfo(): Promise<RipplingCompany> {
    try {
      const response = await this.client.get('/platform/api/companies/current');
      return this.transformCompany(response.data);
    } catch (error) {
      this.handleError(error as AxiosError<RipplingApiError>);
    }
  }

  async getDepartments(): Promise<RipplingDepartment[]> {
    try {
      const response = await this.client.get('/platform/api/departments');
      return response.data.map(this.transformDepartment);
    } catch (error) {
      this.handleError(error as AxiosError<RipplingApiError>);
    }
  }

  async getTeams(): Promise<RipplingTeam[]> {
    try {
      const response = await this.client.get('/platform/api/teams');
      return response.data.map(this.transformTeam);
    } catch (error) {
      this.handleError(error as AxiosError<RipplingApiError>);
    }
  }

  async getEmployeeTimeOff(employeeId: string): Promise<RipplingTimeOff[]> {
    try {
      const response = await this.client.get(`/platform/api/employees/${employeeId}/time-off`);
      return response.data.map(this.transformTimeOff);
    } catch (error) {
      this.handleError(error as AxiosError<RipplingApiError>);
    }
  }

  async getEmployeeCompensation(employeeId: string): Promise<RipplingEmployee['compensation'] | null> {
    try {
      const response = await this.client.get(`/platform/api/employees/${employeeId}/compensation`);
      return {
        salary: response.data.annual_salary || response.data.salary,
        currency: response.data.currency || 'USD',
        payFrequency: response.data.pay_frequency || 'ANNUAL',
      };
    } catch (error) {
      if ((error as AxiosError).response?.status === 404) {
        return null;
      }
      this.handleError(error as AxiosError<RipplingApiError>);
    }
  }

  private transformEmployee(data: Record<string, unknown>): RipplingEmployee {
    return {
      id: data.id as string,
      firstName: data.first_name as string || data.firstName as string || '',
      lastName: data.last_name as string || data.lastName as string || '',
      fullName: data.full_name as string || data.display_name as string ||
                `${data.first_name || ''} ${data.last_name || ''}`.trim(),
      email: data.work_email as string || data.email as string || '',
      workEmail: data.work_email as string,
      personalEmail: data.personal_email as string,
      phoneNumber: data.phone_number as string,
      title: data.job_title as string || data.title as string,
      department: (data.department as Record<string, unknown>)?.name as string || data.department as string,
      startDate: data.start_date as string || data.hire_date as string,
      endDate: data.end_date as string || data.termination_date as string,
      employmentType: this.mapEmploymentType(data.employment_type as string),
      employmentStatus: this.mapEmploymentStatus(data.employment_status as string || data.status as string),
      manager: data.manager ? {
        id: (data.manager as Record<string, unknown>).id as string,
        fullName: (data.manager as Record<string, unknown>).display_name as string ||
                  (data.manager as Record<string, unknown>).full_name as string || '',
      } : undefined,
      location: data.work_location ? {
        city: (data.work_location as Record<string, unknown>).city as string,
        state: (data.work_location as Record<string, unknown>).state as string,
        country: (data.work_location as Record<string, unknown>).country as string,
      } : undefined,
      compensation: data.compensation ? {
        salary: (data.compensation as Record<string, unknown>).annual_salary as number,
        currency: (data.compensation as Record<string, unknown>).currency as string || 'USD',
        payFrequency: 'ANNUAL',
      } : undefined,
      teams: data.teams as string[],
    };
  }

  private transformEmployeesResponse(data: Record<string, unknown>): RipplingApiResponse<RipplingEmployee[]> {
    const employees = Array.isArray(data) ? data : (data.results || data.data || []);
    return {
      data: (employees as Record<string, unknown>[]).map(emp => this.transformEmployee(emp)),
      pagination: {
        hasMore: !!(data.next_cursor || data.has_more),
        nextCursor: data.next_cursor as string || data.cursor as string,
      },
    };
  }

  private transformCompany(data: Record<string, unknown>): RipplingCompany {
    return {
      id: data.id as string,
      name: data.name as string || data.legal_name as string || '',
      ein: data.ein as string,
      address: data.address ? {
        street: (data.address as Record<string, unknown>).street as string,
        city: (data.address as Record<string, unknown>).city as string,
        state: (data.address as Record<string, unknown>).state as string,
        postalCode: (data.address as Record<string, unknown>).postal_code as string,
        country: (data.address as Record<string, unknown>).country as string,
      } : undefined,
      employeeCount: data.employee_count as number,
    };
  }

  private transformDepartment(data: Record<string, unknown>): RipplingDepartment {
    return {
      id: data.id as string,
      name: data.name as string,
      parentId: data.parent_id as string,
      employeeCount: data.employee_count as number,
    };
  }

  private transformTeam(data: Record<string, unknown>): RipplingTeam {
    return {
      id: data.id as string,
      name: data.name as string,
      description: data.description as string,
      members: data.member_ids as string[],
    };
  }

  private transformTimeOff(data: Record<string, unknown>): RipplingTimeOff {
    return {
      id: data.id as string,
      employeeId: data.employee_id as string,
      type: data.time_off_type as string || data.type as string || 'PTO',
      startDate: data.start_date as string,
      endDate: data.end_date as string,
      status: data.status as RipplingTimeOff['status'],
      hoursRequested: data.hours_requested as number,
    };
  }

  private mapEmploymentType(type?: string): RipplingEmployee['employmentType'] {
    if (!type) return undefined;
    const typeMap: Record<string, RipplingEmployee['employmentType']> = {
      'full_time': 'FULL_TIME',
      'full-time': 'FULL_TIME',
      'FULL_TIME': 'FULL_TIME',
      'part_time': 'PART_TIME',
      'part-time': 'PART_TIME',
      'PART_TIME': 'PART_TIME',
      'contractor': 'CONTRACTOR',
      'CONTRACTOR': 'CONTRACTOR',
      'intern': 'INTERN',
      'INTERN': 'INTERN',
    };
    return typeMap[type] || 'FULL_TIME';
  }

  private mapEmploymentStatus(status?: string): RipplingEmployee['employmentStatus'] {
    if (!status) return undefined;
    const statusMap: Record<string, RipplingEmployee['employmentStatus']> = {
      'active': 'ACTIVE',
      'ACTIVE': 'ACTIVE',
      'terminated': 'TERMINATED',
      'TERMINATED': 'TERMINATED',
      'on_leave': 'ON_LEAVE',
      'ON_LEAVE': 'ON_LEAVE',
    };
    return statusMap[status] || 'ACTIVE';
  }
}
